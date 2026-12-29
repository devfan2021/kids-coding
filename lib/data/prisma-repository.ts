import { createHash, randomUUID } from "node:crypto";
import { prisma } from "./prisma-client";
import { scratchFileStore } from "./scratch-file-store";
import { scratchSubmissionStore } from "./scratch-submission-store";
import { pythonDraftFileStore, pythonSubmissionFileStore } from "./python-file-store";
import { getScratchGradingRules } from "@/config/scratch-grading";
import { evaluateScratchProject } from "@/lib/domain/scratch-grading";
import { parseSb3Project } from "@/lib/domain/sb3";
import type {
  AttemptRepository,
  PaperFilter,
  PaperRepository,
  ScratchDraftMeta,
  ScratchDraftRepository,
  ScratchDraftRecord,
  ScratchSubmissionMeta,
  ScratchSubmissionRecord,
  ScratchSubmissionRepository,
  PythonDraftMeta,
  PythonDraftRecord,
  PythonDraftRepository,
  PythonSubmissionMeta,
  PythonSubmissionRecord,
  PythonSubmissionRepository,
  StudyRepository,
} from "./repository";
import { gradePaper, manualScoreTotal } from "@/lib/domain/scoring";
import {
  isSafeScratchId,
  isSb3Buffer,
  MAX_SB3_BYTES,
  ScratchDraftError,
} from "@/lib/domain/scratch";
import type { ScratchSubmissionCheck } from "@/lib/domain/scratch-grading";
import {
  assertPythonTextLimits,
  isSafePythonId,
  MAX_PYTHON_CODE_BYTES,
  MAX_PYTHON_OUTPUT_BYTES,
  PythonCodeError,
  truncateUtf8,
} from "@/lib/domain/python";
import type {
  AttemptRecord,
  CompletenessStatus,
  Difficulty,
  Paper,
  PaperMeta,
  Question,
  QuestionType,
  StudyItem,
} from "@/lib/domain/types";

function parseImages(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

type OptionRow = { label: string; content: string; image: string; isCorrect: boolean };
type QuestionRow = {
  id: string;
  type: string;
  difficulty: string;
  stem: string;
  stemHtml: string;
  images: string;
  analysis: string;
  analysisHtml: string;
  kpCode: string;
  options: OptionRow[];
};

/** Prisma 行 → 领域对象，复盘类查询与答题共用 */
function mapQuestionRow(q: QuestionRow, no: number, score: number): Question {
  return {
    id: q.id,
    no,
    type: q.type as QuestionType,
    score,
    difficulty: q.difficulty as Difficulty,
    stem: q.stem,
    stemHtml: q.stemHtml,
    images: parseImages(q.images),
    analysis: q.analysis,
    analysisHtml: q.analysisHtml,
    kpCode: q.kpCode,
    options: [...q.options]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((o) => ({
        label: o.label,
        content: o.content,
        image: o.image,
        isCorrect: o.isCorrect,
      })),
  };
}

export const paperRepository: PaperRepository = {
  async list(filter: PaperFilter): Promise<PaperMeta[]> {
    const rows = await prisma.paper.findMany({
      where: {
        status: "published",
        ...(filter.boardCode ? { boardCode: filter.boardCode } : {}),
        ...(filter.subjectCode ? { subjectCode: filter.subjectCode } : {}),
        ...(filter.level ? { level: filter.level } : {}),
      },
      include: { _count: { select: { questions: true, attempts: true } } },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });
    return rows.map((r) => ({
      id: r.id,
      boardCode: r.boardCode,
      subjectCode: r.subjectCode,
      level: r.level,
      year: r.year,
      month: r.month,
      title: r.title,
      durationMin: r.durationMin,
      totalScore: r.totalScore,
      expectedCount: r.expectedCount,
      completeness: r.completeness as CompletenessStatus,
      completenessNote: r.completenessNote,
      questionCount: r._count.questions,
      attemptCount: r._count.attempts,
    }));
  },

  async get(id: string): Promise<Paper | null> {
    const row = await prisma.paper.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: { no: "asc" },
          include: { question: { include: { options: true } } },
        },
      },
    });
    if (!row) return null;

    const questions: Question[] = row.questions.map((link) => {
      const q = link.question;
      return {
        id: q.id,
        no: link.no,
        type: q.type as QuestionType,
        score: link.score,
        difficulty: q.difficulty as Difficulty,
        stem: q.stem,
        stemHtml: q.stemHtml,
        images: parseImages(q.images),
        analysis: q.analysis,
        analysisHtml: q.analysisHtml,
        kpCode: q.kpCode,
        options: [...q.options]
          .sort((a, b) => a.label.localeCompare(b.label))
          .map((o) => ({
            label: o.label,
            content: o.content,
            image: o.image,
            isCorrect: o.isCorrect,
          })),
      };
    });

    return {
      id: row.id,
      boardCode: row.boardCode,
      subjectCode: row.subjectCode,
      level: row.level,
      year: row.year,
      month: row.month,
      title: row.title,
      durationMin: row.durationMin,
      totalScore: row.totalScore,
      expectedCount: row.expectedCount,
      completeness: row.completeness as CompletenessStatus,
      completenessNote: row.completenessNote,
      questionCount: questions.length,
      attemptCount: 0,
      questions,
    };
  },
};

