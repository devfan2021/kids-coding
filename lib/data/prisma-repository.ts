import { prisma } from "./prisma-client";
import type {
  AttemptRepository,
  PaperFilter,
  PaperRepository,
  StudyRepository,
} from "./repository";
import { gradePaper } from "@/lib/domain/scoring";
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
    if (!attempt) throw new Error("作答记录不存在");

    const questions: Question[] = attempt.paper.questions.map((link) => ({
      id: link.questionId,
      no: link.no,
      type: link.question.type as QuestionType,
      score: link.score,
      difficulty: link.question.difficulty as Difficulty,
      stem: link.question.stem,
      stemHtml: link.question.stemHtml,
      images: parseImages(link.question.images),
      analysis: link.question.analysis,
      analysisHtml: link.question.analysisHtml,
      kpCode: link.question.kpCode,
      options: link.question.options.map((o) => ({
        label: o.label,
        content: o.content,
        image: o.image,
        isCorrect: o.isCorrect,
      })),
    }));

    const answers: Record<string, string[]> = {};
    for (const a of attempt.answers) {
      try {
        answers[a.questionId] = JSON.parse(a.answer);
      } catch {
        answers[a.questionId] = [];
      }
    }

    const graded = gradePaper(questions, answers);
    const elapsedSec = Math.max(
      0,
      Math.round((Date.now() - attempt.startedAt.getTime()) / 1000),
    );

    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data: {
        status: "submitted",
        submittedAt: new Date(),
        score: graded.score,
        correctCount: graded.correctCount,
        elapsedSec,
      },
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
      return { questionId: r.questionId, answer, isCorrect: r.isCorrect };
    });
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
