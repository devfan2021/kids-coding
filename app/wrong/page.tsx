import Link from "next/link";
import { StudyCard } from "@/components/StudyCard";
import { CURRENT_USER } from "@/lib/auth";
import { studyRepository } from "@/lib/data";
import { toStudyCard } from "@/lib/view/adapters";

export const dynamic = "force-dynamic";

export default async function WrongPage() {
  const cards = (await studyRepository.listWrong(CURRENT_USER.id)).map(toStudyCard);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-medium">错题本</h1>
          <p className="text-xs text-muted">
            {cards.length ? `共 ${cards.length} 道错题` : "还没有错题"}
          </p>
        </div>
        <Link href="/favorites" className="text-xs text-muted">
          收藏夹
        </Link>
      </header>

      {cards.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line bg-white px-5 py-12 text-center">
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
        <section className="mt-4 space-y-3">
          {cards.map((card) => (
            <StudyCard key={card.id} card={card} />
          ))}
        </section>
      )}
    </main>
  );
}
