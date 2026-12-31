import { prisma } from "./shared";
import { AppError } from "@/lib/domain/errors";
import type {
  QuestionReportFilter,
  QuestionReportRepository,
} from "./repository";
import {
  isQuestionReportCategory,
  isQuestionReportSource,
  isQuestionReportStatus,
  QUESTION_REPORT_DETAIL_MAX,
  QUESTION_REPORT_NOTE_MAX,
  type QuestionReportRecord,
} from "@/lib/domain/question-report";

type QuestionReportRow = {
  id: string;
  userId: string;
  paperId: string;
  questionId: string;
  questionNo: number;
  source: string;
  attemptId: string | null;
  category: string;
  detail: string;
  status: string;
  resolutionNote: string;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  paper?: { title: string };
};

function mapQuestionReportRow(row: QuestionReportRow): QuestionReportRecord {
  if (
    !isQuestionReportSource(row.source) ||
    !isQuestionReportCategory(row.category) ||
    !isQuestionReportStatus(row.status)
  ) {
    throw new AppError("INTERNAL", "反馈记录数据格式异常");
  }
  return {
    id: row.id,
    userId: row.userId,
    paperId: row.paperId,
    paperTitle: row.paper?.title ?? row.paperId,
    questionId: row.questionId,
    questionNo: row.questionNo,
    source: row.source,
    attemptId: row.attemptId,
    category: row.category,
    detail: row.detail,
    status: row.status,
    resolutionNote: row.resolutionNote,
    resolvedAt: row.resolvedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const questionReportInclude = { paper: { select: { title: true } } } as const;

function cleanNote(note: string | undefined): string {
  return String(note ?? "")
    .trim()
    .slice(0, QUESTION_REPORT_NOTE_MAX);
}

export const questionReportRepository: QuestionReportRepository = {
  async create(userId, input) {
    if (!isQuestionReportSource(input.source)) throw new AppError("VALIDATION", "反馈来源无效");
    if (!isQuestionReportCategory(input.category)) throw new AppError("VALIDATION", "请选择问题类型");
    const detail = String(input.detail ?? "").trim();
    if (!detail) throw new AppError("VALIDATION", "请填写问题描述");
    if (detail.length > QUESTION_REPORT_DETAIL_MAX) {
      throw new AppError("VALIDATION", `问题描述请控制在 ${QUESTION_REPORT_DETAIL_MAX} 字以内`);
    }
    if (!Number.isInteger(input.questionNo) || input.questionNo <= 0) {
      throw new AppError("VALIDATION", "题号无效");
    }

    const link = await prisma.paperQuestion.findUnique({
      where: {
        paperId_questionId: { paperId: input.paperId, questionId: input.questionId },
      },
      select: { no: true },
    });
    if (!link || link.no !== input.questionNo) {
      throw new AppError("VALIDATION", "题目与试卷不匹配，无法提交反馈");
    }

    let attemptId: string | null = null;
    if (input.attemptId) {
      const attempt = await prisma.attempt.findFirst({
        where: { id: input.attemptId, userId, paperId: input.paperId },
        select: { id: true },
      });
      if (!attempt) throw new AppError("NOT_FOUND", "作答记录不存在，无法提交反馈");
      attemptId = attempt.id;
    }

    // 相同内容且仍在待处理中的重复提交直接复用原记录，避免连点/重试产生多条重复反馈
    const duplicate = await prisma.questionReport.findFirst({
      where: {
        userId,
        paperId: input.paperId,
        questionId: input.questionId,
        category: input.category,
        detail,
        status: "pending",
      },
      orderBy: { createdAt: "desc" },
      include: questionReportInclude,
    });
    if (duplicate) return mapQuestionReportRow(duplicate);

    const row = await prisma.questionReport.create({
      data: {
        userId,
        paperId: input.paperId,
        questionId: input.questionId,
        questionNo: input.questionNo,
        source: input.source,
        attemptId,
        category: input.category,
        detail,
      },
      include: questionReportInclude,
    });
    return mapQuestionReportRow(row);
  },

  async get(id) {
    if (!id) return null;
    const row = await prisma.questionReport.findUnique({
      where: { id },
      include: questionReportInclude,
    });
    return row ? mapQuestionReportRow(row) : null;
  },

  async list(filter: QuestionReportFilter = {}) {
    const rows = await prisma.questionReport.findMany({
      where: {
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.paperId ? { paperId: filter.paperId } : {}),
        ...(filter.questionNo ? { questionNo: filter.questionNo } : {}),
        ...(filter.userId ? { userId: filter.userId } : {}),
      },
      include: questionReportInclude,
      orderBy: { createdAt: "desc" },
      ...(filter.limit && filter.limit > 0 ? { take: filter.limit } : {}),
    });
    return rows.map(mapQuestionReportRow);
  },

  async listForUserPaper(userId, paperId) {
    return this.list({ userId, paperId });
  },

  async listByIds(ids) {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
    if (unique.length === 0) return [];
    const rows = await prisma.questionReport.findMany({
      where: { id: { in: unique } },
      include: questionReportInclude,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapQuestionReportRow);
  },

  async pendingCountByPaper() {
    const rows = await prisma.questionReport.findMany({
      where: { status: "pending" },
      select: { paperId: true },
    });
    const out: Record<string, number> = {};
    for (const row of rows) {
      out[row.paperId] = (out[row.paperId] ?? 0) + 1;
    }
    return out;
  },

  async pendingTotal() {
    return prisma.questionReport.count({ where: { status: "pending" } });
  },

  async setStatus(id, status, resolutionNote) {
    if (!isQuestionReportStatus(status)) throw new AppError("VALIDATION", "反馈状态无效");
    try {
      const row = await prisma.questionReport.update({
        where: { id },
        data: {
          status,
          resolutionNote: status === "pending" ? "" : cleanNote(resolutionNote),
          resolvedAt: status === "pending" ? null : new Date(),
        },
        include: questionReportInclude,
      });
      return mapQuestionReportRow(row);
    } catch {
      throw new AppError("NOT_FOUND", "反馈记录不存在");
    }
  },

  async resolveMany(ids, resolutionNote) {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
    if (unique.length === 0) return 0;
    const result = await prisma.questionReport.updateMany({
      where: { id: { in: unique }, status: "pending" },
      data: {
        status: "resolved",
        resolutionNote: cleanNote(resolutionNote),
        resolvedAt: new Date(),
      },
    });
    return result.count;
  },
};
