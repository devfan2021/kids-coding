"use server";

import { revalidatePath } from "next/cache";
import { attemptRepository, paperRepository } from "@/lib/data";
import { gradeAnswer } from "@/lib/domain/scoring";

/** 单题作答落库：判分在服务端做，客户端拿不到正确答案 */
export async function saveAnswerAction(
  attemptId: string,
  paperId: string,
  questionId: string,
  answer: string[],
) {
  const paper = await paperRepository.get(paperId);
  const question = paper?.questions.find((q) => q.id === questionId);
  if (!paper || !question) return { ok: false };

  try {
    await attemptRepository.saveAnswer(
      attemptId,
      questionId,
      answer,
      gradeAnswer(question, answer),
    );
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function submitAttemptAction(attemptId: string, elapsedSec?: number) {
  const record = await attemptRepository.submit(attemptId, elapsedSec);
  revalidatePath("/papers");
  revalidatePath("/me");
  return record.id;
}
