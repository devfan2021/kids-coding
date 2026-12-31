import Link from "next/link";
import { Icon } from "@/components/Icon";
import { groupName, roundName } from "@/config/modules";
import type { PaperCardView } from "@/lib/view/adapters";

interface Props {
  card: PaperCardView;
  /** 缺题标识只给管理者看，学习者 / 家长 / 游客不展示 */
  showMissing?: boolean;
  /** 个人作答进度（未开始 / 进行中 / 答题卡摘要）只给登录的学习者展示 */
  showProgress?: boolean;
}

const KIND_LABEL: Record<PaperCardView["paperKind"], string> = {
  real: "真题",
  mock: "模拟",
  drill: "刷题",
};

const BADGE_CLASS: Record<PaperCardView["paperKind"], string> = {
  real: "bg-brand",
  mock: "bg-indigo-600",
  drill: "bg-slate-700",
};

const START_LABEL: Record<PaperCardView["paperKind"], string> = {
  real: "开始答题",
  mock: "开始模拟",
  drill: "开始刷题",
};

export function ContestPaperCard({ card, showMissing = false, showProgress = false }: Props) {
  const p = card.progress;
  const isPreview = card.href.startsWith("/preview/");
  const targetHref =
    p.inProgressAttemptId && p.inProgressMode === "practice"
      ? `/practice/${card.id}?mode=practice`
      : card.href;
  const continueHref = p.inProgressAttemptId
    ? p.inProgressMode === "practice"
      ? `/practice/${card.id}?mode=practice`
      : `/practice/${card.id}`
    : null;
  const showYear = card.paperKind !== "drill";
  const showGroup = card.groupCode && card.paperKind !== "drill";
  const showRound = card.roundCode && card.paperKind === "real";
  const hiddenTags = new Set<string>([
    ...(card.paperKind === "mock" ? ["模拟卷"] : []),
    ...(showGroup ? [groupName(card.groupCode)] : []),
    ...(showYear && card.year > 0 ? [`${card.year}年`] : []),
  ]);
  const visibleTags = card.tags.filter((tag) => !hiddenTags.has(tag));

  return (
    <article className="rounded-xl border border-line bg-white transition-colors hover:border-brand/40">
      <Link href={targetHref} prefetch={false} className="flex gap-3 p-3.5 md:p-4">
        <div
          className={`flex w-16 shrink-0 flex-col items-center justify-center rounded-lg py-2 text-white ${BADGE_CLASS[card.paperKind]}`}
        >
          {showYear ? (
            <>
              <span className="text-[13px] font-medium leading-tight">{card.year}</span>
              <span className="mt-1 rounded bg-white/15 px-1.5 text-[10px] leading-4">
                {KIND_LABEL[card.paperKind]}
              </span>
            </>
          ) : (
            <>
              <span className="text-[13px] font-medium leading-tight">{KIND_LABEL[card.paperKind]}</span>
              <span className="mt-1 rounded bg-white/15 px-1.5 text-[10px] leading-4">练习</span>
            </>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-medium leading-6">{card.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-muted">共 {card.questionCount} 题</span>
            {showGroup && (
              <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                {groupName(card.groupCode)}
              </span>
            )}
            {showRound && (
              <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                {roundName(card.roundCode)}
              </span>
            )}
            {card.setCode && card.paperKind !== "drill" && (
              <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                第 {card.setCode} 套
              </span>
            )}
            {showMissing && card.completeness === "incomplete" && card.paperKind !== "drill" && (
              <span className="rounded border border-warn/40 bg-warn/5 px-1.5 py-0.5 text-warn">
                缺 {card.missingCount} 题
              </span>
            )}
            {showProgress && p.submittedCount > 0 && p.bestAccuracy !== null && (
              <span className="rounded border border-brand/30 bg-brand/5 px-1.5 py-0.5 text-brand">
                最高正确率 {p.bestAccuracy}%
              </span>
            )}
            {visibleTags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-line bg-page px-1.5 py-0.5 text-muted"
              >
                #{tag}
              </span>
            ))}
          </div>
        </div>
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3.5 py-2.5 text-[11px] md:px-4">
        <div className="flex flex-wrap items-center gap-3 text-muted">
          {showProgress && p.submittedCount === 0 && !p.inProgressAttemptId && <span>未开始</span>}
          {showProgress && p.inProgressAttemptId && (
            <span className="rounded bg-brand-soft px-1.5 py-0.5 text-brand">进行中</span>
          )}
          {showProgress && p.submittedCount > 0 && p.latestAttemptId && (
            <>
              <Link
                href={`/records/${card.id}`}
                className="inline-flex items-center gap-1 text-muted hover:text-brand"
              >
                <Icon name="history" size={13} />
                作答记录
              </Link>
              <Link
                href={`/result/${p.latestAttemptId}`}
                className="inline-flex items-center gap-1 text-muted hover:text-brand"
              >
                <Icon name="file-text" size={13} />
                查看解析
              </Link>
            </>
          )}
        </div>
        {showProgress && continueHref ? (
          <Link
            href={continueHref}
            prefetch={false}
            className="inline-flex min-h-8 items-center rounded-full bg-brand px-3 text-[11px] font-medium text-white"
          >
            继续答题
          </Link>
        ) : showProgress && p.submittedCount > 0 ? (
          <Link
            href={targetHref}
            prefetch={false}
            className="inline-flex min-h-8 items-center rounded-full border border-brand/50 bg-white px-3 text-[11px] font-medium text-brand"
          >
            重新答题
          </Link>
        ) : (
          <Link
            href={targetHref}
            prefetch={false}
            className="inline-flex min-h-8 items-center rounded-full bg-brand px-3 text-[11px] font-medium text-white"
          >
            {isPreview ? "预览题目" : START_LABEL[card.paperKind]}
          </Link>
        )}
      </div>
    </article>
  );
}
