import type { AnswerRecord, AttemptRecord, Paper, PaperMeta } from "@/lib/domain/types";

export interface PaperFilter {
  boardCode?: string;
  subjectCode?: string;
  level?: number;
}

/** 数据层契约：页面只依赖接口，不关心底层是 JSON、Prisma 还是远端 API */
export interface PaperRepository {
  list(filter: PaperFilter): Promise<PaperMeta[]>;
  get(id: string): Promise<Paper | null>;
}

export interface AttemptRepository {
  start(userId: string, paperId: string, mode: "exam" | "practice"): Promise<AttemptRecord>;
  saveAnswer(
    attemptId: string,
    questionId: string,
    answer: string[],
    isCorrect: boolean,
  ): Promise<void>;
  getDraft(attemptId: string): Promise<Record<string, string[]>>;
  submit(attemptId: string): Promise<AttemptRecord>;
  get(attemptId: string): Promise<AttemptRecord | null>;
  answersOf(attemptId: string): Promise<AnswerRecord[]>;
}
