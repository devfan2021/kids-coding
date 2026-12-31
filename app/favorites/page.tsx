import Link from "next/link";
import { removeFavoriteAction } from "@/app/actions";
import { Icon } from "@/components/Icon";
import { StudyCard } from "@/components/StudyCard";
import { requirePageRole } from "@/lib/auth";
import { studyRepository } from "@/lib/data";
import { toStudyCard } from "@/lib/view/adapters";
import { accentTheme, SEMANTIC } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

export default async function FavoritesPage() {
  const user = await requirePageRole(["learner"], "/favorites");
  const cards = (await studyRepository.listFavorites(user.id)).map(toStudyCard);

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6"
      style={accentTheme(SEMANTIC.warn)}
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
            <Icon name="star" size={18} className="text-warn" />
            收藏夹
          </h1>
          <p className="text-xs text-muted">
            {cards.length ? `共 ${cards.length} 道收藏` : "还没有收藏"}
          </p>
        </div>
        <Link href="/wrong" className="inline-flex items-center gap-1 text-xs text-muted">
          <Icon name="x-circle" size={14} />
          错题本
        </Link>
      </header>

      {cards.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line bg-white px-5 py-12 text-center">
          <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-warn/10 text-warn">
            <Icon name="star" size={20} />
          </span>
          <p className="text-sm">还没有收藏</p>
          <p className="mt-1 text-xs text-muted">答题时点右上角星标，题目会收进这里。</p>
          <Link
            href="/papers?board=cie&subject=scratch&level=1"
            className="mt-4 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
          >
            去刷题
          </Link>
        </div>
      ) : (
        <section className="mt-4 space-y-3">
          {cards.map((card) => (
            <StudyCard
              key={card.id}
              card={card}
              footer={
                <form
                  action={async () => {
                    await removeFavoriteAction(card.id);
                  }}
                >
                  <button className="min-h-8 rounded-full border border-line px-3 text-xs text-muted">
                    取消收藏
                  </button>
                </form>
              }
            />
          ))}
        </section>
      )}
    </main>
  );
}
