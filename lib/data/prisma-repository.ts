import { createHash } from "node:crypto";
import { prisma } from "./prisma-client";
import { scratchFileStore } from "./scratch-file-store";
import type {
  AttemptRepository,
  PaperFilter,
  PaperRepository,
  ScratchDraftMeta,
  ScratchDraftRepository,
  ScratchDraftRecord,
  StudyRepository,
} from "./repository";
import { gradePaper, manualScoreTotal } from "@/lib/domain/scoring";
import {
  isSafeScratchId,
  isSb3Buffer,
  MAX_SB3_BYTES,
  ScratchDraftError,
} from "@/lib/domain/scratch";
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

  async submit(attemptId) {
    const loaded = await loadGradable(attemptId);
    if (!loaded) throw new Error("作答记录不存在");

    const graded = gradePaper(loaded.questions, loaded.answers);
    const elapsedSec = Math.max(
      0,
      Math.round((Date.now() - loaded.attempt.startedAt.getTime()) / 1000),
    );

    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data: {
        status: "submitted",
        submittedAt: new Date(),
        score: graded.score + manualScoreTotal(loaded.questions, loaded.manual),
        correctCount: graded.correctCount,
        elapsedSec,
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