function mapAttempt(a: {
  id: string;
  paperId: string;
  mode: string;
  status: string;
  startedAt: Date;
  submittedAt: Date | null;
  elapsedSec: number;
  score: number;
  correctCount: number;
}): AttemptRecord {
  return {
    id: a.id,
    paperId: a.paperId,
    mode: a.mode as "exam" | "practice",
    status: a.status as "in_progress" | "submitted",
    startedAt: a.startedAt,
    submittedAt: a.submittedAt,
    elapsedSec: a.elapsedSec,
    score: a.score,
    correctCount: a.correctCount,
  };
}

/** 读出判分所需的一卷数据：题目、已作答、人工评分 */
async function loadGradable(attemptId: string) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      paper: {
        include: {
          questions: {
            orderBy: { no: "asc" },
            include: { question: { include: { options: true } } },
          },
        },
      },
      answers: true,
    },
  });
  if (!attempt) return null;

  const questions: Question[] = attempt.paper.questions.map((link) =>
    mapQuestionRow(link.question, link.no, link.score),
  );
  const answers: Record<string, string[]> = {};
  const manual: Record<string, number | null> = {};
  for (const a of attempt.answers) {
    try {
      answers[a.questionId] = JSON.parse(a.answer);
    } catch {
      answers[a.questionId] = [];
    }
    manual[a.questionId] = a.manualScore;
  }
  return { attempt, questions, answers, manual };
}

