"use server";

import { revalidatePath } from "next/cache";
import { requireLearner } from "@/lib/auth";
import { attemptRepository, questionReportRepository, studyRepository } from "@/lib/data";
import {
  AppError,
  actionFailure,
  toAppError,
  type ActionResult,
  type ErrorPayload,
} from "@/lib/domain/errors";
import {
  isQuestionReportCategory,
  isQuestionReportSource,
  QUESTION_REPORT_DETAIL_MAX,
} from "@/lib/domain/question-report";
import { toQuestionReportView, type QuestionReportView } from "@/lib/view/question-report";

/** 收藏 / 取消收藏，返回切换后的状态 */
export async function toggleFavoriteAction(
  questionId: string,
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const user = await requireLearner();
    const saved = await studyRepository.toggleFavorite(user.id, questionId);
    revalidatePath("/favorites");
    return { ok: true, data: { saved } };
  } catch (err) {
    return actionFailure(err, "收藏操作失败，请稍后重试");
  }
}

/** 收藏页「取消收藏」表单用：幂等移除，不会在重复触发时反向新增 */
export async function removeFavoriteAction(questionId: string): Promise<ActionResult<null>> {
  try {
    const user = await requireLearner();
    await studyRepository.removeFavorite(user.id, questionId);
    revalidatePath("/favorites");
    return { ok: true, data: null };
  } catch (err) {
    return actionFailure(err, "取消收藏失败，请稍后重试");
  }
}

/** 记录编程题人工评分，返回该次作答的新总分 */
export async function saveCodingScoreAction(
  attemptId: string,
  questionId: string,
  score: number,
): Promise<ActionResult<{ score: number }>> {
  try {
    const user = await requireLearner();
    const attempt = await attemptRepository.scoreCoding(
      user.id,
      attemptId,
      questionId,
      score,
    );
    revalidatePath(`/result/${attemptId}`);
    return { ok: true, data: { score: attempt.score } };
  } catch (err) {
    return actionFailure(err, "分数保存失败，请重试");
  }
}

export interface SubmitQuestionReportActionInput {
  paperId: string;
  questionId: string;
  questionNo: number;
  source: string;
  attemptId?: string | null;
  category: string;
  detail: string;
}

export type SubmitQuestionReportResult =
  | { ok: true; report: QuestionReportView }
  | { ok: false; error: ErrorPayload };

/** 结果页 / 答题页提交题目纠错反馈，统一进入维护者后台待处理队列 */
export async function submitQuestionReportAction(
  input: SubmitQuestionReportActionInput,
): Promise<SubmitQuestionReportResult> {
  try {
    const user = await requireLearner();
    const invalid = (message: string) =>
      actionFailure(new AppError("VALIDATION", message));
    if (typeof input?.paperId !== "string" || !input.paperId) {
      return invalid("试卷信息缺失");
    }
    if (typeof input?.questionId !== "string" || !input.questionId) {
      return invalid("题目信息缺失");
    }
    if (!Number.isInteger(input.questionNo) || input.questionNo <= 0) {
      return invalid("题号无效");
    }
    if (!isQuestionReportSource(input.source)) {
      return invalid("反馈来源无效");
    }
    if (!isQuestionReportCategory(input.category)) {
      return invalid("请选择问题类型");
    }
    const detail = String(input.detail ?? "").trim();
    if (!detail) return invalid("请填写问题描述");
    if (detail.length > QUESTION_REPORT_DETAIL_MAX) {
      return invalid(`问题描述请控制在 ${QUESTION_REPORT_DETAIL_MAX} 字以内`);
    }

    const report = await questionReportRepository.create(user.id, {
      paperId: input.paperId,
      questionId: input.questionId,
      questionNo: input.questionNo,
      source: input.source,
      attemptId:
        typeof input.attemptId === "string" && input.attemptId ? input.attemptId : null,
      category: input.category,
      detail,
    });
    revalidatePath("/settings/review", "layout");
    return { ok: true, report: toQuestionReportView(report) };
  } catch (err) {
    return actionFailure(toAppError(err, "提交失败，请稍后重试"));
  }
}
