import Link from "next/link";
import { redirect } from "next/navigation";
import { findBoard, findSubject } from "@/config/exams";
import { Icon } from "@/components/Icon";
import { PaperCard } from "@/components/PaperCard";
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

        {cards.map((c) => (
          <PaperCard
            key={c.id}
            card={c}
            showMissing={isAdmin}
            showProgress={isLearner}
            badgeColor={subject.color}
            metaTag={board.short}
          />
        ))}
      </section>

      {isAdmin && cards.some((c) => c.completeness === "incomplete") && (
        <p className="mt-4 text-xs leading-5 text-muted">
          标注「缺 N 题」的卷子缺题原因见导入报告，仍可正常练习，补齐后重新导入会自动转为齐全。
        </p>
      )}
    </main>
  );
}
