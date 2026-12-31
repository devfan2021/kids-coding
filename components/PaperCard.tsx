import Link from "next/link";
import { Icon } from "@/components/Icon";
import { groupName, roundName } from "@/config/modules";
import type { PaperCardView } from "@/lib/view/adapters";

interface Props {
  card: PaperCardView;
  /** 缺题标识只给管理者看，学习者 / 家长 / 游客不展示 */
  showMissing?: boolean;
  /** 个人作答进度（未开始 / 进行中 / 作答记录 / 查看解析）只给登录的学习者展示 */
  showProgress?: boolean;
  /** 左侧徽标底色：考级模块按科目色；不传时按卷子类型取默认色 */
  badgeColor?: string;
  /** 标题下方的模块标签，如考级的「电子学会」 */
  metaTag?: string;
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

/**
 * 考级与信息素养共用的试卷卡片：徽标、标签、状态行与主操作按钮布局保持一致，
 * 模块差异仅通过 badgeColor / metaTag / 卡片数据体现。
 */
export function PaperCard({
  card,
  showMissing = false,
  showProgress = false,
  badgeColor,
  metaTag,
}: Props) {
  const p = card.progress;
  const isPreview = card.href.startsWith("/preview/");
  const continueHref = p.inProgressAttemptId
    ? p.inProgressMode === "practice"
      ? `/practice/${card.id}?mode=practice`
      : `/practice/${card.id}`
    : null;
  const targetHref = continueHref ?? card.href;
  const hasSubmitted = showProgress && p.submittedCount > 0 && Boolean(p.latestAttemptId);

  // 主操作按钮：两个模块、游客与学习者都用同一套规则
  let actionLabel: string;
  let actionHref: string;
  let outline = false;
  if (showProgress) {
    if (continueHref) {
      actionLabel = "继续答题";
      actionHref = continueHref;
    } else if (p.submittedCount > 0) {
      actionLabel = "重新答题";
      actionHref = card.href;
      outline = true;
    } else {
      actionLabel = START_LABEL[card.paperKind];
      actionHref = card.href;
    }
  } else {
    actionLabel = isPreview ? "预览题目" : START_LABEL[card.paperKind];
    actionHref = card.href;
  }

  const showYear = card.year > 0 && card.paperKind !== "drill";
  const showMonth = card.moduleCode === "exam" && card.month > 0;
  const showGroup = Boolean(card.groupCode) && card.paperKind !== "drill";
  const showRound = Boolean(card.roundCode) && card.paperKind === "real";
  const showSet = Boolean(card.setCode) && card.paperKind !== "drill";
  const hiddenTags = new Set<string>([
    ...(card.paperKind === "mock" ? ["模拟卷"] : []),
    ...(showGroup ? [groupName(card.groupCode)] : []),
    ...(showYear ? [`${card.year}年`] : []),
  ]);
  const visibleTags = card.tags.filter((tag) => !hiddenTags.has(tag));

  return (
    <article className="rounded-xl border border-line bg-white transition-colors hover:border-brand/40">
      <div className="flex items-center gap-3 p-3.5 md:p-4">
        <Link href={targetHref} prefetch={false} className="flex min-w-0 flex-1 gap-3">
          <div
            className={`flex w-16 shrink-0 flex-col items-center justify-center rounded-lg py-2 text-white ${
              badgeColor ? "" : BADGE_CLASS[card.paperKind]
            }`}
            style={badgeColor ? { backgroundColor: badgeColor } : undefined}
          >
            {showYear ? (
              <>
                <span className="text-[13px] font-medium leading-tight">{card.year}</span>
                {showMonth && (
                  <span className="mt-0.5 text-[10px] leading-4 opacity-80">
                    {String(card.month).padStart(2, "0")}月
                  </span>
                )}
                <span className="mt-1 rounded bg-white/15 px-1.5 text-[10px] leading-4">
                  {KIND_LABEL[card.paperKind]}
                </span>
              </>
            ) : (
              <>
                <span className="text-[13px] font-medium leading-tight">
                  {KIND_LABEL[card.paperKind]}
                </span>
                <span className="mt-1 rounded bg-white/15 px-1.5 text-[10px] leading-4">练习</span>
              </>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-medium leading-6">{card.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-muted">共 {card.questionCount} 题</span>
              {metaTag && (
                <span className="rounded border border-line px-1.5 py-0.5 text-muted">
                  {metaTag}
                </span>
              )}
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
              {showSet && (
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
        <Link
          href={actionHref}
          prefetch={false}
          className={
            outline
              ? "inline-flex min-h-8 shrink-0 items-center rounded-full border border-brand/50 bg-white px-3 text-[11px] font-medium text-brand"
              : "inline-flex min-h-8 shrink-0 items-center rounded-full bg-brand px-3 text-[11px] font-medium text-white"
          }
        >
          {actionLabel}
        </Link>
      </div>

      {showProgress && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3.5 py-2 text-[11px] text-muted md:px-4">
          {p.submittedCount === 0 && !p.inProgressAttemptId && <span>未开始</span>}
          {p.inProgressAttemptId && (
            <span className="rounded bg-brand-soft px-1.5 py-0.5 text-brand">
              进行中{p.inProgressMode === "practice" ? " · 顺序练习" : ""}
            </span>
          )}
          {hasSubmitted && (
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
      )}
    </article>
  );
}
