import Link from "next/link";
import { notFound } from "next/navigation";
import { Blocks } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { getCurrentUser } from "@/lib/auth";
import { paperRepository } from "@/lib/data";
import { toPracticePaper } from "@/lib/view/adapters";
import { accentTheme, paperAccent } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

export default async function PaperPreviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const paper = await paperRepository.get(slug);
  if (!paper) notFound();
  const view = toPracticePaper(paper, "exam");
  const user = await getCurrentUser();
  const practicePath = `/practice/${paper.id}${
    paper.paperKind === "drill" ? "?mode=practice&start=1" : "?start=1"
  }`;
  const loginHref = `/login?next=${encodeURIComponent(practicePath)}`;
  const viewerLabel =
    user?.role === "learner"
      ? "只读预览"
      : user?.role === "parent"
        ? "家长只读预览"
        : user?.role === "admin"
          ? "管理员只读预览"
          : "游客只读预览";

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6"
      style={accentTheme(paperAccent(paper.moduleCode, paper.boardCode, paper.subjectCode))}
    >
      <header className="flex items-center gap-3">
        <Link
          href={view.backHref}
          aria-label="返回试卷列表"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">{viewerLabel} · {view.levelLabel}</p>
          <h1 className="truncate text-base font-medium">{view.title}</h1>
          <p className="text-xs text-muted">{view.questionCount} 题 · {view.durationMin} 分钟</p>
        </div>
        {!user && (
          <Link href={loginHref} className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-brand px-3 text-xs font-medium text-white">
            登录后答题
          </Link>
        )}
        {user?.role === "learner" && (
          <Link href={practicePath} prefetch={false} className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-brand px-3 text-xs font-medium text-white">
            去答题
          </Link>
        )}
      </header>

      <p className="mt-4 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
        此页面仅展示题干与选项，不显示答案和解析，也不会保存作答进度。
      </p>

      <section className="mt-4 space-y-3">
        {view.questions.map((question) => (
          <article key={question.id} className="rounded-2xl border border-line bg-white p-4 md:p-5">
            <div className="mb-3 flex items-center justify-between gap-3 text-xs text-muted">
              <span className="font-medium text-ink">第 {question.no} 题 · {question.typeLabel}</span>
              <span>{question.score} 分</span>
            </div>
            <Blocks blocks={question.blocks} />
            {question.options.length > 0 && (
              <div className="mt-4 space-y-2">
                {question.options.map((option) => (
                  <div key={option.label} className="flex gap-2 rounded-xl border border-line bg-page/50 p-3">
                    <span className="shrink-0 text-sm font-medium text-brand">{option.label}.</span>
                    <Blocks blocks={option.blocks} className="min-w-0 flex-1" />
                  </div>
                ))}
              </div>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}
