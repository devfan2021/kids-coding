import { prisma, mapQuestionRow } from "./shared";
import { scratchFileStore } from "./scratch-file-store";
import { scratchSubmissionStore } from "./scratch-submission-store";
import { pythonDraftFileStore, pythonSubmissionFileStore } from "./python-file-store";
import type { AttemptRepository } from "./repository";
import { gradePaper, manualScoreTotal } from "@/lib/domain/scoring";
import { buildResultSnapshot, parseResultSnapshot } from "@/lib/domain/result-snapshot";
import { AppError } from "@/lib/domain/errors";
import type {
  AttemptRecord,
  AttemptSummary,
  AttemptTiming,
  Paper,
  PaperProgress,
  Question,
} from "@/lib/domain/types";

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
  snapshotJson: string;
  paperSnapshotKey: string;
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
    snapshot: parseResultSnapshot(a.snapshotJson),
    paperSnapshotKey: a.paperSnapshotKey,
  };
}

/** 读出判分所需的一卷数据：题目、已作答、人工评分 */
async function loadGradable(userId: string, attemptId: string) {
  const attempt = await prisma.attempt.findFirst({
    where: { id: attemptId, userId },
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

  async saveAnswer(userId, attemptId, questionId, answer, isCorrect) {
    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      select: { status: true, paperId: true },
    });
    if (!attempt) throw new AppError("NOT_FOUND", "作答记录不存在");
    if (attempt.status !== "in_progress") throw new AppError("CONFLICT", "作答已交卷，无法修改答案");
    const questionInPaper = await prisma.paperQuestion.findUnique({
      where: { paperId_questionId: { paperId: attempt.paperId, questionId } },
      select: { questionId: true },
    });
    if (!questionInPaper) throw new AppError("VALIDATION", "题目不属于本卷");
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
    if (!attempt) throw new AppError("NOT_FOUND", "作答记录不存在或已交卷");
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

  async getDraft(userId, attemptId) {
    const owned = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      select: { id: true },
    });
    if (!owned) throw new AppError("NOT_FOUND", "作答记录不存在");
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

  async submit(userId, attemptId, elapsedSec) {
    const loaded = await loadGradable(userId, attemptId);
    if (!loaded) throw new AppError("NOT_FOUND", "作答记录不存在");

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

    const isCorrectById: Record<string, boolean> = {};
    for (const row of graded.answers) isCorrectById[row.questionId] = row.isCorrect;
    const snapshot = buildResultSnapshot(
      loaded.questions,
      loaded.answers,
      isCorrectById,
      loaded.manual,
    );

    const updated = await prisma.$transaction(async (tx) => {
      // 条件更新抢占交卷权；并发第二次提交拿到 0 时读取第一次的最终记录
      const claimed = await tx.attempt.updateMany({
        where: { id: attemptId, userId, status: "in_progress" },
        data: {
          status: "submitted",
          submittedAt: new Date(),
          score: finalScore,
          correctCount: graded.correctCount,
          elapsedSec: finalElapsed,
          snapshotJson: JSON.stringify(snapshot),
          paperSnapshotKey: loaded.attempt.paper.contentHash,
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
    if (!attempt) throw new AppError("NOT_FOUND", "作答记录不存在");

    const link = await prisma.paperQuestion.findUnique({
      where: { paperId_questionId: { paperId: attempt.paperId, questionId } },
    });
    if (!link) throw new AppError("VALIDATION", "该题不属于本卷");
    if (!Number.isInteger(score) || score < 0 || score > link.score) {
      throw new AppError("VALIDATION", `分数需为 0-${link.score} 之间的整数`);
    }

    await prisma.attemptAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      update: { manualScore: score },
      create: { attemptId, questionId, answer: "[]", isCorrect: false, manualScore: score },
    });

    const loaded = await loadGradable(userId, attemptId);
    if (!loaded) throw new AppError("NOT_FOUND", "作答记录不存在");
    const graded = gradePaper(loaded.questions, loaded.answers);

    const existingAttempt = await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    const existingSnapshot = parseResultSnapshot(existingAttempt.snapshotJson);
    if (existingSnapshot?.[questionId]) {
      existingSnapshot[questionId].manualScore = score;
    }
    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data: {
        score: graded.score + manualScoreTotal(loaded.questions, loaded.manual),
        ...(existingSnapshot ? { snapshotJson: JSON.stringify(existingSnapshot) } : {}),
      },
    });
    return mapAttempt(updated);
  },

  async get(userId, attemptId) {
    const row = await prisma.attempt.findFirst({ where: { id: attemptId, userId } });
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
        bestAccuracy: null,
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
        correctCount: true,
      },
      orderBy: [{ startedAt: "desc" }],
    });

    // 正确率口径与结果页一致：客观题正确数 / 客观题总数
    const paperIdsWithAttempt = [...new Set(attempts.map((a) => a.paperId))];
    const links = paperIdsWithAttempt.length
      ? await prisma.paperQuestion.findMany({
          where: { paperId: { in: paperIdsWithAttempt } },
          select: { paperId: true, question: { select: { type: true } } },
        })
      : [];
    const objectiveCount = new Map<string, number>();
    for (const link of links) {
      if (link.question.type === "coding") continue;
      objectiveCount.set(link.paperId, (objectiveCount.get(link.paperId) ?? 0) + 1);
    }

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
      const objective = objectiveCount.get(a.paperId) ?? 0;
      if (objective > 0) {
        const accuracy = Math.round((a.correctCount / objective) * 100);
        if (cur.bestAccuracy === null || accuracy > cur.bestAccuracy) {
          cur.bestAccuracy = accuracy;
        }
      }
      if (cur.latestAttemptId === null) {
        cur.latestAttemptId = a.id;
        cur.latestScore = a.score;
        cur.latestMode = mode;
      }
    }
    return out;
  },

  async answersOf(userId, attemptId) {
    const owned = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      select: { id: true },
    });
    if (!owned) return [];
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
