"use client";

import { useEffect, useRef, useState } from "react";
import type { ScratchSubmissionCheck } from "@/lib/domain/scratch-grading";

export interface EvaluationView {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checks: ScratchSubmissionCheck[];
  createdAt: string;
}

interface Props {
  evaluation: EvaluationView;
  questionNo: number;
  confirming: boolean;
  confirmedScore: number | null;
  confirmError: string;
  onClose: () => void;
  onConfirm: (score: number) => void;
}

/** 提交后的自动检查结果与人工确认弹层 */
export function EvaluationPanel({
  evaluation,
  questionNo,
  confirming,
  confirmedScore,
  confirmError,
  onClose,
  onConfirm,
}: Props) {
  const [score, setScore] = useState(evaluation.suggestedScore);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setScore(evaluation.suggestedScore);
  }, [evaluation.id, evaluation.suggestedScore]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const passedCount = evaluation.checks.filter((c) => c.passed).length;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-3"
      onClick={onClose}
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="自动检查结果"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-medium">自动检查结果 · 第 {questionNo} 题</h2>
            <p className="text-[11px] text-muted">
              通过 {passedCount}/{evaluation.checks.length} 项检查
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭自动检查结果"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-lg leading-none text-muted"
          >
            ×
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div className="rounded-xl border border-brand/20 bg-brand-soft/40 px-3 py-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs text-muted">建议评分</p>
                <p className="mt-0.5 text-2xl font-semibold tabular-nums text-brand">
                  {evaluation.suggestedScore}
                  <span className="ml-1 text-sm font-normal text-muted">
                    / {evaluation.maxScore} 分
                  </span>
                </p>
              </div>
              <div className="text-right text-[11px] leading-5 text-muted">
                <p>自动检查得分 {evaluation.autoScore} 分</p>
                <p>已保存本次提交快照</p>
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-muted">
              自动评分仅依据积木结构检查，可能有误；请对照评分标准确认或调整下方分数。
            </p>
          </div>

          <ul className="mt-3 space-y-1.5">
            {evaluation.checks.map((c) => (
              <li
                key={c.id}
                className={`flex gap-2 rounded-lg border px-2.5 py-2 text-[11px] leading-5 ${
                  c.passed
                    ? "border-line bg-white text-ink"
                    : "border-line bg-page text-muted"
                }`}
              >
                <span className={c.passed ? "text-good" : "text-muted"}>
                  {c.passed ? "✓" : "✗"}
                </span>
                <span className="min-w-0 flex-1">
                  <span>{c.label}（{c.points} 分）</span>
                  <span className="ml-1 block text-muted">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 rounded-xl border border-line bg-page px-3 py-3">
            <div className="flex items-center justify-between">
              <label htmlFor="lab-confirm-score" className="text-xs text-muted">
                人工确认分数（可调整）
              </label>
              <span className="text-sm font-medium tabular-nums">
                {score} / {evaluation.maxScore} 分
              </span>
            </div>
            <input
              id="lab-confirm-score"
              type="range"
              min={0}
              max={evaluation.maxScore}
              step={1}
              value={score}
              aria-label="人工确认分数"
              onChange={(e) => setScore(Number(e.target.value))}
              className="mt-2 h-11 w-full accent-[var(--color-brand)]"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-muted">
                {confirmedScore != null
                  ? `已确认 ${confirmedScore} 分`
                  : "确认后将写入本次作答分数"}
              </span>
              <button
                type="button"
                onClick={() => onConfirm(score)}
                disabled={confirming}
                className="min-h-10 rounded-lg bg-brand px-4 text-xs font-medium text-white disabled:opacity-60"
              >
                {confirming
                  ? "确认中…"
                  : confirmedScore != null
                    ? "更新确认分数"
                    : "确认分数"}
              </button>
            </div>
            {confirmError && (
              <p role="alert" className="mt-2 text-[11px] text-rose-600">
                {confirmError}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
