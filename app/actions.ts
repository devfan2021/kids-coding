"use server";

import { revalidatePath } from "next/cache";
import { CURRENT_USER } from "@/lib/auth";
import { attemptRepository, questionReportRepository, studyRepository } from "@/lib/data";
import {
  isQuestionReportCategory,
  isQuestionReportSource,
  QUESTION_REPORT_DETAIL_MAX,
} from "@/lib/domain/question-report";
import { toQuestionReportView, type QuestionReportView } from "@/lib/view/question-report";

/** 收藏 / 取消收藏，返回切换后的状态 */
export async function toggleFavoriteAction(questionId: string): Promise<boolean> {
  const saved = await studyRepository.toggleFavorite(CURRENT_USER.id, questionId);
  revalidatePath("/favorites");
  return saved;
}

/** 收藏页「取消收藏」表单用：幂等移除，不会在重复触发时反向新增 */
export async function removeFavoriteAction(questionId: string): Promise<void> {
  await studyRepository.removeFavorite(CURRENT_USER.id, questionId);
  revalidatePath("/favorites");
}

/** 记录编程题人工评分，返回该次作答的新总分 */
export async function saveCodingScoreAction(
  attemptId: string,
  questionId: string,
  score: number,
): Promise<number> {
  const attempt = await attemptRepository.scoreCoding(
    CURRENT_USER.id,
    attemptId,
    questionId,
    score,
  );
  revalidatePath(`/result/${attemptId}`);
  return attempt.score;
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
  | { ok: false; error: string };

/** 结果页 / 答题页提交题目纠错反馈，统一进入维护者后台待处理队列 */
export async function submitQuestionReportAction(
  input: SubmitQuestionReportActionInput,
): Promise<SubmitQuestionReportResult> {
  try {
    if (typeof input?.paperId !== "string" || !input.paperId) {
      return { ok: false, error: "试卷信息缺失" };
    }
    if (typeof input?.questionId !== "string" || !input.questionId) {
      return { ok: false, error: "题目信息缺失" };
    }
    if (!Number.isInteger(input.questionNo) || input.questionNo <= 0) {
      return { ok: false, error: "题号无效" };
    }
    if (!isQuestionReportSource(input.source)) {
      return { ok: false, error: "反馈来源无效" };
    }
    if (!isQuestionReportCategory(input.category)) {
      return { ok: false, error: "请选择问题类型" };
    }
    const detail = String(input.detail ?? "").trim();
    if (!detail) return { ok: false, error: "请填写问题描述" };
    if (detail.length > QUESTION_REPORT_DETAIL_MAX) {
      return {
        ok: false,
        error: `问题描述请控制在 ${QUESTION_REPORT_DETAIL_MAX} 字以内`,
      };
    }

    const report = await questionReportRepository.create(CURRENT_USER.id, {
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
    return {
      ok: false,
      error: err instanceof Error ? err.message : "提交失败，请稍后重试",
    };
  }
}
