"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Blocks } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { QuestionReportButton } from "@/components/QuestionReportButton";
import { BASE_PATH } from "@/lib/base-path";
import { accentTheme, paperAccent } from "@/lib/view/theme";
import { formatDuration } from "@/lib/domain/format";
import { codingEditorName } from "@/lib/domain/python";
import type { PracticePaperView, QuestionView } from "@/lib/view/adapters";
import type { QuestionReportView } from "@/lib/view/question-report";
import { toggleFavoriteAction } from "@/app/actions";
import { saveAnswerAction, submitAttemptAction } from "./actions";

const EMPTY_REPORTS: QuestionReportView[] = [];

interface Props {
  paper: PracticePaperView;
  attemptId: string;
  initialAnswers: Record<string, string[]>;
  initialFavorites: string[];
  initialReports: Record<string, QuestionReportView[]>;
  remainingSec: number;
  initialIndex: number;
}

function sameLabels(a: string[], b: string[]): boolean {
  const x = [...a].sort().join(",");
  const y = [...b].sort().join(",");
  return x === y;
}

/** 根据选项的图片/文字尺寸与屏幕宽度，决定单列或两列布局 */
function optionGridClass(question: QuestionView): string {
  const densities = question.options.map((o) => o.density);
  if (densities.length < 2) return "space-y-2.5";
  // 短选项（纯代码或短词组）在窄屏仍单列，屏宽足够时两列并排
  if (densities.every((d) => d === "inline")) {
    return "grid grid-cols-1 gap-2.5 sm:grid-cols-2";
  }
  if (densities.every((d) => d === "inline" || d === "responsive")) {
    return "grid grid-cols-1 gap-2.5 sm:grid-cols-2";
  }
  if (densities.every((d) => d !== "full")) {
    return "grid grid-cols-1 gap-2.5 md:grid-cols-2";
  }
  return "space-y-2.5";
}

