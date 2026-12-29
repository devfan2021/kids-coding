import type { ScratchSubmissionCheck } from "@/lib/domain/scratch-grading";
import type { AnswerRecord, AttemptRecord, Paper, PaperMeta, StudyItem } from "@/lib/domain/types";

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
  /** 保存进行中作答已用时长（秒），用于暂停/恢复计时 */
  saveElapsed(userId: string, attemptId: string, elapsedSec: number): Promise<number>;
  getDraft(attemptId: string): Promise<Record<string, string[]>>;
  submit(attemptId: string, elapsedSec?: number): Promise<AttemptRecord>;
  get(attemptId: string): Promise<AttemptRecord | null>;
  answersOf(attemptId: string): Promise<AnswerRecord[]>;
  /** 记录编程题人工评分，并重算该次作答总分；分数超出 0..该题分值则报错 */
  scoreCoding(
    userId: string,
    attemptId: string,
    questionId: string,
    score: number,
  ): Promise<AttemptRecord>;
}

/** 复盘数据：错题本与收藏 */
export interface StudyRepository {
  /** 只统计「已作答且答错」的客观题，题干重复出现时合并 */
  listWrong(userId: string): Promise<StudyItem[]>;
  listFavorites(userId: string): Promise<StudyItem[]>;
  favoriteIds(userId: string): Promise<string[]>;
  /** 返回切换后的状态：true 表示已收藏 */
  toggleFavorite(userId: string, questionId: string): Promise<boolean>;
}

export interface ScratchDraftMeta {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}

export interface ScratchDraftRecord {
  meta: ScratchDraftMeta;
  data: Uint8Array;
}

/** Scratch 编程题草稿：按「用户 + 题目」只保留一份最新 .sb3 */
export interface ScratchDraftRepository {
  getMeta(userId: string, questionId: string): Promise<ScratchDraftMeta | null>;
  read(userId: string, questionId: string): Promise<ScratchDraftRecord | null>;
  save(userId: string, questionId: string, data: Uint8Array): Promise<ScratchDraftMeta>;
}

export interface ScratchSubmissionMeta {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checks: ScratchSubmissionCheck[];
  createdAt: Date;
}

export interface ScratchSubmissionRecord {
  meta: ScratchSubmissionMeta;
  data: Uint8Array;
}

/** Scratch 编程题提交快照与自动检查建议分 */
export interface ScratchSubmissionRepository {
  submit(
    userId: string,
    attemptId: string,
    questionId: string,
    data: Uint8Array,
  ): Promise<ScratchSubmissionMeta>;
  getLatest(
    userId: string,
    attemptId: string,
    questionId: string,
  ): Promise<ScratchSubmissionMeta | null>;
  listForAttempt(userId: string, attemptId: string): Promise<ScratchSubmissionMeta[]>;
  readFile(userId: string, submissionId: string): Promise<ScratchSubmissionRecord | null>;
}

export interface PythonDraftMeta {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}

export interface PythonDraftRecord {
  meta: PythonDraftMeta;
  code: string;
  stdin: string;
}

/** Python 编程题草稿：按「用户 + 题目」只保留一份最新源码 */
export interface PythonDraftRepository {
  getMeta(userId: string, questionId: string): Promise<PythonDraftMeta | null>;
  read(userId: string, questionId: string): Promise<PythonDraftRecord | null>;
  save(
    userId: string,
    questionId: string,
    code: string,
    stdin: string,
  ): Promise<PythonDraftMeta>;
}

export interface PythonSubmissionMeta {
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
}

export interface PythonSubmissionRecord {
  meta: PythonSubmissionMeta;
  code: string;
}

/** Python 编程题提交快照：每次提交保留一份不可变源码与运行输出 */
export interface PythonSubmissionRepository {
  submit(
    userId: string,
    attemptId: string,
    questionId: string,
    input: { code: string; stdin: string; stdout: string; stderr: string },
  ): Promise<PythonSubmissionMeta>;
  getLatest(
    userId: string,
    attemptId: string,
    questionId: string,
  ): Promise<PythonSubmissionMeta | null>;
  listForAttempt(userId: string, attemptId: string): Promise<PythonSubmissionMeta[]>;
  readFile(
    userId: string,
    submissionId: string,
  ): Promise<PythonSubmissionRecord | null>;
}
