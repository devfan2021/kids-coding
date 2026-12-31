"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { submitQuestionReportAction } from "@/app/actions";
import {
  QUESTION_REPORT_CATEGORIES,
  QUESTION_REPORT_CATEGORY_LABEL,
  QUESTION_REPORT_DETAIL_MAX,
  type QuestionReportCategory,
  type QuestionReportSource,
  type QuestionReportStatus,
} from "@/lib/domain/question-report";
import type { QuestionReportView } from "@/lib/view/question-report";

interface Props {
  paperId: string;
  questionId: string;
  questionNo: number;
  source: QuestionReportSource;
  attemptId?: string | null;
  initialReports?: QuestionReportView[];
  onSubmitted?: (report: QuestionReportView) => void;
}

function statusBadgeClass(status: QuestionReportStatus): string {
  if (status === "pending") return "bg-warn/10 text-warn";
  if (status === "resolved") return "bg-good/10 text-good";
  return "bg-page text-muted";
}

function ReportItem({ report }: { report: QuestionReportView }) {
  return (
    <li className="rounded-lg border border-line bg-page/50 px-2.5 py-2 text-[11px] leading-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] ${statusBadgeClass(report.status)}`}
        >
          {report.statusLabel}
        </span>
        <span className="text-muted">
          {report.categoryLabel} · {report.sourceLabel} · {report.createdAtLabel}
        </span>
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words text-ink">{report.detail}</p>
      {report.resolutionNote && (
        <p className="mt-1 whitespace-pre-wrap break-words text-muted">
          处理说明：{report.resolutionNote}
          {report.resolvedAtLabel ? ` · ${report.resolvedAtLabel}` : ""}
        </p>
      )}
    </li>
  );
}

export function QuestionReportButton({
  paperId,
  questionId,
  questionNo,
  source,
  attemptId,
  initialReports = [],
  onSubmitted,
}: Props) {
  const [reports, setReports] = useState<QuestionReportView[]>(initialReports);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<QuestionReportCategory>("other");
  const [detail, setDetail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const latest = reports[0] ?? null;
  const olderReports = reports.slice(1);
  // 只要还有待处理反馈，按钮就保持「待处理」，避免最新一条已修正遮盖历史未处理项
  const hasPending = reports.some((r) => r.status === "pending");
  const summaryStatus = hasPending ? "pending" : (latest?.status ?? null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, submitting]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function openDialog() {
    setError(null);
    setOpen(true);
  }

  function closeDialog() {
    if (submitting) return;
    setOpen(false);
    setError(null);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const text = detail.trim();
    if (!text || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitQuestionReportAction({
        paperId,
        questionId,
        questionNo,
        source,
        attemptId: attemptId ?? null,
        category,
        detail: text,
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setReports((prev) => [res.report, ...prev.filter((r) => r.id !== res.report.id)]);
      onSubmitted?.(res.report);
      setDetail("");
      setOpen(false);
      setToast("反馈提交成功");
    } catch {
      setError("提交失败，请检查网络后重试");
    } finally {
      setSubmitting(false);
    }
  }

  const buttonTone =
    summaryStatus === "pending"
      ? "border-warn/40 bg-warn/5 text-warn"
      : summaryStatus === "resolved"
        ? "border-good/40 bg-good/5 text-good"
        : summaryStatus
          ? "border-line bg-page text-muted"
          : "border-line bg-white text-muted hover:border-brand/40 hover:text-brand";
  const buttonLabel =
    summaryStatus === "pending"
      ? "已反馈 · 待处理"
      : summaryStatus === "resolved"
        ? "已反馈 · 已修正"
        : summaryStatus
          ? "已反馈 · 无需修改"
          : "纠错";

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={`no-print inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] transition-colors ${buttonTone}`}
      >
        <Icon name={summaryStatus === "resolved" ? "check-circle" : "flag"} size={12} />
        {buttonLabel}
      </button>

      {open && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onClick={closeDialog}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`report-dialog-title-${questionId}`}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                <Icon name="flag" size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id={`report-dialog-title-${questionId}`}
                  className="text-base font-semibold text-ink"
                >
                  题目纠错
                </h2>
                <p className="mt-1 text-xs leading-5 text-muted">
                  第 {questionNo} 题 · 提交后由维护者统一核查处理
                </p>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                disabled={submitting}
                aria-label="关闭"
                className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg leading-none text-muted transition-colors hover:bg-page disabled:opacity-40"
              >
                ×
              </button>
            </div>

            {latest && (
              <div className="mt-4">
                <p className="text-[11px] font-medium text-muted">
                  {olderReports.length > 0
                    ? `我的反馈（共 ${reports.length} 条）`
                    : "我的反馈"}
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  <ReportItem report={latest} />
                </ul>
                {olderReports.length > 0 && (
                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-[11px] text-muted hover:text-brand">
                      查看历史反馈（{olderReports.length} 条）
                    </summary>
                    <ul className="mt-1.5 max-h-40 space-y-1.5 overflow-y-auto">
                      {olderReports.map((report) => (
                        <ReportItem key={report.id} report={report} />
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            <form onSubmit={onSubmit} className="mt-4">
              <p className="text-xs font-medium text-ink">问题类型</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUESTION_REPORT_CATEGORIES.map((value) => {
                  const active = category === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCategory(value)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                        active
                          ? "border-brand bg-brand text-white"
                          : "border-line bg-white text-muted hover:border-brand/40"
                      }`}
                    >
                      {QUESTION_REPORT_CATEGORY_LABEL[value]}
                    </button>
                  );
                })}
              </div>

              <label className="mt-3 block">
                <span className="flex items-center justify-between text-xs font-medium text-ink">
                  <span>问题描述</span>
                  <span className="text-[10px] font-normal tabular-nums text-muted">
                    {detail.length}/{QUESTION_REPORT_DETAIL_MAX}
                  </span>
                </span>
                <textarea
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  rows={4}
                  maxLength={QUESTION_REPORT_DETAIL_MAX}
                  required
                  placeholder="请说明哪里有问题，例如：正确答案应为 B；选项文字缺字；解析步骤有误…"
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-xs leading-5 outline-none focus:border-brand/50"
                />
              </label>

              {error && (
                <div
                  role="alert"
                  className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600"
                >
                  {error}
                </div>
              )}

              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={submitting}
                  className="min-h-11 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-page disabled:opacity-50 sm:min-h-10"
                >
                  关闭
                </button>
                <button
                  type="submit"
                  disabled={submitting || !detail.trim()}
                  className="min-h-11 rounded-xl bg-brand px-5 text-sm font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-50 sm:min-h-10"
                >
                  {submitting ? "提交中…" : "提交反馈"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)+16px)] z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/95 px-5 py-3 text-sm font-medium text-white shadow-xl ring-1 ring-black/5"
        >
          <Icon name="check-circle" size={16} className="text-emerald-400" />
          {toast}
        </div>
      )}
    </>
  );
}
