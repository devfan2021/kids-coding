import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { attemptRepository, paperRepository } from "@/lib/data";
import { toPaperCard } from "@/lib/view/adapters";
import { ContestPaperCard } from "@/components/ContestPaperCard";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { accentTheme } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

export default async function ContestDrillPage() {
  const metas = await paperRepository.list({
    moduleCode: "contest",
    paperKind: "drill",
  });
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
            <h1 className="truncate text-base font-medium">信息素养 · 刷题</h1>
            <p className="truncate text-xs text-muted">专项与杂项练习集 · 即时判分看解析</p>
          </div>
        </div>
      </header>

      <section className="mt-4 space-y-3">
        {cards.length === 0 && (
          <div className="rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center">
            <p className="text-sm text-ink">刷题练习集正在整理中</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              新练习集入库后会平铺展示在这里；先去真题练习或模拟题看看。
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href="/contest/papers"
                className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
              >
                真题练习
              </Link>
              <Link
                href="/contest/mock"
                className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-[13px] text-ink"
              >
                模拟题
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
