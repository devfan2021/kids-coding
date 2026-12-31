import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { requirePageRole } from "@/lib/auth";
import {
  attemptRepository,
  paperRepository,
  pythonSubmissionRepository,
  scratchSubmissionRepository,
} from "@/lib/data";
import { TYPE_LABEL, formatDateTime, formatDuration } from "@/lib/domain/format";
import type { QuestionType } from "@/lib/domain/types";
import { toResultQuestions, type ResultAnswerView } from "@/lib/view/adapters";
import { accentTheme, paperAccent } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

type AnswerMarkStatus = "correct" | "wrong" | "unanswered" | "pending";

const MARK_LABEL: Record<AnswerMarkStatus, string> = {
  correct: "正确",
  wrong: "错误",
  unanswered: "未作答",
  pending: "待判定",
};

const MARK_STYLE: Record<AnswerMarkStatus, string> = {
  correct: "border-good/40 bg-good/10 text-good",
  wrong: "border-rose-300 bg-rose-50 text-rose-500",
  unanswered: "border-line bg-white text-muted",
  pending: "border-warn/40 bg-warn/5 text-warn",
};

const DOT_STYLE: Record<AnswerMarkStatus, string> = {
  correct: "border-good/40 bg-good/70",
  wrong: "border-rose-300 bg-rose-400",
  unanswered: "border-line bg-white",
  pending: "border-warn/40 bg-warn/60",
};

const GROUP_ORDER: QuestionType[] = ["single", "multiple", "judge", "coding"];

/** 答题卡只区分对错，不展开题目与解析明细；submittedCoding 用于区分编程题「已提交待评分」与「未作答」 */
function markOf(q: ResultAnswerView, submittedCoding: Set<string>): AnswerMarkStatus {
  if (q.objective) {
    if (q.status === "correct") return "correct";
    if (q.userAnswer.length === 0) return "unanswered";
    if (q.status === "unknown") return "pending";
    return "wrong";
  }
  if (q.status === "pending") {
    return submittedCoding.has(q.id) ? "pending" : "unanswered";
  }
  return q.manualScore !== null && q.manualScore >= q.score ? "correct" : "wrong";
}

