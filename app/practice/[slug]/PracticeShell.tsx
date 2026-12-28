"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Blocks } from "@/components/Blocks";
import { formatDuration } from "@/lib/domain/format";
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

/** 选项均为纯文字且很短时，用两列展示，减少纵向滚动 */
function hasShortOptions(question: QuestionView): boolean {
  if (question.options.length < 2) return false;
  return question.options.every((o) => {
    if (o.blocks.some((b) => b.inlines.some((i) => i.kind === "image"))) return false;
    const text = o.blocks
      .flatMap((b) => b.inlines)
      .map((i) => (i.kind === "text" ? i.text : ""))
      .join("")
      .trim();
    return text.length > 0 && text.length <= 8;
  });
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
  const [remaining, setRemaining] = useState(remainingSec);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(initialFavorites);

  const question = paper.questions[index];
  const answeredCount = useMemo(
    () => paper.questions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length,
    [answers, paper.questions],
  );

  useEffect(() => {
    const timer = setInterval(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleSubmit = useCallback(
    async (auto = false) => {
      if (submitting) return;
      const blank = paper.questions.filter((q) => (answers[q.id]?.length ?? 0) === 0).length;
      if (!auto && blank > 0 && !window.confirm(`还有 ${blank} 题未作答，确定交卷吗？`)) return;
      setSubmitting(true);
      try {
        const id = await submitAttemptAction(attemptId);
        router.push(`/result/${id}`);
      } catch {
        setSubmitting(false);
        window.alert("交卷失败，请重试");
      }
    },
    [answers, attemptId, paper.questions, router, submitting],
  );

  useEffect(() => {
    if (remaining === 0 && !submitting) void handleSubmit(true);
  }, [remaining, submitting, handleSubmit]);

  function pick(q: QuestionView, label: string) {
    const cur = answers[q.id] ?? [];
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
            <p className="truncate text-[13px] font-medium">{paper.title}</p>
            <p className="text-[11px] text-muted">
              {index + 1} / {paper.questions.length} 题 · 已答 {answeredCount}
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
            onClick={() => handleSubmit(false)}
            disabled={submitting}
            className="hidden min-h-9 items-center rounded-full bg-brand px-4 text-[13px] text-white disabled:opacity-60 sm:inline-flex"
          >
            {submitting ? "交卷中…" : "交卷"}
          </button>
        </div>
      </header>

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
              <div
                className={`mt-5 ${
                  hasShortOptions(question) ? "grid grid-cols-2 gap-2.5" : "space-y-2.5"
                }`}
              >
                {question.options.map((o) => {
                  const selected = (answers[question.id] ?? []).includes(o.label);
                  return (
                    <button
                      key={o.label}
                      onClick={() => pick(question, o.label)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                        selected
                          ? "border-brand bg-brand-soft"
                          : "border-line bg-white hover:border-brand/40"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${
                          selected ? "bg-brand text-white" : "bg-page text-muted"
                        }`}
                      >
                        {o.label}
                      </span>
                      <span className="min-w-0 flex-1">
                        <Blocks blocks={o.blocks} />
                      </span>
                    </button>
                  );
                })}
                {question.type === "multiple" && (
                  <p className="text-[11px] text-muted">多选题：选全才对，漏选或多选不得分。</p>
                )}
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-line bg-page p-3">
                <p className="text-xs leading-5 text-muted">
                  本题为编程创作题，可在 Scratch 编辑器中完成并保存草稿；交卷后按评分标准自评。
                </p>
                <Link
                  href={`/lab?paper=${paper.id}&no=${question.no}&attempt=${attemptId}&from=practice`}
                  className="mt-3 flex h-11 items-center justify-center rounded-lg border border-brand/40 bg-brand/5 text-sm font-medium text-brand"
                >
                  在 Scratch 编辑器中完成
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
              onClick={() => handleSubmit(false)}
              disabled={submitting}
              className="mt-4 min-h-10 w-full rounded-xl bg-brand text-sm text-white disabled:opacity-60"
            >
              {submitting ? "交卷中…" : "交卷"}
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
              onClick={() => handleSubmit(false)}
              disabled={submitting}
              className="mt-4 min-h-11 w-full rounded-xl bg-brand text-sm text-white disabled:opacity-60"
            >
              {submitting ? "交卷中…" : "交卷"}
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
