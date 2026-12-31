"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCodingScoreAction } from "@/app/actions";

interface Props {
  attemptId: string;
  questionId: string;
  maxScore: number;
  /** 已评分数，null 表示尚未评分 */
  current: number | null;
  /** 自动检查建议分，未人工确认时预填 */
  suggestedScore?: number | null;
}

/** 编程题自评：按评分标准给自己打分，记录后总分随之更新 */
export function CodingScoreForm({
  attemptId,
  questionId,
  maxScore,
  current,
  suggestedScore = null,
}: Props) {
  const router = useRouter();
  const [value, setValue] = useState(
    Math.min(Math.max(current ?? suggestedScore ?? 0, 0), maxScore),
  );
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function save() {
    setError("");
    startTransition(async () => {
      try {
        const res = await saveCodingScoreAction(attemptId, questionId, value);
        if (!res.ok) {
          setError(res.error.message);
          return;
        }
        router.refresh();
      } catch {
        setError("分数保存失败，请重试");
      }
    });
  }

  return (
    <div className="mt-3 rounded-lg border border-line bg-page px-3 py-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted">按评分标准给自己打分</span>
        <span className="text-sm font-medium tabular-nums">
          {value} / {maxScore} 分
        </span>
      </div>

      <input
        type="range"
        min={0}
        max={maxScore}
        step={1}
        value={value}
        aria-label="编程题自评分数"
        onChange={(e) => setValue(Number(e.target.value))}
        className="mt-2 h-11 w-full accent-[var(--color-brand)]"
      />

      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] text-muted">
          {current == null
            ? suggestedScore != null
              ? `自动建议 ${suggestedScore} 分，已预填，请确认或调整`
              : "尚未评分"
            : `已确认 ${current} 分，可修改`}
        </span>
        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="h-11 rounded-lg bg-brand px-4 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "保存中…" : current == null ? "确认分数" : "更新分数"}
        </button>
      </div>

      {error && <p className="mt-1 text-[11px] text-rose-600">{error}</p>}
    </div>
  );
}
