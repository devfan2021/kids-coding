import Link from "next/link";
import { CONTEST_GROUPS, CONTEST_MODULE } from "@/config/modules";
import { Icon } from "@/components/Icon";
import { accentTheme } from "@/lib/view/theme";
import { getCurrentUser } from "@/lib/auth";
import { attemptRepository, paperRepository } from "@/lib/data";
import { toPaperCard } from "@/lib/view/adapters";
import { ContestPaperCard } from "@/components/ContestPaperCard";

export const dynamic = "force-dynamic";

type Search = { group?: string; year?: string };

function buildHref(current: Search, patch: Search): string {
  const merged = { ...current, ...patch };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v) params.set(k, v);
  }
  const q = params.toString();
  return q ? `/contest/mock?${q}` : "/contest/mock";
}

export default async function ContestMockPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  const all = await paperRepository.list({
    moduleCode: "contest",
    paperKind: "mock",
  });
  const years = Array.from(new Set(all.map((m) => m.year).filter((y) => y > 0))).sort(
    (a, b) => b - a,
  );
  const group = CONTEST_GROUPS.some((g) => g.code === sp.group) ? sp.group! : "";
  const yearNum = Number(sp.year);
  const year = years.includes(yearNum) ? yearNum : 0;
  const current: Search = {
    ...(group ? { group } : {}),
    ...(year ? { year: String(year) } : {}),
  };
  const metas = all.filter(
    (m) => (!group || m.groupCode === group) && (!year || m.year === year),
  );
  const user = await getCurrentUser();
  const progress =
    user?.role === "learner"
      ? await attemptRepository.paperProgress(user.id, metas.map((m) => m.id))
      : {};
  const cards = metas.map((m) => toPaperCard(m, progress[m.id], user?.role !== "learner"));

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 md:max-w-4xl md:px-6"
      style={accentTheme(CONTEST_MODULE.color)}
    >
      <header className="sticky top-0 z-10 -mx-4 border-b border-line bg-page/95 px-4 pb-3 pt-4 backdrop-blur md:-mx-6 md:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/contest"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
            aria-label="返回"
          >
            <Icon name="chevron-left" size={18} />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-medium">信息素养 · 模拟题</h1>
            <p className="truncate text-xs text-muted">整卷计时模拟 · 按组别与年度筛选</p>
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
        {years.length > 0 && (
          <FilterRow label="年度">
            <Chip href={buildHref(current, { year: "" })} active={!year} text="全部" />
            {years.map((y) => (
              <Chip
                key={y}
                href={buildHref(current, { year: String(y) })}
                active={year === y}
                text={`${y}年`}
              />
            ))}
          </FilterRow>
        )}
      </section>

      <section className="mt-4 space-y-3">
        {cards.length === 0 && (
          <div className="rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center">
            <p className="text-sm text-ink">模拟题正在整理中</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              新模拟卷入库后会出现在这里；也可以先做真题或刷题。
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href="/contest/papers"
                className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
              >
                真题练习
              </Link>
              <Link
                href="/contest/drill"
                className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-[13px] text-ink"
              >
                刷题
              </Link>
            </div>
          </div>
        )}

        {cards.map((card) => (
          <ContestPaperCard key={card.id} card={card} showProgress={user?.role === "learner"} />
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
