/** 题目纠错反馈的领域常量与类型（前后端共用，无 IO / React 依赖） */

export const QUESTION_REPORT_SOURCES = ["result", "practice"] as const;
export type QuestionReportSource = (typeof QUESTION_REPORT_SOURCES)[number];

export const QUESTION_REPORT_SOURCE_LABEL: Record<QuestionReportSource, string> = {
  result: "考试结果页",
  practice: "答题页",
};

export const QUESTION_REPORT_CATEGORIES = [
  "stem",
  "options",
  "answer",
  "analysis",
  "image",
  "coding",
  "other",
] as const;
export type QuestionReportCategory = (typeof QUESTION_REPORT_CATEGORIES)[number];

export const QUESTION_REPORT_CATEGORY_LABEL: Record<QuestionReportCategory, string> = {
  stem: "题干/描述",
  options: "选项",
  answer: "答案",
  analysis: "解析",
  image: "图片",
  coding: "编程题要求",
  other: "其他问题",
};

export const QUESTION_REPORT_STATUSES = ["pending", "resolved", "dismissed"] as const;
export type QuestionReportStatus = (typeof QUESTION_REPORT_STATUSES)[number];

export const QUESTION_REPORT_STATUS_LABEL: Record<QuestionReportStatus, string> = {
  pending: "待处理",
  resolved: "已修正",
  dismissed: "无需修改",
};

export const QUESTION_REPORT_DETAIL_MAX = 500;
export const QUESTION_REPORT_NOTE_MAX = 500;

export function isQuestionReportSource(value: unknown): value is QuestionReportSource {
  return typeof value === "string" && (QUESTION_REPORT_SOURCES as readonly string[]).includes(value);
}

export function isQuestionReportCategory(value: unknown): value is QuestionReportCategory {
  return (
    typeof value === "string" && (QUESTION_REPORT_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isQuestionReportStatus(value: unknown): value is QuestionReportStatus {
  return (
    typeof value === "string" && (QUESTION_REPORT_STATUSES as readonly string[]).includes(value)
  );
}

/** 数据层记录；id 关联稳定题目 id `<slug>-q<no>`，attemptId 仅作上下文不设外键 */
export interface QuestionReportRecord {
  id: string;
  userId: string;
  paperId: string;
  paperTitle: string;
  questionId: string;
  questionNo: number;
  source: QuestionReportSource;
  attemptId: string | null;
  category: QuestionReportCategory;
  detail: string;
  status: QuestionReportStatus;
  resolutionNote: string;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateQuestionReportInput {
  paperId: string;
  questionId: string;
  questionNo: number;
  source: QuestionReportSource;
  attemptId?: string | null;
  category: QuestionReportCategory;
  detail: string;
}
