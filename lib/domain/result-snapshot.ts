import { correctLabels } from "./scoring";
import type { Question, QuestionType } from "./types";

/** 交卷时冻结的单题判分快照（写入 Attempt.snapshotJson） */
export interface ResultSnapshotItem {
  type: QuestionType;
  score: number;
  answer: string[];
  isCorrect: boolean;
  correctOptions: string[];
  analysis: string;
  analysisHtml: string;
  manualScore: number | null;
}

export type ResultSnapshot = Record<string, ResultSnapshotItem>;

export function parseResultSnapshot(raw: string | null | undefined): ResultSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.length === 0) return null;
    const out: ResultSnapshot = {};
    for (const [questionId, value] of entries) {
      if (!value || typeof value !== "object") continue;
      const v = value as Partial<ResultSnapshotItem>;
      if (typeof v.type !== "string" || typeof v.score !== "number") continue;
      out[questionId] = {
        type: v.type as QuestionType,
        score: v.score,
        answer: Array.isArray(v.answer) ? v.answer.map(String) : [],
        isCorrect: Boolean(v.isCorrect),
        correctOptions: Array.isArray(v.correctOptions)
          ? v.correctOptions.map(String)
          : [],
        analysis: typeof v.analysis === "string" ? v.analysis : "",
        analysisHtml: typeof v.analysisHtml === "string" ? v.analysisHtml : "",
        manualScore: typeof v.manualScore === "number" ? v.manualScore : null,
      };
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/** 按交卷时的题目与作答构造快照；判分结果来自 gradePaper/manual 评分 */
export function buildResultSnapshot(
  questions: Question[],
  answers: Record<string, string[]>,
  isCorrectById: Record<string, boolean>,
  manual: Record<string, number | null>,
): ResultSnapshot {
  const snapshot: ResultSnapshot = {};
  for (const q of questions) {
    snapshot[q.id] = {
      type: q.type,
      score: q.score,
      answer: answers[q.id] ?? [],
      isCorrect: Boolean(isCorrectById[q.id]),
      correctOptions: correctLabels(q),
      analysis: q.analysis,
      analysisHtml: q.analysisHtml,
      manualScore: manual[q.id] ?? null,
    };
  }
  return snapshot;
}
