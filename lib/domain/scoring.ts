import type { Question, QuestionType } from "./types";

/** 客观题（可自动判分）；编程题需人工按评分标准给分 */
export function isObjective(type: QuestionType): boolean {
  return type === "single" || type === "multiple" || type === "judge";
}

export function correctLabels(q: Question): string[] {
  return q.options
    .filter((o) => o.isCorrect)
    .map((o) => o.label)
    .sort();
}

/** 单选/判断题：完全一致；多选题：集合完全相等（不全对即 0 分） */
export function gradeAnswer(q: Question, selected: string[]): boolean {
  if (!isObjective(q.type)) return false;
  const expected = correctLabels(q);
  const picked = [...selected].sort();
  return expected.length > 0 && expected.join(",") === picked.join(",");
}

export interface GradeResult {
  score: number;
  correctCount: number;
  gradedCount: number;
  pendingCount: number;
  answers: { questionId: string; answer: string[]; isCorrect: boolean }[];
}

/** 编程题人工评分合计：未评分不计，超出该题分值按上限截断 */
export function manualScoreTotal(
  questions: Question[],
  manual: Record<string, number | null>,
): number {
  let total = 0;
  for (const q of questions) {
    if (isObjective(q.type)) continue;
    const score = manual[q.id];
    if (score == null) continue;
    total += Math.min(Math.max(score, 0), q.score);
  }
  return total;
}

export function gradePaper(
  questions: Question[],
  answers: Record<string, string[]>,
): GradeResult {
  let score = 0;
  let correctCount = 0;
  let gradedCount = 0;
  let pendingCount = 0;
  const rows: GradeResult["answers"] = [];

  for (const q of questions) {
    const picked = answers[q.id] ?? [];
    if (!isObjective(q.type)) {
      pendingCount += 1;
      rows.push({ questionId: q.id, answer: picked, isCorrect: false });
      continue;
    }
    // 原卷未提供答案的客观题：不计分、不计入已判题数，避免误判为错题
    if (correctLabels(q).length === 0) {
      rows.push({ questionId: q.id, answer: picked, isCorrect: false });
      continue;
    }
    gradedCount += 1;
    const ok = gradeAnswer(q, picked);
    if (ok) {
      score += q.score;
      correctCount += 1;
    }
    rows.push({ questionId: q.id, answer: picked, isCorrect: ok });
  }
  return { score, correctCount, gradedCount, pendingCount, answers: rows };
}
