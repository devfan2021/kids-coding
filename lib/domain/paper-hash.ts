import { createHash } from "node:crypto";

export interface HashableOption {
  label: string;
  content: string;
  image: string;
  isCorrect: boolean;
}

export interface HashableQuestion {
  id: string;
  stem: string;
  score: number;
  analysis: string;
  options: HashableOption[];
}

/**
 * 题库内容稳定哈希：题目 id / 题干 / 选项 / 分值 / 解析。
 * 题目按 id 排序、选项按 label 排序，避免 JSON 顺序变化导致误判「题库已更新」。
 */
export function computePaperContentHash(questions: HashableQuestion[]): string {
  const normalized = [...questions]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((q) => ({
      id: q.id,
      stem: q.stem,
      score: q.score,
      analysis: q.analysis,
      options: [...q.options]
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((o) => ({
          label: o.label,
          content: o.content,
          image: o.image,
          isCorrect: o.isCorrect,
        })),
    }));
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}
