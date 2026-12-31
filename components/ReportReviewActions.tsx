"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  dismissQuestionReportAction,
  reopenQuestionReportAction,
} from "@/app/settings/actions";
import {
  QUESTION_REPORT_NOTE_MAX,
  type QuestionReportStatus,
} from "@/lib/domain/question-report";

export function ReportReviewActions({
  reportId,
  status,
}: {
  reportId: string;
  status: QuestionReportStatus;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, pending]);

  function dismiss() {
    setError(null);
    startTransition(async () => {
      const res = await dismissQuestionReportAction(reportId, note);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setOpen(false);
      setNote("");
      router.refresh();
    });
  }

  function reopen() {
    setError(null);
    startTransition(async () => {
      const res = await reopenQuestionReportAction(reportId);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      router.refresh();
    });
  }

  if (status !== "pending") {
    return (
      <span className="inline-flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={reopen}
          disabled={pending}
          className="text-[11px] text-muted underline-offset-2 hover:text-brand hover:underline disabled:opacity-50"
        >
          {pending ? "处理中…" : "重新打开"}
        </button>
        {error && <span className="text-[11px] text-rose-600">{error}</span>}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        disabled={pending}
        className="text-[11px] text-muted underline-offset-2 hover:text-warn hover:underline disabled:opacity-50"
      >
        标记无需修改
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onClick={() => {
            if (!pending) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="标记无需修改"
            className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-ink">标记为无需修改</h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              该反馈会归档为「无需修改」，可随时重新打开；不会改动题库内容。
            </p>
            <label className="mt-3 block">
              <span className="text-[11px] font-medium text-muted">处理说明（可选）</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={QUESTION_REPORT_NOTE_MAX}
                placeholder="例如：经核对原题与答案无误 / 已重复反馈"
                className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-xs leading-5 outline-none focus:border-brand/50"
              />
            </label>
            {error && (
              <p role="alert" className="mt-2 text-xs text-rose-600">
                {error}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={pending}
                className="min-h-10 rounded-xl border border-line bg-white px-3.5 text-xs font-medium text-ink disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={dismiss}
                disabled={pending}
                className="min-h-10 rounded-xl bg-warn px-4 text-xs font-medium text-white disabled:opacity-50"
              >
                {pending ? "处理中…" : "确认标记"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
