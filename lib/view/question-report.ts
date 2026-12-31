import { formatDateTime } from "@/lib/domain/format";
import {
  QUESTION_REPORT_CATEGORY_LABEL,
  QUESTION_REPORT_SOURCE_LABEL,
  QUESTION_REPORT_STATUS_LABEL,
  type QuestionReportCategory,
  type QuestionReportRecord,
  type QuestionReportSource,
  type QuestionReportStatus,
} from "@/lib/domain/question-report";

/** 反馈记录 → 可安全下发给客户端组件的视图模型（时间已格式化） */
export interface QuestionReportView {
  id: string;
  paperId: string;
  paperTitle: string;
  questionId: string;
  questionNo: number;
  source: QuestionReportSource;
  sourceLabel: string;
  category: QuestionReportCategory;
  categoryLabel: string;
  detail: string;
  status: QuestionReportStatus;
  statusLabel: string;
  resolutionNote: string;
  resolvedAtLabel: string | null;
  createdAtLabel: string;
}

export function toQuestionReportView(record: QuestionReportRecord): QuestionReportView {
  return {
    id: record.id,
    paperId: record.paperId,
    paperTitle: record.paperTitle,
    questionId: record.questionId,
    questionNo: record.questionNo,
    source: record.source,
    sourceLabel: QUESTION_REPORT_SOURCE_LABEL[record.source],
    category: record.category,
    categoryLabel: QUESTION_REPORT_CATEGORY_LABEL[record.category],
    detail: record.detail,
    status: record.status,
    statusLabel: QUESTION_REPORT_STATUS_LABEL[record.status],
    resolutionNote: record.resolutionNote,
    resolvedAtLabel: record.resolvedAt ? formatDateTime(record.resolvedAt) : null,
    createdAtLabel: formatDateTime(record.createdAt),
  };
}

export function groupQuestionReportsByQuestion(
  records: QuestionReportRecord[],
): Record<string, QuestionReportView[]> {
  const out: Record<string, QuestionReportView[]> = {};
  for (const record of records) {
    const view = toQuestionReportView(record);
    (out[record.questionId] ??= []).push(view);
  }
  return out;
}