export const attemptRepository: AttemptRepository = {
  async start(userId, paperId, mode) {
    const existing = await prisma.attempt.findFirst({
      where: { userId, paperId, mode, status: "in_progress" },
      orderBy: { startedAt: "desc" },
    });
    if (existing) return mapAttempt(existing);
    return mapAttempt(
      await prisma.attempt.create({ data: { userId, paperId, mode } }),
    );
  },

  async saveAnswer(attemptId, questionId, answer, isCorrect) {
    await prisma.attemptAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      update: { answer: JSON.stringify(answer), isCorrect },
      create: {
        attemptId,
        questionId,
        answer: JSON.stringify(answer),
        isCorrect,
      },
    });
  },

  async saveElapsed(userId, attemptId, elapsedSec) {
    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId, status: "in_progress" },
      include: { paper: { select: { durationMin: true } } },
    });
    if (!attempt) throw new Error("作答记录不存在或已交卷");
    const durationSec = attempt.paper.durationMin * 60;
    const clamped = Math.min(Math.max(Math.floor(elapsedSec), 0), durationSec);
    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data: { elapsedSec: clamped },
      select: { elapsedSec: true },
    });
    return updated.elapsedSec;
  },

  async getDraft(attemptId) {
    const rows = await prisma.attemptAnswer.findMany({ where: { attemptId } });
    const map: Record<string, string[]> = {};
    for (const r of rows) {
      try {
        map[r.questionId] = JSON.parse(r.answer);
      } catch {
        map[r.questionId] = [];
      }
    }
    return map;
  },

  async submit(attemptId, elapsedSec) {
    const loaded = await loadGradable(attemptId);
    if (!loaded) throw new Error("作答记录不存在");

    const graded = gradePaper(loaded.questions, loaded.answers);
    const durationSec = loaded.attempt.paper.durationMin * 60;
    const savedElapsed = Math.min(Math.max(loaded.attempt.elapsedSec, 0), durationSec);
    const finalElapsed =
      typeof elapsedSec === "number" && Number.isFinite(elapsedSec)
        ? Math.min(Math.max(Math.floor(elapsedSec), 0), durationSec)
        : savedElapsed;

    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data: {
        status: "submitted",
        submittedAt: new Date(),
        score: graded.score + manualScoreTotal(loaded.questions, loaded.manual),
        correctCount: graded.correctCount,
        elapsedSec: finalElapsed,
      },
    });
    return mapAttempt(updated);
  },

  async scoreCoding(userId, attemptId, questionId, score) {
    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      select: { id: true, paperId: true },
    });
    if (!attempt) throw new Error("作答记录不存在");

    const link = await prisma.paperQuestion.findUnique({
      where: { paperId_questionId: { paperId: attempt.paperId, questionId } },
    });
    if (!link) throw new Error("该题不属于本卷");
    if (!Number.isInteger(score) || score < 0 || score > link.score) {
      throw new Error(`分数需为 0-${link.score} 之间的整数`);
    }

    await prisma.attemptAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      update: { manualScore: score },
      create: { attemptId, questionId, answer: "[]", isCorrect: false, manualScore: score },
    });

    const loaded = await loadGradable(attemptId);
    if (!loaded) throw new Error("作答记录不存在");
    const graded = gradePaper(loaded.questions, loaded.answers);

    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data: { score: graded.score + manualScoreTotal(loaded.questions, loaded.manual) },
    });
    return mapAttempt(updated);
  },

  async get(attemptId) {
    const row = await prisma.attempt.findUnique({ where: { id: attemptId } });
    return row ? mapAttempt(row) : null;
  },

  async answersOf(attemptId) {
    const rows = await prisma.attemptAnswer.findMany({ where: { attemptId } });
    return rows.map((r) => {
      let answer: string[] = [];
      try {
        answer = JSON.parse(r.answer);
      } catch {
        answer = [];
      }
      return {
        questionId: r.questionId,
        answer,
        isCorrect: r.isCorrect,
        manualScore: r.manualScore,
      };
    });
  },
};

function mapScratchDraftMeta(row: {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}): ScratchDraftMeta {
  return {
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    updatedAt: row.updatedAt,
  };
}

