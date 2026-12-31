import Link from "next/link";
import { Icon } from "@/components/Icon";
import { requirePageRole } from "@/lib/auth";
import { attemptRepository } from "@/lib/data";
import { toAttemptSummaryView } from "@/lib/view/adapters";

export const dynamic = "force-dynamic";

export default async function MePage() {
  const user = await requirePageRole(["learner"], "/me");
  const attempts = (await attemptRepository.listForUser(user.id)).map(
    toAttemptSummaryView,
  );
  const submitted = attempts.filter((a) => a.status === "submitted");
  const inProgress = attempts.filter((a) => a.status === "in_progress");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-medium">练习记录</h1>
          <p className="text-xs text-muted">
            共 {attempts.length} 次作答 · 已交卷 {submitted.length} 次
            {inProgress.length > 0 ? ` · 进行中 ${inProgress.length} 次` : ""}
          </p>
        </div>
        <Link href="/wrong" className="inline-flex items-center gap-1 text-xs text-muted">
          <Icon name="x-circle" size={14} />
          错题本
        </Link>
      </header>

      {attempts.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line bg-white px-5 py-12 text-center">
          <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Icon name="history" size={20} />
          </span>
          <p className="text-sm">还没有练习记录</p>
          <p className="mt-1 text-xs text-muted">
            完成一套真题后，这里会记录每次得分、用时和状态。
          </p>
          <Link
            href="/papers?board=cie&subject=scratch&level=1"
            className="mt-4 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
          >
            去刷题
          </Link>
        </div>
      ) : (
        <section className="mt-4 space-y-3">
          {attempts.map((a) => (
            <article key={a.id} className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-medium">{a.paperTitle}</h2>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {a.meta} · {a.modeLabel} · 开始于 {a.startedAtLabel}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                    a.status === "in_progress"
                      ? "bg-brand-soft text-brand"
                      : "bg-good/10 text-good"
                  }`}
                >
                  <Icon
                    name={a.status === "in_progress" ? "timer" : "check-circle"}
                    size={12}
                  />
                  {a.statusLabel}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                {a.status === "submitted" ? (
                  <>
                    <span className="font-medium text-ink">{a.scoreLabel}</span>
                    <span>用时 {a.elapsedLabel}</span>
                    {a.submittedAtLabel && <span>交卷于 {a.submittedAtLabel}</span>}
                  </>
                ) : (
                  <>
                    <span>{a.progressLabel}</span>
                    <span>已用 {a.elapsedLabel}</span>
                  </>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {a.status === "in_progress" ? (
                  <Link
                    href={a.continueHref}
                    prefetch={false}
                    className="inline-flex min-h-9 items-center rounded-full bg-brand px-4 text-xs font-medium text-white"
                  >
                    继续答题
                  </Link>
                ) : (
                  <Link
                    href={a.resultHref}
                    className="inline-flex min-h-9 items-center rounded-full border border-brand/40 bg-brand/5 px-4 text-xs font-medium text-brand"
                  >
                    查看结果与解析
                  </Link>
                )}
                <Link
                  href={`/practice/${a.paperId}${a.mode === "practice" ? "?mode=practice&start=1" : "?start=1"}`}
                  prefetch={false}
                  className="inline-flex min-h-9 items-center px-1 text-xs text-muted"
                >
                  再做一次
                </Link>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