export function PracticeShell({
  paper,
  attemptId,
  initialAnswers,
  initialFavorites,
  initialReports,
  remainingSec,
  initialIndex,
}: Props) {
  const router = useRouter();
  const [index, setIndex] = useState(
    Math.min(Math.max(initialIndex, 0), Math.max(paper.questions.length - 1, 0)),
  );
  const [answers, setAnswers] = useState<Record<string, string[]>>(initialAnswers);
  const durationSec = paper.durationMin * 60;
  const initialElapsed = Math.min(
    Math.max(durationSec - remainingSec, 0),
    durationSec,
  );
  const [remaining, setRemaining] = useState(remainingSec);
  const remainingRef = useRef(remainingSec);
  const deadlineRef = useRef<number | null>(null);
  const mode = paper.mode;
  const lastFlushedRef = useRef(initialElapsed);
  const submittingRef = useRef(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>(initialFavorites);
  const [reportsByQuestion, setReportsByQuestion] =
    useState<Record<string, QuestionReportView[]>>(initialReports);

  const question = paper.questions[index];
  const answeredCount = useMemo(
    () => paper.questions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length,
    [answers, paper.questions],
  );
  const blankQuestions = useMemo(
    () => paper.questions.filter((q) => (answers[q.id]?.length ?? 0) === 0),
    [answers, paper.questions],
  );

  const flushElapsed = useCallback(
    (useBeacon = false) => {
      if (submittingRef.current) return;
      const elapsedSec = Math.min(
        Math.max(durationSec - remainingRef.current, 0),
        durationSec,
      );
      if (elapsedSec === lastFlushedRef.current) return;
      lastFlushedRef.current = elapsedSec;
      const url = `${BASE_PATH}/api/practice/attempts/${attemptId}/elapsed`;
      const payload = JSON.stringify({ elapsedSec });
      if (useBeacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: "application/json" });
        if (navigator.sendBeacon(url, blob)) return;
      }
      void fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
        cache: "no-store",
      }).catch(() => {});
    },
    [attemptId, durationSec],
  );

  const fetchServerTiming = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/practice/attempts/${attemptId}/elapsed`, {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        status?: unknown;
        elapsedSec?: unknown;
        durationSec?: unknown;
        remainingSec?: unknown;
      };
      if (
        typeof data.elapsedSec !== "number" ||
        typeof data.durationSec !== "number" ||
        typeof data.remainingSec !== "number"
      ) {
        return null;
      }
      return {
        status: data.status === "submitted" ? ("submitted" as const) : ("in_progress" as const),
        elapsedSec: data.elapsedSec,
        durationSec: data.durationSec,
        remainingSec: data.remainingSec,
      };
    } catch {
      return null;
    }
  }, [attemptId]);

  // 只在页面可见且停留时计时；隐藏/离开/切到编辑器时暂停并保存已用时长
  // 剩余时间以服务端保存的 elapsedSec 为事实源：切回/恢复页面时与服务端对齐，客户端只做展示
  useEffect(() => {
    let interval: number | null = null;
    let disposed = false;

    const sync = () => {
      if (deadlineRef.current === null) return remainingRef.current;
      const rem = Math.max(
        0,
        Math.ceil((deadlineRef.current - performance.now()) / 1000),
      );
      if (rem !== remainingRef.current) {
        remainingRef.current = rem;
        setRemaining(rem);
      }
      if (rem <= 0 && interval !== null) {
        window.clearInterval(interval);
        interval = null;
        deadlineRef.current = null;
      }
      return rem;
    };

    const start = () => {
      if (disposed || interval !== null || remainingRef.current <= 0) return;
      deadlineRef.current = performance.now() + remainingRef.current * 1000;
      interval = window.setInterval(sync, 250);
    };

    const stop = () => {
      if (interval !== null) {
        window.clearInterval(interval);
        interval = null;
      }
      if (deadlineRef.current !== null) {
        const rem = Math.max(
          0,
          Math.ceil((deadlineRef.current - performance.now()) / 1000),
        );
        deadlineRef.current = null;
        remainingRef.current = rem;
        setRemaining(rem);
      }
    };

    const pauseAndFlush = (beacon = false) => {
      stop();
      flushElapsed(beacon);
    };

    const reconcile = async () => {
      const timing = await fetchServerTiming();
      if (disposed) return;
      if (!timing) {
        if (document.visibilityState !== "hidden") start();
        return;
      }
      if (timing.status === "submitted") {
        router.replace(`/result/${attemptId}`);
        return;
      }
      // 本地已走时与服务端取较大值，避免同步请求迟到反而多给时间
      const localElapsed = Math.min(
        Math.max(durationSec - remainingRef.current, 0),
        durationSec,
      );
      const used = Math.min(
        Math.max(localElapsed, timing.elapsedSec),
        timing.durationSec,
      );
      const rem = Math.max(timing.durationSec - used, 0);
      remainingRef.current = rem;
      setRemaining(rem);
      if (rem > 0 && document.visibilityState !== "hidden") start();
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") pauseAndFlush(true);
      else void reconcile();
    };
    const onPageHide = () => pauseAndFlush(true);
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void reconcile();
    };

    if (document.visibilityState !== "hidden") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    // 每秒同步展示并落库一次已用时长：刷新/异常关闭最多损失 1 秒，避免倒计时漂移
    const flushTimer = window.setInterval(() => {
      sync();
      flushElapsed(false);
    }, 1000);
    return () => {
      disposed = true;
      window.clearInterval(flushTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      pauseAndFlush(true);
    };
  }, [attemptId, durationSec, flushElapsed, fetchServerTiming, router]);

  const performSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const elapsedSec = Math.min(
      Math.max(durationSec - remainingRef.current, 0),
      durationSec,
    );
    try {
      const res = await submitAttemptAction(attemptId, elapsedSec);
      if (!res.ok) {
        submittingRef.current = false;
        setSubmitting(false);
        setSubmitError(res.error.message);
        return;
      }
      router.push(`/result/${res.data.attemptId}`);
    } catch {
      submittingRef.current = false;
      setSubmitting(false);
      setSubmitError("交卷失败，请检查网络后重试");
    }
  }, [attemptId, durationSec, router]);

  function openSubmitDialog() {
    if (submitting || submittingRef.current) return;
    setSheetOpen(false);
    setSubmitError(null);
    setSubmitDialogOpen(true);
  }

  function closeSubmitDialog() {
    if (submitting) return;
    setSubmitDialogOpen(false);
    setSubmitError(null);
  }

  useEffect(() => {
    if (!submitDialogOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        setSubmitDialogOpen(false);
        setSubmitError(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [submitDialogOpen, submitting]);

  function pick(q: QuestionView, label: string) {
    if (remaining <= 0) return;
    const cur = answers[q.id] ?? [];
    // practice 单选题/判断题作答后锁定，防止反复点选直到蒙对；多选题可继续调整
    if (mode === "practice" && q.type !== "multiple" && cur.length > 0) return;
    const next =
      q.type === "multiple"
        ? cur.includes(label)
          ? cur.filter((l) => l !== label)
          : [...cur, label].sort()
        : [label];
    setAnswers((prev) => ({ ...prev, [q.id]: next }));
    void saveAnswerAction(attemptId, paper.id, q.id, next).catch(() => {});
  }

  function toggleFavorite(id: string) {
    const saved = favorites.includes(id);
    setFavorites((prev) => (saved ? prev.filter((x) => x !== id) : [...prev, id]));
    void toggleFavoriteAction(id)
      .then((res) => {
        if (!res.ok) throw new Error(res.error.message);
      })
      .catch(() => {
        setFavorites((prev) => (saved ? [...prev, id] : prev.filter((x) => x !== id)));
      });
  }

  function jump(to: number) {
    setIndex(Math.min(Math.max(to, 0), paper.questions.length - 1));
    setSheetOpen(false);
  }

  const timeLow = remaining <= 300;
  const editorName = codingEditorName(paper.subjectCode);
  const backHref = paper.backHref;

  return (
    <div
      className="min-h-screen pb-24 pad:pb-8"
      style={accentTheme(
        paperAccent(paper.moduleCode, paper.boardCode, paper.subjectCode),
      )}
    >
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 py-2.5 md:px-6">
          <Link
            href={backHref}
            aria-label="返回列表"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-muted"
          >
            <Icon name="chevron-left" size={18} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">
              {mode === "practice" && (
                <span className="mr-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-normal text-brand">
                  {paper.paperKind === "drill" ? "刷题" : "顺序练习"}
                </span>
              )}
              {paper.title}
            </p>
            <p className="text-[11px] text-muted">
              {index + 1} / {paper.questions.length} 题 · 已答 {answeredCount}
              {mode === "practice" ? " · 作答后即时判分" : ""}
            </p>
          </div>
          <button
            onClick={() => toggleFavorite(question.id)}
            aria-label={favorites.includes(question.id) ? "取消收藏" : "收藏本题"}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-base ${
              favorites.includes(question.id)
                ? "border-warn/40 bg-warn/5 text-warn"
                : "border-line text-muted"
            }`}
          >
            {favorites.includes(question.id) ? "★" : "☆"}
          </button>
          <span
            className={`rounded-full px-2.5 py-1 text-xs tabular-nums ${
              timeLow ? "bg-warn/10 text-warn" : "bg-page text-muted"
            }`}
          >
            {formatDuration(remaining)}
          </span>
          <button
            onClick={openSubmitDialog}
            disabled={submitting}
            className="hidden min-h-9 items-center rounded-full bg-brand px-4 text-[13px] text-white disabled:opacity-60 sm:inline-flex"
          >
            {submitting ? "交卷中…" : mode === "practice" ? "完成练习" : "交卷"}
          </button>
        </div>
      </header>

      {remaining <= 0 && (
        <div
          role="alert"
          className="border-b border-warn/40 bg-warn/5 px-4 py-2.5 text-xs leading-5 text-warn"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 md:px-2">
            <span>
              本卷已超时，已停止计时。可继续查看已答内容，确认后请点击「交卷」。
            </span>
            <button
              type="button"
              onClick={openSubmitDialog}
              disabled={submitting}
              className="min-h-9 rounded-lg border border-warn/40 bg-white px-3 text-xs font-medium text-warn disabled:opacity-60"
            >
              {submitting ? "交卷中…" : "立即交卷"}
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl px-4 pt-4 md:px-6 pad:grid pad:grid-cols-[232px_minmax(0,1fr)] pad:items-start pad:gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-6">
        <aside className="hidden pad:sticky pad:top-20 pad:block pad:self-start">
          <div className="max-h-[calc(100vh-6.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">答题卡</h2>
              <span className="text-[11px] text-muted">
                {answeredCount}/{paper.questions.length}
              </span>
            </div>
            <div className="mt-3">
              <AnswerGrid
                questions={paper.questions}
                answers={answers}
                current={index}
                onJump={jump}
              />
            </div>
            <button
              onClick={openSubmitDialog}
              disabled={submitting}
              className="mt-4 min-h-10 w-full rounded-xl bg-brand text-sm text-white disabled:opacity-60"
            >
              {submitting ? "交卷中…" : mode === "practice" ? "完成练习" : "交卷"}
            </button>
          </div>
        </aside>

        <div>
          <section className="rounded-2xl border border-line bg-white p-4 md:p-6">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded bg-brand-soft px-2 py-0.5 font-medium text-brand">
                {question.typeLabel}
              </span>
              <span className="text-muted">{question.difficultyLabel}</span>
              <span className="text-line">|</span>
              <span className="text-muted">第 {question.no} 题 · {question.score} 分</span>
              <span className="ml-auto">
                <QuestionReportButton
                  key={`${paper.id}-${question.id}`}
                  paperId={paper.id}
                  questionId={question.id}
                  questionNo={question.no}
                  source="practice"
                  attemptId={attemptId}
                  initialReports={reportsByQuestion[question.id] ?? EMPTY_REPORTS}
                  onSubmitted={(report) =>
                    setReportsByQuestion((prev) => ({
                      ...prev,
                      [question.id]: [report, ...(prev[question.id] ?? [])],
                    }))
                  }
                />
              </span>
            </div>

            <Blocks blocks={question.blocks} className="mt-3" />

            {question.objective ? (
              (() => {
                const picked = answers[question.id] ?? [];
                const answered = picked.length > 0;
                const feedback = mode === "practice" ? question.feedback : undefined;
                const ungraded = Boolean(feedback && feedback.correctAnswer.length === 0);
                const correct =
                  feedback && answered && !ungraded
                    ? sameLabels(picked, feedback.correctAnswer)
                    : null;
                const locked =
                  remaining <= 0 ||
                  (mode === "practice" && answered && question.type !== "multiple");
                return (
                  <>
                    <div className={`mt-5 ${optionGridClass(question)}`}>
                      {question.options.map((o) => {
                        const selected = picked.includes(o.label);
                        const isRightOption =
                          feedback && answered && feedback.correctAnswer.includes(o.label);
                        let stateClass =
                          "border-line bg-white hover:border-brand/40";
                        if (feedback && answered && !ungraded) {
                          if (selected && isRightOption) {
                            stateClass = "border-good/60 bg-good/5";
                          } else if (selected) {
                            stateClass = "border-rose-300 bg-rose-50";
                          } else if (isRightOption) {
                            stateClass = "border-good/40 bg-good/5";
                          } else {
                            stateClass = "border-line bg-white";
                          }
                        } else if (selected) {
                          stateClass = "border-brand bg-brand-soft";
                        }
                        let badgeClass = selected
                          ? "bg-brand text-white"
                          : "bg-page text-muted";
                        if (feedback && answered && !ungraded) {
                          if (selected && isRightOption) {
                            badgeClass = "bg-good text-white";
                          } else if (selected) {
                            badgeClass = "bg-rose-500 text-white";
                          } else if (isRightOption) {
                            badgeClass = "bg-good/15 text-good";
                          }
                        }
                        return (
                          <div
                            key={o.label}
                            role="button"
                            tabIndex={0}
                            aria-pressed={selected}
                            aria-disabled={locked}
                            onClick={() => pick(question, o.label)}
                            onKeyDown={(e) => {
                              if (e.target !== e.currentTarget) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                pick(question, o.label);
                              }
                            }}
                            className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                              locked ? "cursor-default" : "cursor-pointer"
                            } ${stateClass}`}
                          >
                            <span
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${badgeClass}`}
                            >
                              {o.label}
                            </span>
                            <span className="min-w-0 flex-1 break-words">
                              <Blocks blocks={o.blocks} />
                            </span>
                          </div>
                        );
                      })}
                      {question.type === "multiple" && !feedback && (
                        <p className="text-[11px] text-muted">
                          多选题：选全才对，漏选或多选不得分。
                        </p>
                      )}
                      {mode === "practice" && question.type === "multiple" && (
                        <p className="text-[11px] text-muted">
                          多选题：选全才对，选择后即时显示当前对错，可继续调整选项。
                        </p>
                      )}
                      {mode === "practice" && question.type !== "multiple" && !answered && (
                        <p className="text-[11px] text-muted">
                          选择后立即显示对错与解析，确认后不可更改。
                        </p>
                      )}
                    </div>

                    {feedback && answered && (
                      <div
                        className={`mt-4 rounded-xl border px-3 py-2.5 ${
                          ungraded
                            ? "border-line bg-page"
                            : correct
                              ? "border-good/40 bg-good/5"
                              : "border-rose-300 bg-rose-50"
                        }`}
                      >
                        <p
                          className={`text-xs font-medium ${
                            ungraded ? "text-muted" : correct ? "text-good" : "text-rose-600"
                          }`}
                        >
                          {ungraded
                            ? "原卷未提供答案，本题暂不计分"
                            : correct
                              ? "回答正确"
                              : `回答错误，正确答案：${feedback.correctAnswer.join("、") || "见解析"}`}
                        </p>
                        {feedback.analysisBlocks.length > 0 && (
                          <div className="mt-2 border-t border-line/70 pt-2">
                            <p className="mb-1 text-[11px] font-medium text-muted">解析</p>
                            <Blocks blocks={feedback.analysisBlocks} />
                          </div>
                        )}
                        {feedback.analysisBlocks.length === 0 && (
                          <p className="mt-1 text-[11px] text-muted">本题暂无解析。</p>
                        )}
                      </div>
                    )}
                  </>
                );
              })()
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-line bg-page p-3">
                <p className="text-xs leading-5 text-muted">
                  本题为编程创作题，可在 {editorName} 中完成并保存草稿；交卷后按评分标准自评。
                </p>
                <Link
                  href={`/lab?paper=${paper.id}&no=${question.no}&attempt=${attemptId}&from=practice${mode === "practice" ? "&mode=practice" : ""}`}
                  className="mt-3 flex h-11 items-center justify-center rounded-lg border border-brand/40 bg-brand/5 text-sm font-medium text-brand"
                >
                  在 {editorName} 中完成
                </Link>
              </div>
            )}
          </section>

          <div className="mt-4 hidden items-center justify-between gap-3 pad:flex">
            <NavButton disabled={index === 0} onClick={() => jump(index - 1)}>
              上一题
            </NavButton>
            <NavButton
              disabled={index === paper.questions.length - 1}
              onClick={() => jump(index + 1)}
              primary
            >
              下一题
            </NavButton>
          </div>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 py-2.5 backdrop-blur pad:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <button
            onClick={() => setSheetOpen(true)}
            className="min-h-11 flex-1 rounded-xl border border-line text-[13px] text-muted"
          >
            答题卡 {answeredCount}/{paper.questions.length}
          </button>
          <button
            onClick={() => jump(index - 1)}
            disabled={index === 0}
            className="min-h-11 flex-1 rounded-xl border border-line text-[13px] disabled:opacity-40"
          >
            上一题
          </button>
          <button
            onClick={() => jump(index + 1)}
            disabled={index === paper.questions.length - 1}
            className="min-h-11 flex-[1.2] rounded-xl bg-brand text-[13px] text-white disabled:opacity-40"
          >
            下一题
          </button>
        </div>
      </div>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-30 flex items-end bg-black/30 pad:hidden"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white p-4 pb-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">答题卡</h2>
              <span className="text-[11px] text-muted">
                已答 {answeredCount} / {paper.questions.length}
              </span>
            </div>
            <div className="mt-3">
              <AnswerGrid
                questions={paper.questions}
                answers={answers}
                current={index}
                onJump={jump}
              />
            </div>
            <button
              onClick={openSubmitDialog}
              disabled={submitting}
              className="mt-4 min-h-11 w-full rounded-xl bg-brand text-sm text-white disabled:opacity-60"
            >
              {submitting ? "交卷中…" : mode === "practice" ? "完成练习" : "交卷"}
            </button>
          </div>
        </div>
      )}

      {submitDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onClick={closeSubmitDialog}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-dialog-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                  blankQuestions.length > 0
                    ? "bg-warn/10 text-warn"
                    : "bg-brand/10 text-brand"
                }`}
              >
                {blankQuestions.length > 0 ? (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-5 w-5"
                    aria-hidden="true"
                  >
                    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-5 w-5"
                    aria-hidden="true"
                  >
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="submit-dialog-title"
                  className="text-base font-semibold text-ink"
                >
                  {mode === "practice" ? "完成本次练习？" : "确认交卷？"}
                </h2>
                <p className="mt-1 text-xs leading-5 text-muted">
                  交卷后将立即判分并生成成绩，之后无法再修改答案。
                </p>
              </div>
              <button
                type="button"
                onClick={closeSubmitDialog}
                disabled={submitting}
                aria-label="关闭"
                className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg leading-none text-muted transition-colors hover:bg-page disabled:opacity-40"
              >
                ×
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-line bg-page/70 px-3.5 py-3">
                <p className="text-[11px] text-muted">已作答</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                  {answeredCount}
                  <span className="ml-1 text-xs font-normal text-muted">
                    / {paper.questions.length} 题
                  </span>
                </p>
              </div>
              <div
                className={`rounded-xl border px-3.5 py-3 ${
                  blankQuestions.length > 0
                    ? "border-warn/25 bg-warn/5"
                    : "border-good/25 bg-good/5"
                }`}
              >
                <p className="text-[11px] text-muted">未作答</p>
                <p
                  className={`mt-1 text-lg font-semibold tabular-nums ${
                    blankQuestions.length > 0 ? "text-warn" : "text-good"
                  }`}
                >
                  {blankQuestions.length}
                  <span className="ml-1 text-xs font-normal text-muted">题</span>
                </p>
              </div>
            </div>

            {blankQuestions.length > 0 ? (
              <div className="mt-4 rounded-xl border border-warn/25 bg-warn/5 p-3.5">
                <p className="text-xs font-medium text-warn">
                  还有 {blankQuestions.length} 题未作答，未作答题目按错误计分
                </p>
                <p className="mt-1 text-[11px] leading-5 text-muted">
                  建议返回检查以下题号：
                </p>
                <div className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                  {blankQuestions.map((q) => (
                    <span
                      key={q.id}
                      className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-warn/25 bg-white px-1.5 text-[11px] tabular-nums text-warn"
                    >
                      {q.no}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-good/25 bg-good/5 px-3.5 py-3 text-xs text-good">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                所有题目均已作答，可以放心交卷。
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-600"
              >
                {submitError}
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeSubmitDialog}
                disabled={submitting}
                className="min-h-11 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-page disabled:opacity-50"
              >
                {blankQuestions.length > 0 ? "再检查一下" : "取消"}
              </button>
              <button
                type="button"
                onClick={() => void performSubmit()}
                disabled={submitting}
                className="min-h-11 rounded-xl bg-brand px-5 text-sm font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                {submitting
                  ? mode === "practice"
                    ? "正在完成…"
                    : "交卷中…"
                  : blankQuestions.length > 0
                    ? "仍然交卷"
                    : mode === "practice"
                      ? "完成练习"
                      : "确认交卷"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NavButton({
  children,
  onClick,
  disabled,
  primary,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`min-h-11 flex-1 rounded-xl text-sm disabled:opacity-40 ${
        primary ? "bg-brand text-white" : "border border-line bg-white text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function AnswerGrid({
  questions,
  answers,
  current,
  onJump,
}: {
  questions: QuestionView[];
  answers: Record<string, string[]>;
  current: number;
  onJump: (i: number) => void;
}) {
  // 按题型分组：保持卷面出现顺序，同题型归到一组
  const groups: {
    type: QuestionView["type"];
    label: string;
    items: { question: QuestionView; index: number }[];
  }[] = [];
  questions.forEach((question, index) => {
    let group = groups.find((g) => g.type === question.type);
    if (!group) {
      group = { type: question.type, label: question.typeLabel, items: [] };
      groups.push(group);
    }
    group.items.push({ question, index });
  });

  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const done = group.items.filter(
          ({ question }) => (answers[question.id]?.length ?? 0) > 0,
        ).length;
        return (
          <div key={group.type}>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-[11px] font-medium text-ink">{group.label}</span>
              <span className="text-[11px] tabular-nums text-muted">
                {done}/{group.items.length}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {group.items.map(({ question, index }) => {
                const answered = (answers[question.id]?.length ?? 0) > 0;
                const active = index === current;
                return (
                  <button
                    key={question.id}
                    onClick={() => onJump(index)}
                    className={`flex h-9 items-center justify-center rounded-lg border text-[13px] transition-colors ${
                      active ? "border-brand" : "border-line"
                    } ${answered ? "bg-brand/15 text-brand" : "bg-white text-muted"}`}
                  >
                    {question.no}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