export const scratchDraftRepository: ScratchDraftRepository = {
  async getMeta(userId, questionId) {
    if (!isSafeScratchId(userId) || !isSafeScratchId(questionId)) return null;
    const row = await prisma.scratchDraft.findUnique({
      where: { userId_questionId: { userId, questionId } },
      select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
    });
    return row ? mapScratchDraftMeta(row) : null;
  },

  async read(userId, questionId): Promise<ScratchDraftRecord | null> {
    const meta = await this.getMeta(userId, questionId);
    if (!meta) return null;
    const data = await scratchFileStore.read(userId, questionId);
    if (!data) return null;
    return { meta, data };
  },

  async save(userId, questionId, data) {
    if (!isSafeScratchId(userId) || !isSafeScratchId(questionId)) {
      throw new ScratchDraftError("INVALID_INPUT", "非法的草稿标识");
    }
    if (data.byteLength === 0) {
      throw new ScratchDraftError("INVALID_FORMAT", "草稿内容为空");
    }
    if (data.byteLength > MAX_SB3_BYTES) {
      throw new ScratchDraftError("TOO_LARGE", "作品超过 20MB 上限");
    }
    if (!isSb3Buffer(data)) {
      throw new ScratchDraftError("INVALID_FORMAT", "草稿文件不是有效的 .sb3");
    }

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { type: true },
    });
    if (!question) throw new ScratchDraftError("NOT_FOUND", "题目不存在");
    if (question.type !== "coding") {
      throw new ScratchDraftError("NOT_CODING", "仅编程题支持保存草稿");
    }

    const sha256 = createHash("sha256").update(data).digest("hex");
    const storageKey = `${userId}/${questionId}.sb3`;
    await scratchFileStore.write(userId, questionId, data);

    const row = await prisma.scratchDraft.upsert({
      where: { userId_questionId: { userId, questionId } },
      update: { storageKey, sizeBytes: data.byteLength, sha256 },
      create: { userId, questionId, storageKey, sizeBytes: data.byteLength, sha256 },
      select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
    });
    return mapScratchDraftMeta(row);
  },
};

function parseChecks(raw: string): ScratchSubmissionCheck[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ScratchSubmissionCheck[]) : [];
  } catch {
    return [];
  }
}

type SubmissionRow = {
  id: string;
  attemptId: string;
  questionId: string;
  storageKey: string;
  sizeBytes: number;
  sha256: string;
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checksJson: string;
  createdAt: Date;
};

function mapSubmissionMeta(row: SubmissionRow): ScratchSubmissionMeta {
  return {
    id: row.id,
    attemptId: row.attemptId,
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    autoScore: row.autoScore,
    suggestedScore: row.suggestedScore,
    maxScore: row.maxScore,
    checks: parseChecks(row.checksJson),
    createdAt: row.createdAt,
  };
}

