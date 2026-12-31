import Link from "next/link";
import { Icon } from "@/components/Icon";
import type { ParentPlanCardView } from "@/lib/view/parent-plan";

interface Props {
  card: ParentPlanCardView;
}

export function ParentPlanCard({ card }: Props) {
  return (
    <article className="rounded-2xl border border-line bg-white transition-colors hover:border-brand/40">
      <Link href={card.href} className="block p-4 md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">{card.targetLabel}</p>
            <h3 className="mt-1 text-[15px] font-medium leading-6 md:text-base">
              {card.title}
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-muted">{card.summary}</p>
          </div>
          <span className="shrink-0 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-medium text-white">
            {card.year}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3 text-[11px] text-muted">
          <span>共 {card.stageCount} 个阶段</span>
          {card.currentStagePeriod && (
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-brand">
              当前：{card.currentStagePeriod}
            </span>
          )}
          <span className="ml-auto inline-flex items-center gap-1 text-brand">
            查看规划 <Icon name="arrow-right" size={13} />
          </span>
        </div>
      </Link>
    </article>
  );
}
