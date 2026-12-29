"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Blocks } from "@/components/Blocks";
import { BASE_PATH } from "@/lib/base-path";
import { formatDuration } from "@/lib/domain/format";
import { codingEditorName } from "@/lib/domain/python";
import type { PracticePaperView, QuestionView } from "@/lib/view/adapters";
import { toggleFavoriteAction } from "@/app/actions";
import { saveAnswerAction, submitAttemptAction } from "./actions";

interface Props {
  paper: PracticePaperView;
  attemptId: string;
  initialAnswers: Record<string, string[]>;
  initialFavorites: string[];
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
  const [favorites, setFavorites] = useState<string[]>(initialFavorites);

  const question = paper.questions[index];
  const answeredCount = useMemo(
    () => paper.questions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length,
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

  const handleSubmit = useCallback(
    async () => {
      if (submitting || submittingRef.current) return;
      const blank = paper.questions.filter((q) => (answers[q.id]?.length ?? 0) === 0).length;
      if (blank > 0 && !window.confirm(`还有 ${blank} 题未作答，确定交卷吗？`)) return;
      submittingRef.current = true;
      setSubmitting(true);
      const elapsedSec = Math.min(
        Math.max(durationSec - remainingRef.current, 0),
        durationSec,
      );
      try {
        const id = await submitAttemptAction(attemptId, elapsedSec);
        router.push(`/result/${id}`);
      } catch {
        submittingRef.current = false;
        setSubmitting(false);
        window.alert("交卷失败，请重试");
      }
    },
    [answers, attemptId, durationSec, paper.questions, router, submitting],
  );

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
    void toggleFavoriteAction(id).catch(() => {
      setFavorites((prev) => (saved ? [...prev, id] : prev.filter((x) => x !== id)));
    });
  }

  function jump(to: number) {
    setIndex(Math.min(Math.max(to, 0), paper.questions.length - 1));
    setSheetOpen(false);
  }

  const timeLow = remaining <= 300;
  const editorName = codingEditorName(paper.subjectCode);
  const backHref = `/papers?board=${paper.boardCode}&subject=${paper.subjectCode}&level=${paper.level}`;

  return (
    <div className="min-h-screen pb-24 lg:pb-8">
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 py-2.5 md:px-6">
          <Link
            href={backHref}
            aria-label="返回列表"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-muted"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">
              {mode === "practice" && (
                <span className="mr-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-normal text-brand">
                  顺序练习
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
            onClick={() => void handleSubmit()}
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
              onClick={() => void handleSubmit()}
              disabled={submitting}
              className="min-h-9 rounded-lg border border-warn/40 bg-white px-3 text-xs font-medium text-warn disabled:opacity-60"
            >
              {submitting ? "交卷中…" : "立即交卷"}
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl px-4 pt-4 md:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start lg:gap-6">
        <div>
          <section className="rounded-2xl border border-line bg-white p-4 md:p-6">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded bg-brand-soft px-2 py-0.5 font-medium text-brand">
                {question.typeLabel}
              </span>
              <span className="text-muted">{question.difficultyLabel}</span>
              <span className="text-line">|</span>
              <span className="text-muted">第 {question.no} 题 · {question.score} 分</span>
            </div>

            <Blocks blocks={question.blocks} className="mt-3" />

            {question.objective ? (
              (() => {
                const picked = answers[question.id] ?? [];
                const answered = picked.length > 0;
                const feedback = mode === "practice" ? question.feedback : undefined;
                const correct =
                  feedback && answered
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
                        if (feedback && answered) {
                          if (selected && isRightOption) {
                            stateClass = "border-good/60 bg-good/5";
                          } else if (selected) {
                            stateClass = "border-red-300 bg-red-50";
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
                        if (feedback && answered) {
                          if (selected && isRightOption) {
                            badgeClass = "bg-good text-white";
                          } else if (selected) {
                            badgeClass = "bg-red-500 text-white";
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
                          correct
                            ? "border-good/40 bg-good/5"
                            : "border-red-300 bg-red-50"
                        }`}
                      >
                        <p
                          className={`text-xs font-medium ${
                            correct ? "text-good" : "text-red-600"
                          }`}
                        >
                          {correct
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

          <div className="mt-4 hidden items-center justify-between gap-3 lg:flex">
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

        <aside className="hidden lg:sticky lg:top-20 lg:block">
          <div className="rounded-2xl border border-line bg-white p-4">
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
              onClick={() => void handleSubmit()}
              disabled={submitting}
              className="mt-4 min-h-10 w-full rounded-xl bg-brand text-sm text-white disabled:opacity-60"
            >
              {submitting ? "交卷中…" : mode === "practice" ? "完成练习" : "交卷"}
            </button>
          </div>
        </aside>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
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
          className="fixed inset-0 z-30 flex items-end bg-black/30 lg:hidden"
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
              onClick={() => void handleSubmit()}
              disabled={submitting}
              className="mt-4 min-h-11 w-full rounded-xl bg-brand text-sm text-white disabled:opacity-60"
            >
              {submitting ? "交卷中…" : mode === "practice" ? "完成练习" : "交卷"}
            </button>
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
                    } ${answered ? "bg-brand-soft text-brand" : "bg-white text-muted"}`}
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