export const scratchSubmissionRepository: ScratchSubmissionRepository = {
  async submit(userId, attemptId, questionId, data) {
    if (
      !isSafeScratchId(userId) ||
      !isSafeScratchId(attemptId) ||
      !isSafeScratchId(questionId)
    ) {
      throw new ScratchDraftError("INVALID_INPUT", "非法的提交标识");
    }
    if (data.byteLength === 0) {
      throw new ScratchDraftError("INVALID_FORMAT", "提交内容为空");
    }
    if (data.byteLength > MAX_SB3_BYTES) {
      throw new ScratchDraftError("TOO_LARGE", "作品超过 20MB 上限");
    }
    if (!isSb3Buffer(data)) {
      throw new ScratchDraftError("INVALID_FORMAT", "提交文件不是有效的 .sb3");
    }

    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      include: {
        paper: {
          include: {
            questions: {
              where: { questionId },
              include: { question: { select: { type: true } } },
            },
          },
        },
      },
    });
    const link = attempt?.paper.questions[0];
    if (!attempt || !link) {
      throw new ScratchDraftError("NOT_FOUND", "作答记录或题目不存在");
    }
    if (link.question.type !== "coding") {
      throw new ScratchDraftError("NOT_CODING", "仅编程题支持提交评分");
    }

    let project: unknown;
    try {
      project = parseSb3Project(data);
    } catch (err) {
      throw new ScratchDraftError(
        "INVALID_FORMAT",
        err instanceof Error ? err.message : "无法解析 .sb3 文件",
      );
    }

    const rules = getScratchGradingRules(questionId, link.score);
    const evaluation = evaluateScratchProject(project, rules, link.score);
    const id = randomUUID();
    const storageKey = await scratchSubmissionStore.write(
      userId,
      attemptId,
      questionId,
      id,
      data,
    );
    const sha256 = createHash("sha256").update(data).digest("hex");
    const row = await prisma.scratchSubmission.create({
      data: {
        id,
        userId,
        attemptId,
        questionId,
        storageKey,
        sizeBytes: data.byteLength,
        sha256,
        autoScore: evaluation.autoScore,
        suggestedScore: evaluation.suggestedScore,
        maxScore: evaluation.maxScore,
        checksJson: JSON.stringify(evaluation.checks),
      },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        storageKey: true,
        sizeBytes: true,
        sha256: true,
        autoScore: true,
        suggestedScore: true,
        maxScore: true,
        checksJson: true,
        createdAt: true,
      },
    });
    return mapSubmissionMeta(row);
  },

  async getLatest(userId, attemptId, questionId) {
    if (
      !isSafeScratchId(userId) ||
      !isSafeScratchId(attemptId) ||
      !isSafeScratchId(questionId)
    ) {
      return null;
    }
    const row = await prisma.scratchSubmission.findFirst({
      where: { userId, attemptId, questionId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        storageKey: true,
        sizeBytes: true,
        sha256: true,
        autoScore: true,
        suggestedScore: true,
        maxScore: true,
        checksJson: true,
        createdAt: true,
      },
    });
    return row ? mapSubmissionMeta(row) : null;
  },

  async listForAttempt(userId, attemptId) {
    if (!isSafeScratchId(userId) || !isSafeScratchId(attemptId)) return [];
    const rows = await prisma.scratchSubmission.findMany({
      where: { userId, attemptId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        storageKey: true,
        sizeBytes: true,
        sha256: true,
        autoScore: true,
        suggestedScore: true,
        maxScore: true,
        checksJson: true,
        createdAt: true,
      },
    });
    return rows.map(mapSubmissionMeta);
  },

  async readFile(userId, submissionId): Promise<ScratchSubmissionRecord | null> {
    if (!isSafeScratchId(userId) || !isSafeScratchId(submissionId)) return null;
    const row = await prisma.scratchSubmission.findFirst({
      where: { id: submissionId, userId },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        storageKey: true,
        sizeBytes: true,
        sha256: true,
        autoScore: true,
        suggestedScore: true,
        maxScore: true,
        checksJson: true,
        createdAt: true,
      },
    });
    if (!row) return null;
    const data = await scratchSubmissionStore.read(userId, row.storageKey);
    if (!data) return null;
    return { meta: mapSubmissionMeta(row), data };
  },
};

