import Link from "next/link";
import { Icon } from "@/components/Icon";
import { StudyCard } from "@/components/StudyCard";
import { requirePageRole } from "@/lib/auth";
import { studyRepository } from "@/lib/data";
import { toStudyCard } from "@/lib/view/adapters";
import { accentTheme, SEMANTIC } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

export default async function WrongPage() {
  const user = await requirePageRole(["learner"], "/wrong");
  const cards = (await studyRepository.listWrong(user.id)).map(toStudyCard);
  // 按试卷聚合错题，供一键进入顺序练习重练（practice 模式不计入错题本，避免重复累加）
  const retryGroups = new Map<
    string,
    { paperId: string; paperTitle: string; count: number; firstNo: number }
  >();
  for (const card of cards) {
    const group = retryGroups.get(card.paperId);
    if (group) {
      group.count += 1;
      group.firstNo = Math.min(group.firstNo, card.no);
    } else {
      retryGroups.set(card.paperId, {
        paperId: card.paperId,
        paperTitle: card.paperTitle,
        count: 1,
        firstNo: card.no,
      });
    }
  }

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6"
      style={accentTheme(SEMANTIC.bad)}
    >
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-1.5 text-base font-medium">
            <Icon name="x-circle" size={18} className="text-rose-500" />
            错题本
          </h1>
          <p className="text-xs text-muted">
            {cards.length ? `共 ${cards.length} 道错题` : "还没有错题"}
          </p>
        </div>
        <Link href="/favorites" className="inline-flex items-center gap-1 text-xs text-muted">
          <Icon name="star" size={14} />
          收藏夹
        </Link>
      </header>

      {cards.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line bg-white px-5 py-12 text-center">
          <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
            <Icon name="x-circle" size={20} />
          </span>
          <p className="text-sm">还没有错题</p>
          <p className="mt-1 text-xs text-muted">做完一套真题，答错的题会自动收进来。</p>
          <Link
            href="/papers?board=cie&subject=scratch&level=1"
            className="mt-4 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
          >
            去刷题
          </Link>
        </div>
      ) : (
        <>
          <section className="mt-4 rounded-xl border border-brand/25 bg-brand-soft/40 p-3.5">
            <h2 className="flex items-center gap-1.5 text-sm font-medium">
              <Icon name="rotate-ccw" size={15} className="text-rose-500" />
              错题重练
            </h2>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              以顺序练习重做错题：作答后即时看解析，重练不会重复累加错题次数。
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {[...retryGroups.values()].map((g) => (
                <Link
                  key={g.paperId}
                  href={`/practice/${g.paperId}?mode=practice&start=1&q=${g.firstNo}`}
                  prefetch={false}
                  className="inline-flex min-h-9 items-center rounded-full bg-brand px-3 text-xs font-medium text-white"
                >
                  重练《{g.paperTitle}》{g.count} 题
                </Link>
              ))}
            </div>
          </section>
          <section className="mt-4 space-y-3">
            {cards.map((card) => (
              <StudyCard
                key={card.id}
                card={card}
                footer={
                  <Link
                    href={`/practice/${card.paperId}?mode=practice&start=1&q=${card.no}`}
                    prefetch={false}
                    className="min-h-8 rounded-full border border-brand/40 bg-brand/5 px-3 py-1.5 text-xs font-medium text-brand"
                  >
                    重练本题
                  </Link>
                }
              />
            ))}
          </section>
        </>
      )}
    </main>
  );
}
