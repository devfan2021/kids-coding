/** 领域模型：不依赖 React / Prisma / 文件系统，可被前后端共用 */

export type QuestionType = "single" | "multiple" | "judge" | "coding";
export type Difficulty = "easy" | "medium" | "hard";
export type CompletenessStatus = "complete" | "incomplete" | "unknown";
export type PaperKind = "real" | "drill" | "mock";

export interface Option {
  label: string;
  content: string;
  image: string;
  isCorrect: boolean;
}

export interface Question {
  id: string;
  no: number;
  type: QuestionType;
  score: number;
  difficulty: Difficulty;
  stem: string;
  stemHtml: string;
  images: string[];
  analysis: string;
  analysisHtml: string;
  kpCode: string;
  options: Option[];
}

export interface PaperMeta {
  id: string;
  moduleCode: string;
  paperKind: PaperKind;
  tags: string[];
  boardCode: string;
  subjectCode: string;
  level: number;
  year: number;
  month: number;
  groupCode: string;
  roundCode: string;
  setCode: string;
  title: string;
  durationMin: number;
  totalScore: number;
  expectedCount: number;
  completeness: CompletenessStatus;
  completenessNote: string;
  questionCount: number;
  attemptCount: number;
}

export interface Paper extends PaperMeta {
  contentHash: string;
  questions: Question[];
}

export interface AttemptRecord {
  id: string;
  paperId: string;
  mode: "exam" | "practice";
  status: "in_progress" | "submitted";
  startedAt: Date;
  submittedAt: Date | null;
  elapsedSec: number;
  score: number;
  correctCount: number;
  /** 交卷时逐题判分快照；历史数据为空 */
  snapshot: import("./result-snapshot").ResultSnapshot | null;
  /** 交卷时题库 contentHash；历史数据为空串 */
  paperSnapshotKey: string;
}

export interface AnswerRecord {
  questionId: string;
  answer: string[];
  isCorrect: boolean;
  /** 编程题人工评分；客观题为 null */
  manualScore: number | null;
}

/** 错题本 / 收藏里的条目：题目 + 出处 */
export interface StudyItem {
  question: Question;
  paperId: string;
  paperTitle: string;
  wrongCount: number;
}

/** /papers 列表页展示的个人作答进度 */
export interface PaperProgress {
  paperId: string;
  inProgressAttemptId: string | null;
  inProgressMode: "exam" | "practice" | null;
  submittedCount: number;
  bestScore: number | null;
  /** 最高正确率（%），按已交卷记录的客观题正确率取最高值；无交卷记录时为 null */
  bestAccuracy: number | null;
  latestScore: number | null;
  latestAttemptId: string | null;
  latestMode: "exam" | "practice" | null;
}

/** /me 练习记录条目 */
export interface AttemptSummary {
  id: string;
  paperId: string;
  paperTitle: string;
  moduleCode: string;
  paperKind: PaperKind;
  boardCode: string;
  subjectCode: string;
  level: number;
  year: number;
  month: number;
  groupCode: string;
  roundCode: string;
  durationMin: number;
  totalScore: number;
  mode: "exam" | "practice";
  status: "in_progress" | "submitted";
  startedAt: Date;
  submittedAt: Date | null;
  elapsedSec: number;
  score: number;
  correctCount: number;
  answeredCount: number;
  questionCount: number;
}

/** 服务端计时校准结果 */
export interface AttemptTiming {
  status: "in_progress" | "submitted";
  elapsedSec: number;
  durationSec: number;
  remainingSec: number;
}

/** 题型统计（结果页） */
export interface TypeStat {
  type: QuestionType;
  typeLabel: string;
  total: number;
  correct: number;
  wrong: number;
  accuracy: number;
  wrongNos: number[];
}
