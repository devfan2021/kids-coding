import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import {
  CONTEST_GROUPS,
  CONTEST_ROUNDS,
  CONTEST_YEARS,
  groupName,
  roundName,
} from "@/config/modules";
import { CURRENT_USER } from "@/lib/auth";
import { attemptRepository, paperRepository } from "@/lib/data";
import { toPaperCard } from "@/lib/view/adapters";

export const dynamic = "force-dynamic";

type Search = { group?: string; year?: string; round?: string };

type PendingPaper = {
  slug: string;
  groupCode: string;
  roundCode: string;
  year: number;
  title: string;
  expectedQuestionCount: number;
  missingQuestionCount: number;
  reason: string;
};

async function loadPending(): Promise<PendingPaper[]> {
  try {
    const raw = await readFile(join(process.cwd(), "data", "contest", "pending.json"), "utf-8");
    const data = JSON.parse(raw) as { items?: PendingPaper[] };
    return data.items ?? [];
  } catch {
    return [];
  }
}

function buildHref(current: Search, patch: Search): string {
  const merged = { ...current, ...patch };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v) params.set(k, v);
  }
  const q = params.toString();
  return q ? `/contest/papers?${q}` : "/contest/papers";
}

export default async function ContestPapersPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  const group = CONTEST_GROUPS.some((g) => g.code === sp.group) ? sp.group! : "";
  const round = CONTEST_ROUNDS.some((r) => r.code === sp.round) ? sp.round! : "";
  const yearNum = Number(sp.year);
  const year = CONTEST_YEARS.includes(yearNum as (typeof CONTEST_YEARS)[number]) ? yearNum : 0;
  const current: Search = {
    ...(group ? { group } : {}),
    ...(round ? { round } : {}),
    ...(year ? { year: String(year) } : {}),
  };

  const metas = await paperRepository.list({
    moduleCode: "contest",
    ...(group ? { groupCode: group } : {}),
    ...(round ? { roundCode: round } : {}),
    ...(year ? { year } : {}),
  });
  const progress = await attemptRepository.paperProgress(
    CURRENT_USER.id,
    metas.map((m) => m.id),
  );
  const cards = metas.map((m) => toPaperCard(m, progress[m.id]));
  const pending = (await loadPending()).filter(
    (item) =>
      (!group || item.groupCode === group) &&
      (!round || item.roundCode === round) &&
      (!year || item.year === year),
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 md:max-w-4xl md:px-6">
      <header className="sticky top-0 z-10 -mx-4 border-b border-line bg-page/95 px-4 pb-3 pt-4 backdrop-blur md:-mx-6 md:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/contest"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
            aria-label="返回"
          >
            ←
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-medium">信息素养 · 真题练习</h1>
            <p className="truncate text-xs text-muted">按组别、年度、赛程筛选</p>
          </div>
        </div>
      </header>

      <section className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5">
        <FilterRow label="组别">
          <Chip href={buildHref(current, { group: "" })} active={!group} text="全部" />
          {CONTEST_GROUPS.map((g) => (
            <Chip
              key={g.code}
              href={buildHref(current, { group: g.code })}
              active={group === g.code}
              text={g.name}
            />
          ))}
        </FilterRow>
        <FilterRow label="年度">
          <Chip href={buildHref(current, { year: "" })} active={!year} text="全部" />
          {CONTEST_YEARS.map((y) => (
            <Chip
              key={y}
              href={buildHref(current, { year: String(y) })}
              active={year === y}
              text={`${y}年`}
            />
          ))}
        </FilterRow>
        <FilterRow label="赛程">
          <Chip href={buildHref(current, { round: "" })} active={!round} text="全部" />
          {CONTEST_ROUNDS.map((r) => (
            <Chip
              key={r.code}
              href={buildHref(current, { round: r.code })}
              active={round === r.code}
              text={r.name}
            />
          ))}
        </FilterRow>
      </section>

      <section className="mt-4 space-y-3">
        {cards.length === 0 && pending.length === 0 && (
          <div className="rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center">
            <p className="text-sm text-ink">信息素养真题正在整理中</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              题库接入前，可以先查看官方文件与 2026 规则解读视频。
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href="/contest/materials"
                className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
              >
                查看官方文件
              </Link>
              <Link
                href="/contest/videos"
                className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-[13px] text-ink"
              >
                看规则解读视频
              </Link>
            </div>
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
                <div className="flex w-16 shrink-0 flex-col items-center justify-center rounded-lg bg-brand/90 py-2 text-white">
                  <span className="text-[13px] font-medium leading-tight">{c.year}</span>
                  <span className="mt-1 rounded bg-white/15 px-1.5 text-[10px] leading-4">真题</span>
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-medium leading-6">{c.title}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-muted">共 {c.questionCount} 题</span>
                    {c.groupCode && (
                      <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                        {groupName(c.groupCode)}
                      </span>
                    )}
                    {c.roundCode && (
                      <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                        {roundName(c.roundCode)}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3.5 py-2.5 text-[11px] md:px-4">
                <div className="flex flex-wrap items-center gap-2 text-muted">
                  {p.submittedCount === 0 && !p.inProgressAttemptId && <span>未开始</span>}
                  {p.inProgressAttemptId && (
                    <span className="rounded bg-brand-soft px-1.5 py-0.5 text-brand">进行中</span>
                  )}
                  {p.submittedCount > 0 && (
                    <>
                      <span>最高分 {p.bestScore} 分</span>
                      <span>最近得分 {p.latestScore} 分</span>
                    </>
                  )}
                </div>
                {continueHref ? (
                  <Link
                    href={continueHref}
                    prefetch={false}
                    className="inline-flex min-h-8 items-center rounded-full bg-brand px-3 text-[11px] font-medium text-white"
                  >
                    继续答题
                  </Link>
                ) : p.submittedCount > 0 && p.latestAttemptId ? (
                  <Link href={`/result/${p.latestAttemptId}`} className="text-[11px] text-brand">
                    查看最近结果
                  </Link>
                ) : null}
              </div>
            </article>
          );
        })}

        {pending.map((item) => (
          <article
            key={item.slug}
            className="rounded-xl border border-dashed border-warn/50 bg-white p-3.5 md:p-4"
          >
            <div className="flex gap-3">
              <div className="flex w-16 shrink-0 flex-col items-center justify-center rounded-lg bg-slate-200 py-2 text-muted">
                <span className="text-[13px] font-medium leading-tight">{item.year}</span>
                <span className="mt-1 rounded bg-white/70 px-1.5 text-[10px] leading-4">待补全</span>
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] font-medium leading-6 text-ink">{item.title}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded border border-warn/40 bg-warn/5 px-1.5 py-0.5 text-warn">
                    缺失 {item.missingQuestionCount}/{item.expectedQuestionCount} 题
                  </span>
                  <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                    {groupName(item.groupCode)}
                  </span>
                  <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                    {roundName(item.roundCode)}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-muted">{item.reason}</p>
              </div>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
      <span className="mt-2 w-14 shrink-0 text-xs text-muted">{label}</span>
      <div className="flex flex-1 flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ href, active, text }: { href: string; active: boolean; text: string }) {
  return (
    <Link
      href={href}
      className={[
        "inline-flex min-h-9 items-center rounded-full px-3.5 text-[13px] transition-colors",
        active
          ? "bg-brand text-white"
          : "border border-line bg-white text-ink hover:bg-brand-soft",
      ].join(" ")}
    >
      {text}
    </Link>
  );
}
