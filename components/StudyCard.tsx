import Link from "next/link";
import { Blocks } from "@/components/Blocks";
import type { StudyCardView } from "@/lib/view/adapters";

/** 错题本 / 收藏共用的只读题目卡片 */
export function StudyCard({
  card,
  footer,
}: {
  card: StudyCardView;
  footer?: React.ReactNode;
}) {
  return (
    <article className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
        <span>{card.meta}</span>
        <span className="text-line">|</span>
        <span className="min-w-0 truncate">{card.paperTitle}</span>
        {card.wrongCount > 1 && (
          <span className="rounded bg-warn/10 px-1.5 py-0.5 text-warn">
            错 {card.wrongCount} 次
          </span>
        )}
      </div>

      <Blocks blocks={card.blocks} className="mt-2" />

      <div className="mt-3 space-y-2">
        {card.options.map((o) => {
          const correct = card.correctAnswer.includes(o.label);
          return (
            <div
              key={o.label}
              className={`flex items-start gap-3 rounded-lg border p-2.5 ${
                correct ? "border-good/40 bg-good/5" : "border-line"
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
                  correct ? "bg-good text-white" : "bg-page text-muted"
                }`}
              >
                {o.label}
              </span>
              <span className="min-w-0 flex-1">
                <Blocks blocks={o.blocks} />
              </span>
            </div>
          );
        })}
      </div>

      {card.analysisBlocks.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted">查看解析</summary>
          <Blocks blocks={card.analysisBlocks} className="mt-2" />
        </details>
      )}

      <div className="mt-3 flex items-center justify-between gap-3">
        <Link href={`/practice/${card.paperId}`} prefetch={false} className="text-xs text-brand">
          回到试卷
        </Link>
        {footer}
      </div>
    </article>
  );
}