export const studyRepository: StudyRepository = {
  async listWrong(userId: string): Promise<StudyItem[]> {
    const rows = await prisma.attemptAnswer.findMany({
      where: {
        isCorrect: false,
        attempt: { userId, status: "submitted" },
        question: { type: { in: ["single", "multiple", "judge"] } },
      },
      include: {
        question: {
          include: { options: true, papers: { include: { paper: true }, take: 1 } },
        },
      },
      orderBy: { attempt: { submittedAt: "desc" } },
    });

    const grouped = new Map<string, StudyItem>();
    for (const row of rows) {
      const link = row.question.papers[0];
      if (!link) continue;
      const existing = grouped.get(row.questionId);
      if (existing) {
        existing.wrongCount += 1;
        continue;
      }
      grouped.set(row.questionId, {
        question: mapQuestionRow(row.question, link.no, link.score),
        paperId: link.paper.id,
        paperTitle: link.paper.title,
        wrongCount: 1,
      });
    }
    return [...grouped.values()];
  },

  async listFavorites(userId: string): Promise<StudyItem[]> {
    const rows = await prisma.favorite.findMany({
      where: { userId },
      include: {
        question: {
          include: { options: true, papers: { include: { paper: true }, take: 1 } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    const items: StudyItem[] = [];
    for (const row of rows) {
      const link = row.question.papers[0];
      if (!link) continue;
      items.push({
        question: mapQuestionRow(row.question, link.no, link.score),
        paperId: link.paper.id,
        paperTitle: link.paper.title,
        wrongCount: 0,
      });
    }
    return items;
  },

  async favoriteIds(userId: string): Promise<string[]> {
    const rows = await prisma.favorite.findMany({
      where: { userId },
      select: { questionId: true },
    });
    return rows.map((r) => r.questionId);
  },

  async toggleFavorite(userId: string, questionId: string): Promise<boolean> {
    const key = { userId_questionId: { userId, questionId } };
    const existing = await prisma.favorite.findUnique({ where: key });
    if (existing) {
      await prisma.favorite.delete({ where: key });
      return false;
    }
    await prisma.favorite.create({ data: { userId, questionId } });
    return true;
  },
};


function mapPythonDraftMeta(row: {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}): PythonDraftMeta {
  return {
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    updatedAt: row.updatedAt,
  };
}

async function assertPythonCodingQuestion(questionId: string): Promise<void> {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    select: {
      type: true,
      papers: {
        select: { paper: { select: { subjectCode: true } } },
        take: 5,
      },
    },
  });
  if (!question) throw new PythonCodeError("NOT_FOUND", "题目不存在");
  const isPython = question.papers.some((link) => link.paper.subjectCode === "python");
  if (question.type !== "coding" || !isPython) {
    throw new PythonCodeError("NOT_CODING", "仅 Python 编程题支持保存草稿");
  }
}

function mapPythonSubmissionMeta(row: {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  stdin: string;
  stdout: string;
  stderr: string;
  maxScore: number;
  createdAt: Date;
}): PythonSubmissionMeta {
  return {
    id: row.id,
    attemptId: row.attemptId,
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    stdin: row.stdin,
    stdout: row.stdout,
    stderr: row.stderr,
    maxScore: row.maxScore,
    createdAt: row.createdAt,
  };
}

const pythonSubmissionSelect = {
  id: true,
  attemptId: true,
  questionId: true,
  sizeBytes: true,
  sha256: true,
  stdin: true,
  stdout: true,
  stderr: true,
  maxScore: true,
  createdAt: true,
} as const;

export const pythonDraftRepository: PythonDraftRepository = {
  async getMeta(userId, questionId) {
    if (!isSafePythonId(userId) || !isSafePythonId(questionId)) return null;
    const row = await prisma.pythonDraft.findUnique({
      where: { userId_questionId: { userId, questionId } },
      select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
    });
    return row ? mapPythonDraftMeta(row) : null;
  },

  async read(userId, questionId): Promise<PythonDraftRecord | null> {
    if (!isSafePythonId(userId) || !isSafePythonId(questionId)) return null;
    const row = await prisma.pythonDraft.findUnique({
      where: { userId_questionId: { userId, questionId } },
      select: {
        questionId: true,
        sizeBytes: true,
        sha256: true,
        updatedAt: true,
        stdin: true,
      },
    });
    if (!row) return null;
    const data = await pythonDraftFileStore.read(userId, questionId);
    if (!data) return null;
    return {
      meta: mapPythonDraftMeta(row),
      code: new TextDecoder().decode(data),
      stdin: row.stdin,
    };
  },

  async save(userId, questionId, code, stdin) {
    if (!isSafePythonId(userId) || !isSafePythonId(questionId)) {
      throw new PythonCodeError("INVALID_INPUT", "非法的草稿标识");
    }
    if (typeof code !== "string" || typeof stdin !== "string") {
      throw new PythonCodeError("INVALID_FORMAT", "草稿内容格式错误");
    }
    assertPythonTextLimits(code, stdin);
    await assertPythonCodingQuestion(questionId);

    const data = new TextEncoder().encode(code);
    const sha256 = createHash("sha256").update(data).digest("hex");
    const storageKey = `${userId}/${questionId}.py`;
    await pythonDraftFileStore.write(userId, questionId, data);

    const row = await prisma.pythonDraft.upsert({
      where: { userId_questionId: { userId, questionId } },
      update: { storageKey, sizeBytes: data.byteLength, sha256, stdin },
      create: {
        userId,
        questionId,
        storageKey,
        sizeBytes: data.byteLength,
        sha256,
        stdin,
      },
      select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
    });
    return mapPythonDraftMeta(row);
  },
};

export const pythonSubmissionRepository: PythonSubmissionRepository = {
  async submit(userId, attemptId, questionId, input) {
    if (
      !isSafePythonId(userId) ||
      !isSafePythonId(attemptId) ||
      !isSafePythonId(questionId)
    ) {
      throw new PythonCodeError("INVALID_INPUT", "非法的提交标识");
    }
    const code = input.code;
    const stdin = input.stdin ?? "";
    const stdout = input.stdout ?? "";
    const stderr = input.stderr ?? "";
    if (typeof code !== "string" || typeof stdin !== "string") {
      throw new PythonCodeError("INVALID_FORMAT", "提交内容格式错误");
    }
    if (!code.trim()) {
      throw new PythonCodeError("INVALID_FORMAT", "代码为空，无法提交");
    }
    assertPythonTextLimits(code, stdin);

    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      include: {
        paper: {
          select: {
            id: true,
            subjectCode: true,
            questions: {
              where: { questionId },
              include: { question: { select: { type: true } } },
            },
          },
        },
      },
    });
    const link = attempt?.paper.questions[0];
    if (!attempt || !link) {
      throw new PythonCodeError("NOT_FOUND", "作答记录或题目不存在");
    }
    if (link.question.type !== "coding" || attempt.paper.subjectCode !== "python") {
      throw new PythonCodeError("NOT_CODING", "仅 Python 编程题支持提交评分");
    }

    const data = new TextEncoder().encode(code);
    if (data.byteLength > MAX_PYTHON_CODE_BYTES) {
      throw new PythonCodeError("TOO_LARGE", "代码超过 100KB 上限");
    }
    const id = randomUUID();
    const storageKey = await pythonSubmissionFileStore.write(
      userId,
      attemptId,
      questionId,
      id,
      data,
    );
    const sha256 = createHash("sha256").update(data).digest("hex");
    const row = await prisma.pythonSubmission.create({
      data: {
        id,
        userId,
        attemptId,
        questionId,
        storageKey,
        sizeBytes: data.byteLength,
        sha256,
        stdin,
        stdout: truncateUtf8(stdout, MAX_PYTHON_OUTPUT_BYTES),
        stderr: truncateUtf8(stderr, MAX_PYTHON_OUTPUT_BYTES),
        maxScore: link.score,
      },
      select: pythonSubmissionSelect,
    });
    return mapPythonSubmissionMeta(row);
  },

  async getLatest(userId, attemptId, questionId) {
    if (
      !isSafePythonId(userId) ||
      !isSafePythonId(attemptId) ||
      !isSafePythonId(questionId)
    ) {
      return null;
    }
    const row = await prisma.pythonSubmission.findFirst({
      where: { userId, attemptId, questionId },
      orderBy: { createdAt: "desc" },
      select: pythonSubmissionSelect,
    });
    return row ? mapPythonSubmissionMeta(row) : null;
  },

  async listForAttempt(userId, attemptId) {
    if (!isSafePythonId(userId) || !isSafePythonId(attemptId)) return [];
    const rows = await prisma.pythonSubmission.findMany({
      where: { userId, attemptId },
      orderBy: { createdAt: "desc" },
      select: pythonSubmissionSelect,
    });
    return rows.map(mapPythonSubmissionMeta);
  },

  async readFile(userId, submissionId): Promise<PythonSubmissionRecord | null> {
    if (!isSafePythonId(userId) || !isSafePythonId(submissionId)) return null;
    const row = await prisma.pythonSubmission.findFirst({
      where: { id: submissionId, userId },
      select: { ...pythonSubmissionSelect, storageKey: true },
    });
    if (!row) return null;
    const data = await pythonSubmissionFileStore.read(userId, row.storageKey);
    if (!data) return null;
    return {
      meta: mapPythonSubmissionMeta(row),
      code: new TextDecoder().decode(data),
    };
  },
};
