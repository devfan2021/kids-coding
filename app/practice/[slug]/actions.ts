"use server";

import { revalidatePath } from "next/cache";
import { requireLearner } from "@/lib/auth";
import { attemptRepository, paperRepository } from "@/lib/data";
import { gradeAnswer } from "@/lib/domain/scoring";
import { AppError, actionFailure, type ActionResult } from "@/lib/domain/errors";

/** 单题作答落库：判分在服务端做，客户端拿不到正确答案 */
export async function saveAnswerAction(
  attemptId: string,
  paperId: string,
  questionId: string,
  answer: string[],
): Promise<ActionResult<null>> {
  try {
    const user = await requireLearner();
    const paper = await paperRepository.get(paperId);
    const question = paper?.questions.find((q) => q.id === questionId);
    if (!paper || !question) {
      return actionFailure(new AppError("NOT_FOUND", "题目不存在"));
    }
    await attemptRepository.saveAnswer(
      user.id,
      attemptId,
      questionId,
      answer,
      gradeAnswer(question, answer),
    );
    return { ok: true, data: null };
  } catch (err) {
    return actionFailure(err, "保存答案失败");
  }
}

export async function submitAttemptAction(
  attemptId: string,
  elapsedSec?: number,
): Promise<ActionResult<{ attemptId: string }>> {
  try {
    const user = await requireLearner();
    const record = await attemptRepository.submit(user.id, attemptId, elapsedSec);
    revalidatePath("/papers");
    revalidatePath("/me");
    return { ok: true, data: { attemptId: record.id } };
  } catch (err) {
    return actionFailure(err, "交卷失败");
  }
}
