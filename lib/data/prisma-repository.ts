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
  QuestionReportFilter,
  QuestionReportRepository,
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
import {
  isQuestionReportCategory,
  isQuestionReportSource,
  isQuestionReportStatus,
  QUESTION_REPORT_DETAIL_MAX,
  QUESTION_REPORT_NOTE_MAX,
  type QuestionReportRecord,
} from "@/lib/domain/question-report";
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
  AttemptSummary,
  AttemptTiming,
  CompletenessStatus,
  Difficulty,
  Paper,
  PaperMeta,
  PaperProgress,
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

function parseTags(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v)
      ? Array.from(new Set(v.map((tag) => String(tag).trim()).filter(Boolean)))
      : [];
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
        ...(filter.moduleCode ? { moduleCode: filter.moduleCode } : {}),
        ...(filter.paperKind ? { paperKind: filter.paperKind } : {}),
        ...(filter.boardCode ? { boardCode: filter.boardCode } : {}),
        ...(filter.subjectCode ? { subjectCode: filter.subjectCode } : {}),
        ...(filter.level ? { level: filter.level } : {}),
        ...(filter.year ? { year: filter.year } : {}),
        ...(filter.groupCode ? { groupCode: filter.groupCode } : {}),
        ...(filter.roundCode ? { roundCode: filter.roundCode } : {}),
      },
      include: { _count: { select: { questions: true, attempts: true } } },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });
    return rows.map((r) => ({
      id: r.id,
      moduleCode: r.moduleCode,
      paperKind: r.paperKind as Paper["paperKind"],
      tags: parseTags(r.tags),
      boardCode: r.boardCode,
      subjectCode: r.subjectCode,
      level: r.level,
      year: r.year,
      month: r.month,
      groupCode: r.groupCode,
      roundCode: r.roundCode,
      setCode: r.setCode,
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
      moduleCode: row.moduleCode,
      paperKind: row.paperKind as Paper["paperKind"],
      tags: parseTags(row.tags),
      boardCode: row.boardCode,
      subjectCode: row.subjectCode,
      level: row.level,
      year: row.year,
      month: row.month,
      groupCode: row.groupCode,
      roundCode: row.roundCode,
      setCode: row.setCode,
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
  async userDataStats(userId) {
    const [attempts, scratchDrafts, pythonDrafts, scratchSubs, pythonSubs] =
      await Promise.all([
        prisma.attempt.count({ where: { userId } }),
        prisma.scratchDraft.count({ where: { userId } }),
        prisma.pythonDraft.count({ where: { userId } }),
        prisma.scratchSubmission.count({ where: { userId } }),
        prisma.pythonSubmission.count({ where: { userId } }),
      ]);
    return {
      attempts,
      drafts: scratchDrafts + pythonDrafts,
      submissions: scratchSubs + pythonSubs,
    };
  },

  async clearUserData(userId) {
    const stats = await this.userDataStats(userId);
    await prisma.$transaction(async (tx) => {
      // Attempt 级联删除 AttemptAnswer / ScratchSubmission / PythonSubmission
      await tx.attempt.deleteMany({ where: { userId } });
      await tx.scratchDraft.deleteMany({ where: { userId } });
      await tx.pythonDraft.deleteMany({ where: { userId } });
    });
    // 收藏保留；磁盘存档与数据库一一对应，事务提交后清理
    await Promise.all([
      scratchFileStore.removeAllForUser(userId),
      scratchSubmissionStore.removeAllForUser(userId),
      pythonDraftFileStore.removeAllForUser(userId),
      pythonSubmissionFileStore.removeAllForUser(userId),
    ]);
    return stats;
  },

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
    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { status: true },
    });
    if (!attempt) throw new Error("作答记录不存在");
    if (attempt.status !== "in_progress") throw new Error("作答已交卷，无法修改答案");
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
    // 已用时长只增不减：避免旧标签页/迟到请求覆盖更大的服务端事实值
    const next = Math.max(clamped, attempt.elapsedSec);
    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data: { elapsedSec: next },
      select: { elapsedSec: true },
    });
    return updated.elapsedSec;
  },

  async getTiming(userId, attemptId): Promise<AttemptTiming | null> {
    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      include: { paper: { select: { durationMin: true } } },
    });
    if (!attempt) return null;
    const durationSec = Math.max(attempt.paper.durationMin, 0) * 60;
    const elapsedSec = Math.min(Math.max(attempt.elapsedSec, 0), durationSec);
    return {
      status: attempt.status as "in_progress" | "submitted",
      elapsedSec,
      durationSec,
      remainingSec: Math.max(durationSec - elapsedSec, 0),
    };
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

    // 幂等：已交卷直接返回原结果，不覆盖 submittedAt / score / elapsedSec / correctCount
    if (loaded.attempt.status === "submitted") return mapAttempt(loaded.attempt);

    const graded = gradePaper(loaded.questions, loaded.answers);
    const durationSec = loaded.attempt.paper.durationMin * 60;
    const savedElapsed = Math.min(Math.max(loaded.attempt.elapsedSec, 0), durationSec);
    const finalElapsed =
      typeof elapsedSec === "number" && Number.isFinite(elapsedSec)
        ? Math.min(Math.max(Math.floor(elapsedSec), 0), durationSec)
        : savedElapsed;
    const finalScore =
      graded.score + manualScoreTotal(loaded.questions, loaded.manual);

    const updated = await prisma.$transaction(async (tx) => {
      // 条件更新抢占交卷权；并发第二次提交拿到 0 时读取第一次的最终记录
      const claimed = await tx.attempt.updateMany({
        where: { id: attemptId, status: "in_progress" },
        data: {
          status: "submitted",
          submittedAt: new Date(),
          score: finalScore,
          correctCount: graded.correctCount,
          elapsedSec: finalElapsed,
        },
      });
      if (claimed.count === 0) {
        return tx.attempt.findUniqueOrThrow({ where: { id: attemptId } });
      }
      // 判分快照统一：交卷时按当前题库重算并回写逐题 isCorrect，保证与总分口径一致
      for (const row of graded.answers) {
        const existing = loaded.attempt.answers.find(
          (a) => a.questionId === row.questionId,
        );
        if (!existing) continue;
        await tx.attemptAnswer.updateMany({
          where: { attemptId, questionId: row.questionId },
          data: { isCorrect: row.isCorrect },
        });
      }
      return tx.attempt.findUniqueOrThrow({ where: { id: attemptId } });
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

  async listForUser(userId): Promise<AttemptSummary[]> {
    const rows = await prisma.attempt.findMany({
      where: { userId },
      include: {
        paper: {
          select: {
            id: true,
            title: true,
            moduleCode: true,
            paperKind: true,
            boardCode: true,
            subjectCode: true,
            level: true,
            year: true,
            month: true,
            groupCode: true,
            roundCode: true,
            durationMin: true,
            totalScore: true,
            _count: { select: { questions: true } },
          },
        },
        answers: { select: { answer: true } },
      },
      orderBy: { startedAt: "desc" },
    });
    const nonEmptyCount = (raw: string): boolean => {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.length > 0;
      } catch {
        return false;
      }
    };
    return rows.map((r) => ({
      id: r.id,
      paperId: r.paperId,
      paperTitle: r.paper.title,
      moduleCode: r.paper.moduleCode,
      paperKind: r.paper.paperKind as Paper["paperKind"],
      boardCode: r.paper.boardCode,
      subjectCode: r.paper.subjectCode,
      level: r.paper.level,
      year: r.paper.year,
      month: r.paper.month,
      groupCode: r.paper.groupCode,
      roundCode: r.paper.roundCode,
      durationMin: r.paper.durationMin,
      totalScore: r.paper.totalScore,
      mode: r.mode as "exam" | "practice",
      status: r.status as "in_progress" | "submitted",
      startedAt: r.startedAt,
      submittedAt: r.submittedAt,
      elapsedSec: r.elapsedSec,
      score: r.score,
      correctCount: r.correctCount,
      answeredCount: r.answers.filter((a) => nonEmptyCount(a.answer)).length,
      questionCount: r.paper._count.questions,
    }));
  },

  async paperProgress(userId, paperIds): Promise<Record<string, PaperProgress>> {
    const out: Record<string, PaperProgress> = {};
    for (const paperId of paperIds) {
      out[paperId] = {
        paperId,
        inProgressAttemptId: null,
        inProgressMode: null,
        submittedCount: 0,
        bestScore: null,
        latestScore: null,
        latestAttemptId: null,
        latestMode: null,
      };
    }
    if (paperIds.length === 0) return out;

    const attempts = await prisma.attempt.findMany({
      where: { userId, paperId: { in: paperIds } },
      select: {
        id: true,
        paperId: true,
        mode: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        score: true,
      },
      orderBy: [{ startedAt: "desc" }],
    });
    for (const a of attempts) {
      const cur = out[a.paperId];
      if (!cur) continue;
      const mode = a.mode as "exam" | "practice";
      if (a.status === "in_progress") {
        if (!cur.inProgressAttemptId) {
          cur.inProgressAttemptId = a.id;
          cur.inProgressMode = mode;
        }
        continue;
      }
      cur.submittedCount += 1;
      if (cur.bestScore === null || a.score > cur.bestScore) cur.bestScore = a.score;
      if (cur.latestAttemptId === null) {
        cur.latestAttemptId = a.id;
        cur.latestScore = a.score;
        cur.latestMode = mode;
      }
    }
    return out;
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

type QuestionReportRow = {
  id: string;
  userId: string;
  paperId: string;
  questionId: string;
  questionNo: number;
  source: string;
  attemptId: string | null;
  category: string;
  detail: string;
  status: string;
  resolutionNote: string;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  paper?: { title: string };
};

function mapQuestionReportRow(row: QuestionReportRow): QuestionReportRecord {
  if (
    !isQuestionReportSource(row.source) ||
    !isQuestionReportCategory(row.category) ||
    !isQuestionReportStatus(row.status)
  ) {
    throw new Error("反馈记录数据格式异常");
  }
  return {
    id: row.id,
    userId: row.userId,
    paperId: row.paperId,
    paperTitle: row.paper?.title ?? row.paperId,
    questionId: row.questionId,
    questionNo: row.questionNo,
    source: row.source,
    attemptId: row.attemptId,
    category: row.category,
    detail: row.detail,
    status: row.status,
    resolutionNote: row.resolutionNote,
    resolvedAt: row.resolvedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const questionReportInclude = { paper: { select: { title: true } } } as const;

function cleanNote(note: string | undefined): string {
  return String(note ?? "")
    .trim()
    .slice(0, QUESTION_REPORT_NOTE_MAX);
}

export const questionReportRepository: QuestionReportRepository = {
  async create(userId, input) {
    if (!isQuestionReportSource(input.source)) throw new Error("反馈来源无效");
    if (!isQuestionReportCategory(input.category)) throw new Error("请选择问题类型");
    const detail = String(input.detail ?? "").trim();
    if (!detail) throw new Error("请填写问题描述");
    if (detail.length > QUESTION_REPORT_DETAIL_MAX) {
      throw new Error(`问题描述请控制在 ${QUESTION_REPORT_DETAIL_MAX} 字以内`);
    }
    if (!Number.isInteger(input.questionNo) || input.questionNo <= 0) {
      throw new Error("题号无效");
    }

    const link = await prisma.paperQuestion.findUnique({
      where: {
        paperId_questionId: { paperId: input.paperId, questionId: input.questionId },
      },
      select: { no: true },
    });
    if (!link || link.no !== input.questionNo) {
      throw new Error("题目与试卷不匹配，无法提交反馈");
    }

    let attemptId: string | null = null;
    if (input.attemptId) {
      const attempt = await prisma.attempt.findFirst({
        where: { id: input.attemptId, userId, paperId: input.paperId },
        select: { id: true },
      });
      if (!attempt) throw new Error("作答记录不存在，无法提交反馈");
      attemptId = attempt.id;
    }

    const row = await prisma.questionReport.create({
      data: {
        userId,
        paperId: input.paperId,
        questionId: input.questionId,
        questionNo: input.questionNo,
        source: input.source,
        attemptId,
        category: input.category,
        detail,
      },
      include: questionReportInclude,
    });
    return mapQuestionReportRow(row);
  },

  async get(id) {
    if (!id) return null;
    const row = await prisma.questionReport.findUnique({
      where: { id },
      include: questionReportInclude,
    });
    return row ? mapQuestionReportRow(row) : null;
  },

  async list(filter: QuestionReportFilter = {}) {
    const rows = await prisma.questionReport.findMany({
      where: {
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.paperId ? { paperId: filter.paperId } : {}),
        ...(filter.questionNo ? { questionNo: filter.questionNo } : {}),
        ...(filter.userId ? { userId: filter.userId } : {}),
      },
      include: questionReportInclude,
      orderBy: { createdAt: "desc" },
      ...(filter.limit && filter.limit > 0 ? { take: filter.limit } : {}),
    });
    return rows.map(mapQuestionReportRow);
  },

  async listForUserPaper(userId, paperId) {
    return this.list({ userId, paperId });
  },

  async listByIds(ids) {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
    if (unique.length === 0) return [];
    const rows = await prisma.questionReport.findMany({
      where: { id: { in: unique } },
      include: questionReportInclude,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapQuestionReportRow);
  },

  async pendingCountByPaper() {
    const rows = await prisma.questionReport.findMany({
      where: { status: "pending" },
      select: { paperId: true },
    });
    const out: Record<string, number> = {};
    for (const row of rows) {
      out[row.paperId] = (out[row.paperId] ?? 0) + 1;
    }
    return out;
  },

  async pendingTotal() {
    return prisma.questionReport.count({ where: { status: "pending" } });
  },

  async setStatus(id, status, resolutionNote) {
    if (!isQuestionReportStatus(status)) throw new Error("反馈状态无效");
    try {
      const row = await prisma.questionReport.update({
        where: { id },
        data: {
          status,
          resolutionNote: status === "pending" ? "" : cleanNote(resolutionNote),
          resolvedAt: status === "pending" ? null : new Date(),
        },
        include: questionReportInclude,
      });
      return mapQuestionReportRow(row);
    } catch {
      throw new Error("反馈记录不存在");
    }
  },

  async resolveMany(ids, resolutionNote) {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
    if (unique.length === 0) return 0;
    const result = await prisma.questionReport.updateMany({
      where: { id: { in: unique }, status: "pending" },
      data: {
        status: "resolved",
        resolutionNote: cleanNote(resolutionNote),
        resolvedAt: new Date(),
      },
    });
    return result.count;
  },
};

export const studyRepository: StudyRepository = {
  async listWrong(userId: string): Promise<StudyItem[]> {
    const rows = await prisma.attemptAnswer.findMany({
      where: {
        isCorrect: false,
        // 错题本口径：只收已交卷的 exam 模式错题，练习/错题重练不重复累加错题计数
        attempt: { userId, status: "submitted", mode: "exam" },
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

  async addFavorite(userId: string, questionId: string): Promise<void> {
    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true },
    });
    if (!question) throw new Error("题目不存在");
    await prisma.favorite.upsert({
      where: { userId_questionId: { userId, questionId } },
      update: {},
      create: { userId, questionId },
    });
  },

  async removeFavorite(userId: string, questionId: string): Promise<void> {
    await prisma.favorite.deleteMany({ where: { userId, questionId } });
  },

  async toggleFavorite(userId: string, questionId: string): Promise<boolean> {
    const key = { userId_questionId: { userId, questionId } };
    const existing = await prisma.favorite.findUnique({ where: key });
    if (existing) {
      await this.removeFavorite(userId, questionId);
      return false;
    }
    await this.addFavorite(userId, questionId);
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
