"use server";

import { revalidatePath } from "next/cache";
import { CURRENT_USER } from "@/lib/auth";
import { withBasePath } from "@/lib/base-path";
import { attemptRepository, studyRepository } from "@/lib/data";

/** 收藏 / 取消收藏，返回切换后的状态 */
export async function toggleFavoriteAction(questionId: string): Promise<boolean> {
  const saved = await studyRepository.toggleFavorite(CURRENT_USER.id, questionId);
  revalidatePath(withBasePath("/favorites"));
  return saved;
}

/** 收藏页「取消收藏」表单用 */
export async function removeFavoriteAction(questionId: string): Promise<void> {
  await studyRepository.toggleFavorite(CURRENT_USER.id, questionId);
  revalidatePath(withBasePath("/favorites"));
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
  revalidatePath(withBasePath(`/result/${attemptId}`));
  return attempt.score;
}
