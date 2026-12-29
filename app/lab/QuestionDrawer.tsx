"use client";

import { useEffect, useRef } from "react";
import { Blocks } from "@/components/Blocks";
import type { LabQuestionView } from "@/lib/view/adapters";

interface QuestionSwitchItem {
  no: number;
  label: string;
}

interface Props {
  open: boolean;
  question: LabQuestionView | null;
  onClose: () => void;
  codingQuestions?: QuestionSwitchItem[];
  onSwitch?: (no: number) => void;
  switching?: boolean;
}

/** 题目抽屉：只在 Next 外壳渲染，不挤压、不销毁 Scratch iframe */
export function QuestionDrawer({
  open,
  question,
  onClose,
  codingQuestions = [],
  onSwitch,
  switching = false,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // 大图打开时，Esc 先关大图，不连带关闭题目抽屉
      if (document.querySelector('[aria-label="图片大图"]')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || !question) return null;

  return (
    <div
      className="fixed inset-0 z-30 flex justify-end bg-black/30"
      onClick={onClose}
      role="presentation"
    >
      <aside
        id="lab-question-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`第 ${question.no} 题`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col bg-white shadow-2xl md:w-[420px] md:max-w-[92vw]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              第 {question.no} 题 · {question.typeLabel}
            </p>
            <p className="text-[11px] text-muted">{question.score} 分</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭题目"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-lg leading-none text-muted"
          >
            ×
          </button>
        </div>
        {codingQuestions.length > 1 && onSwitch && question && (
          <div className="shrink-0 border-b border-line bg-page/60 px-4 py-2.5">
            <label
              htmlFor="lab-drawer-switch"
              className="mb-1 block text-[11px] text-muted"
            >
              切换本卷编程题
            </label>
            <select
              id="lab-drawer-switch"
              value={question.no}
              disabled={switching}
              onChange={(e) => onSwitch(Number(e.target.value))}
              className="min-h-10 w-full rounded-lg border border-line bg-white px-2.5 text-xs outline-none focus:border-brand disabled:opacity-50"
            >
              {codingQuestions.map((q) => (
                <option key={q.no} value={q.no}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {question.blocks.length > 0 ? (
            <Blocks blocks={question.blocks} />
          ) : (
            <p className="text-xs text-muted">本题暂无题干内容。</p>
          )}
        </div>
      </aside>
    </div>
  );
}
