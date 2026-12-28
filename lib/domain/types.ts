/** 领域模型：不依赖 React / Prisma / 文件系统，可被前后端共用 */

export type QuestionType = "single" | "multiple" | "judge" | "coding";
export type Difficulty = "easy" | "medium" | "hard";
export type CompletenessStatus = "complete" | "incomplete" | "unknown";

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
  boardCode: string;
  subjectCode: string;
  level: number;
  year: number;
  month: number;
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
