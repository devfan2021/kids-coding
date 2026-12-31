import Link from "next/link";
import { redirect } from "next/navigation";
import { findBoard, findSubject } from "@/config/exams";
import { Icon } from "@/components/Icon";
import { getCurrentUser } from "@/lib/auth";
import { attemptRepository, paperRepository } from "@/lib/data";
import { toPaperCard } from "@/lib/view/adapters";
import { accentTheme } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

type Search = { module?: string; board?: string; subject?: string; level?: string };

export default async function PapersPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  if (sp.module === "contest") {
    const params = new URLSearchParams();
    for (const key of ["group", "year", "round"] as const) {
      const value = (sp as Record<string, string | undefined>)[key];
      if (value) params.set(key, value);
    }
    const q = params.toString();
    redirect(q ? `/contest/papers?${q}` : "/contest/papers");
  }
  const board = findBoard(sp.board);
  const subject = findSubject(board, sp.subject);
  const level = Number(sp.level) || subject.levels[0];

  const metas = await paperRepository.list({
    moduleCode: "exam",
    boardCode: board.code,
    subjectCode: subject.code,
    level,
  });
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";
  const isLearner = user?.role === "learner";
  const progress = isLearner
    ? await attemptRepository.paperProgress(user.id, metas.map((m) => m.id))
    : {};
  const cards = metas.map((m) => toPaperCard(m, progress[m.id], user?.role !== "learner"));

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 md:max-w-4xl md:px-6"
      style={accentTheme(subject.color)}
    >
      <header className="sticky top-0 z-10 -mx-4 border-b border-line bg-page/95 px-4 pb-3 pt-4 backdrop-blur md:-mx-6 md:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/exam"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
            aria-label="返回"
          >
            <Icon name="chevron-left" size={18} />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-medium">真题练习</h1>
            <p className="truncate text-xs text-muted">
              考级 · {board.short} · {subject.name} · {level}级
            </p>
          </div>
        </div>
      </header>

      <section className="mt-4 space-y-3">
        {cards.length === 0 && (
          <div className="rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center">
            <span
              className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${subject.color}14`, color: subject.color }}
            >
              <Icon name="file-text" size={20} />
            </span>
            <p className="text-sm text-ink">该分类还没有真题</p>
            <p className="mt-1 text-xs text-muted">
              先按 `docs/plan.md` 的格式整理 Word，跑一次导入即可出现在这里。
            </p>
          </div>
        )}

        {cards.map((c) => {
          const p = c.progress;
          const continueHref = p.inProgressAttemptId
            ? p.inProgressMode === "practice"
              ? `/practice/${c.id}?mode=practice`
              : `/practice/${c.id}`
            : null;
          return (
            <article
              key={c.id}
              className="rounded-xl border border-line bg-white transition-colors hover:border-brand/40"
            >
              <Link
                href={p.inProgressAttemptId && p.inProgressMode === "practice" ? `/practice/${c.id}?mode=practice` : c.href}
                prefetch={false}
                className="flex gap-3 p-3.5 md:p-4"
              >
                <div
                  className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg py-2 text-white"
                  style={{ backgroundColor: subject.color }}
                >
                  <span className="text-[13px] font-medium leading-tight">{c.year}</span>
                  <span className="text-[11px] leading-tight opacity-75">
                    {String(c.month).padStart(2, "0")}月
                  </span>
                  <span className="mt-1 rounded bg-white/15 px-1.5 text-[10px] leading-4">真题</span>
                </div>

                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-medium leading-6">{c.title}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-muted">共 {c.questionCount} 题</span>
                    <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                      {board.short}
                    </span>
                    {isAdmin && c.completeness === "incomplete" && (
                      <span className="rounded border border-warn/40 bg-warn/5 px-1.5 py-0.5 text-warn">
                        缺 {c.missingCount} 题
                      </span>
                    )}
                    {isLearner && p.submittedCount > 0 && p.bestAccuracy !== null && (
                      <span className="rounded border border-brand/30 bg-brand/5 px-1.5 py-0.5 text-brand">
                        最高正确率 {p.bestAccuracy}%
                      </span>
                    )}
                  </div>
                </div>
              </Link>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3.5 py-2.5 text-[11px] md:px-4">
                <div className="flex flex-wrap items-center gap-3 text-muted">
                  {isLearner && p.submittedCount === 0 && !p.inProgressAttemptId && <span>未开始</span>}
                  {isLearner && p.inProgressAttemptId && (
                    <span className="rounded bg-brand-soft px-1.5 py-0.5 text-brand">
                      进行中{p.inProgressMode === "practice" ? " · 顺序练习" : ""}
                    </span>
                  )}
                  {isLearner && p.submittedCount > 0 && p.latestAttemptId && (
                    <>
                      <Link
                        href={`/records/${c.id}`}
                        className="inline-flex items-center gap-1 text-muted hover:text-brand"
                      >
                        <Icon name="history" size={13} />
                        作答记录
                      </Link>
                      <Link
                        href={`/result/${p.latestAttemptId}`}
                        className="inline-flex items-center gap-1 text-muted hover:text-brand"
                      >
                        <Icon name="file-text" size={13} />
                        查看解析
                      </Link>
                    </>
                  )}
                </div>
                {isLearner && continueHref ? (
                  <Link
                    href={continueHref}
                    prefetch={false}
                    className="inline-flex min-h-8 items-center rounded-full bg-brand px-3 text-[11px] font-medium text-white"
                  >
                    继续答题
                  </Link>
                ) : isLearner && p.submittedCount > 0 ? (
                  <Link
                    href={c.href}
                    prefetch={false}
                    className="inline-flex min-h-8 items-center rounded-full border border-brand/50 bg-white px-3 text-[11px] font-medium text-brand"
                  >
                    重新答题
                  </Link>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>

      {isAdmin && cards.some((c) => c.completeness === "incomplete") && (
        <p className="mt-4 text-xs leading-5 text-muted">
          标注「缺 N 题」的卷子缺题原因见导入报告，仍可正常练习，补齐后重新导入会自动转为齐全。
        </p>
      )}
    </main>
  );
}
