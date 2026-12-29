"use client";

import { useEffect } from "react";

/** 结果页打印/导出工具栏：打印前展开所有解析，打印后恢复折叠状态 */
export function ResultToolbar() {
  useEffect(() => {
    let openedByPrint: HTMLDetailsElement[] = [];
    const beforePrint = () => {
      const closed = Array.from(document.querySelectorAll("details")).filter(
        (el): el is HTMLDetailsElement => el instanceof HTMLDetailsElement && !el.open,
      );
      for (const d of closed) d.open = true;
      openedByPrint = closed;
    };
    const afterPrint = () => {
      for (const d of openedByPrint) d.open = false;
      openedByPrint = [];
    };
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);

  return (
    <div className="no-print flex items-center gap-2">
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex min-h-9 items-center rounded-full border border-line bg-white px-3.5 text-xs text-ink"
      >
        打印 / 导出 PDF
      </button>
    </div>
  );
}
