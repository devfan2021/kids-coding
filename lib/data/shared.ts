import { PrismaClient } from "@prisma/client";
import type { Difficulty, Question, QuestionType } from "@/lib/domain/types";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export function parseImages(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function parseTags(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v)
      ? Array.from(new Set(v.map((tag) => String(tag).trim()).filter(Boolean)))
      : [];
  } catch {
    return [];
  }
}

export type OptionRow = { label: string; content: string; image: string; isCorrect: boolean };
export type QuestionRow = {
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
export function mapQuestionRow(q: QuestionRow, no: number, score: number): Question {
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