export default async function RecordsPage({
  params,
  searchParams,
}: {
  params: Promise<{ paperId: string }>;
  searchParams: Promise<{ attempt?: string }>;
}) {
  const { paperId } = await params;
  const sp = await searchParams;
  const user = await requirePageRole(["learner"], `/records/${paperId}`);
  const paper = await paperRepository.get(paperId);
  if (!paper) notFound();

  const backHref =
    paper.moduleCode === "contest"
      ? paper.paperKind === "drill"
        ? "/contest/drill"
        : paper.paperKind === "mock"
          ? "/contest/mock"
          : "/contest/papers"
      : `/papers?board=${paper.boardCode}&subject=${paper.subjectCode}&level=${paper.level}`;

  const summaries = (await attemptRepository.listForUser(user.id)).filter(
    (a) => a.paperId === paperId && a.status === "submitted",
  );
  const progress = await attemptRepository.paperProgress(user.id, [paperId]);
  const bestAccuracy = progress[paperId]?.bestAccuracy ?? null;

  if (summaries.length === 0) {
    return (
      <main
        className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:max-w-4xl md:px-6"
        style={accentTheme(paperAccent(paper.moduleCode, paper.boardCode, paper.subjectCode))}
      >
        <header className="flex items-center gap-3">
          <Link
            href={backHref}
            aria-label="返回列表"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
          >
            <Icon name="chevron-left" size={18} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-medium">作答记录</h1>
            <p className="truncate text-xs text-muted">{paper.title}</p>
          </div>
        </header>
        <div className="mt-6 rounded-xl border border-dashed border-line bg-white px-5 py-12 text-center">
          <p className="text-sm">还没有已交卷的作答记录</p>
          <p className="mt-1 text-xs text-muted">
            完成这套试卷并交卷后，这里会保存每次作答的答题卡。
          </p>
          <Link
            href={`/practice/${paper.id}${paper.paperKind === "drill" ? "?mode=practice&start=1" : "?start=1"}`}
            prefetch={false}
            className="mt-4 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
          >
            去答题
          </Link>
        </div>
      </main>
    );
  }

  const selected =
    summaries.find((s) => s.id === sp.attempt) ?? summaries[0];
  const attempt = await attemptRepository.get(user.id, selected.id);
  if (!attempt || attempt.status !== "submitted") notFound();

  const [answerRows, scratchSubs, pythonSubs] = await Promise.all([
    attemptRepository.answersOf(user.id, selected.id),
    scratchSubmissionRepository.listForAttempt(user.id, selected.id),
    pythonSubmissionRepository.listForAttempt(user.id, selected.id),
  ]);
  const answerMap: Record<
    string,
    { answer: string[]; isCorrect: boolean; manualScore?: number | null }
  > = {};
  for (const r of answerRows) {
    answerMap[r.questionId] = {
      answer: r.answer,
      isCorrect: r.isCorrect,
      manualScore: r.manualScore,
    };
  }
  const submittedCoding = new Set<string>([
    ...scratchSubs.map((s) => s.questionId),
    ...pythonSubs.map((s) => s.questionId),
  ]);
  const questions = toResultQuestions(paper, answerMap, {}, {}, attempt.snapshot);
  const objective = questions.filter((q) => q.objective);
  const accuracy = objective.length
    ? Math.round((attempt.correctCount / objective.length) * 100)
    : 0;
  const groups = GROUP_ORDER.map((type) => {
    const list = questions.filter((q) => q.type === type);
    if (list.length === 0) return null;
    return {
      type,
      typeLabel: TYPE_LABEL[type],
      marks: list.map((q) => ({ no: q.no, status: markOf(q, submittedCoding) })),
    };
  }).filter((g): g is NonNullable<typeof g> => g !== null);

  const retryHref = `/practice/${paper.id}?start=1${
    selected.mode === "practice" ? "&mode=practice" : ""
  }`;

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:max-w-4xl md:px-6"
      style={accentTheme(paperAccent(paper.moduleCode, paper.boardCode, paper.subjectCode))}
    >
      <header className="flex items-center gap-3">
        <Link
          href={backHref}
          aria-label="返回列表"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-medium">作答记录</h1>
          <p className="truncate text-xs text-muted">{paper.title}</p>
        </div>
        <Link
          href={retryHref}
          prefetch={false}
          className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-brand/50 bg-white px-4 text-xs font-medium text-brand"
        >
          重新答题
        </Link>
      </header>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section className="rounded-2xl border border-line bg-white p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-xs text-muted">
              {formatDateTime(selected.submittedAt ?? selected.startedAt)} 交卷
            </p>
            {bestAccuracy !== null && (
              <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] text-brand">
                最高正确率 {bestAccuracy}%
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-3 divide-x divide-line rounded-xl bg-page/60 py-3 text-center">
            <div>
              <p className="text-lg font-semibold tabular-nums text-brand">{accuracy}%</p>
              <p className="mt-0.5 text-[11px] text-muted">正确率</p>
            </div>
            <div>
              <p className="text-lg font-semibold tabular-nums">
                {formatDuration(selected.elapsedSec)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">答题用时</p>
            </div>
            <div>
              <p className="text-lg font-semibold tabular-nums">
                {selected.answeredCount}/{selected.questionCount}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">答题数量</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] text-muted">
            {(["correct", "wrong", "unanswered", "pending"] as const).map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5">
                <span className={`inline-block h-2.5 w-2.5 rounded-full border ${DOT_STYLE[s]}`} />
                {MARK_LABEL[s]}
              </span>
            ))}
          </div>

          <div className="mt-4 space-y-4">
            {groups.map((g) => (
              <div key={g.type}>
                <h2 className="text-xs font-medium">{g.typeLabel}</h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {g.marks.map((m) => (
                    <Link
                      key={m.no}
                      href={`/result/${selected.id}#q-${m.no}`}
                      title={`第 ${m.no} 题 · ${MARK_LABEL[m.status]}`}
                      aria-label={`第 ${m.no} 题 ${MARK_LABEL[m.status]}`}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full border text-xs tabular-nums transition-opacity hover:opacity-75 ${MARK_STYLE[m.status]}`}
                    >
                      {m.no}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-4 text-[11px] leading-5 text-muted">
            点击题号可查看该题的作答与解析；答题卡只展示每题对错，不展开题目明细。
          </p>
        </section>

        <aside className="rounded-2xl border border-line bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">历史作答</h2>
            <span className="text-[11px] text-muted">共 {summaries.length} 次</span>
          </div>
          <ul className="mt-3 space-y-2">
            {summaries.map((s) => {
              const active = s.id === selected.id;
              return (
                <li key={s.id}>
                  <Link
                    href={`/records/${paper.id}?attempt=${s.id}`}
                    className={`block rounded-xl border px-3 py-2.5 transition-colors ${
                      active
                        ? "border-brand bg-brand-soft/50"
                        : "border-line bg-white hover:border-brand/40"
                    }`}
                  >
                    <p className="text-xs font-medium">
                      {formatDateTime(s.submittedAt ?? s.startedAt)} 交卷
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      用时 {formatDuration(s.elapsedSec)} · 得分 {s.score}/{s.totalScore} 分
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </main>
  );
}
