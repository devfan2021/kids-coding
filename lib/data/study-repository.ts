import { prisma, mapQuestionRow } from "./shared";
import type { StudyRepository } from "./repository";
import type { StudyItem } from "@/lib/domain/types";
import { AppError } from "@/lib/domain/errors";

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
    if (!question) throw new AppError("NOT_FOUND", "题目不存在");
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
