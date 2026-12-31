"use client";

import { useEffect, useRef, useState } from "react";

export interface PythonEvaluationView {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  stdin: string;
  stdout: string;
  stderr: string;
  maxScore: number;
  createdAt: string;
}

interface Props {
  evaluation: PythonEvaluationView;
  questionNo: number;
  basePath: string;
  confirming: boolean;
  confirmedScore: number | null;
  confirmError: string;
  onClose: () => void;
  onConfirm: (score: number) => void;
}

/** 提交后的代码快照信息与人工确认评分弹层 */
export function PythonScorePanel({
  evaluation,
  questionNo,
  basePath,
  confirming,
  confirmedScore,
  confirmError,
  onClose,
  onConfirm,
}: Props) {
  const [score, setScore] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setScore(0);
  }, [evaluation.id]);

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

  const hasOutput = Boolean(evaluation.stdout || evaluation.stderr);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-3"
      onClick={onClose}
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="代码提交与评分"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-medium">已提交代码 · 第 {questionNo} 题</h2>
            <p className="text-[11px] text-muted">
              已保存本次代码快照与运行输出，可下载或在下方自评
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭代码提交结果"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-lg leading-none text-muted"
          >
            ×
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div className="rounded-xl border border-brand/20 bg-brand-soft/40 px-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-brand">代码快照已保存</p>
              <span className="text-[11px] text-muted">
                {new Date(evaluation.createdAt).toLocaleString("zh-CN", {
                  hour12: false,
                })}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <a
                href={`${basePath}/api/python/submission-files/${evaluation.id}`}
                className="inline-flex min-h-9 items-center rounded-lg border border-brand/40 bg-white px-3 text-xs font-medium text-brand"
              >
                下载提交的 .py
              </a>
              <span className="text-[11px] text-muted">
                {(evaluation.sizeBytes / 1024).toFixed(1)} KB
              </span>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-muted">
              提交快照不可修改；修改代码后再次点击「提交评分」会生成新的快照。
            </p>
          </div>

          <div className="mt-3 rounded-xl border border-line bg-page px-3 py-3">
            <h3 className="text-xs font-medium">提交时的运行输出</h3>
            {hasOutput ? (
              <div className="mt-2 max-h-44 space-y-2 overflow-y-auto">
                {evaluation.stdout && (
                  <pre className="whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-[11px] leading-5 text-ink">
                    {evaluation.stdout}
                  </pre>
                )}
                {evaluation.stderr && (
                  <pre className="whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-[11px] leading-5 text-rose-600">
                    {evaluation.stderr}
                  </pre>
                )}
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-muted">
                提交时没有运行输出（未运行或程序没有输出）。
              </p>
            )}
            {evaluation.stdin && (
              <p className="mt-2 text-[11px] leading-5 text-muted">
                运行输入：
                <span className="ml-1 whitespace-pre-wrap break-words font-mono">
                  {evaluation.stdin}
                </span>
              </p>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-line bg-page px-3 py-3">
            <div className="flex items-center justify-between">
              <label htmlFor="python-confirm-score" className="text-xs text-muted">
                按评分标准给自己打分（可调整）
              </label>
              <span className="text-sm font-medium tabular-nums">
                {score} / {evaluation.maxScore} 分
              </span>
            </div>
            <input
              id="python-confirm-score"
              type="range"
              min={0}
              max={evaluation.maxScore}
              step={1}
              value={score}
              aria-label="编程题自评分数"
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
