import Link from "next/link";
import { MODULES } from "@/config/modules";
import { Icon } from "@/components/Icon";
import { planRepository } from "@/lib/data";
import { toParentPlanCard } from "@/lib/view/parent-plan";
import { accentTheme } from "@/lib/view/theme";
import { ParentPlanCard } from "@/components/ParentPlanCard";
import { requirePageRole, requireParentOf } from "@/lib/auth";
import { attemptRepository, userRepository } from "@/lib/data";
import { toAttemptSummaryView } from "@/lib/view/adapters";

export const dynamic = "force-dynamic";

function emptyText(moduleCode: string): { title: string; detail: string } {
  if (moduleCode === "exam") {
    return {
      title: "等级考试规划正在整理中",
      detail: "后续可按主办方 / 科目 / 等级添加备赛规划。",
    };
  }
  if (moduleCode === "contest") {
    return {
      title: "信息素养备赛规划正在整理中",
      detail: "后续可在这里添加不同年份与组别的备赛规划。",
    };
  }
  return {
    title: "规划正在整理中",
    detail: "后续可在这里添加对应考试的备赛规划。",
  };
}

export default async function ParentHomePage() {
  const user = await requirePageRole(["parent"], "/parent");
  const [plans, children] = await Promise.all([
    planRepository.list(),
    userRepository.listChildren(user.id),
  ]);
  const childActivities = await Promise.all(
    children.map(async (child) => {
      await requireParentOf(child.id);
      const attempts = await attemptRepository.listForUser(child.id);
      return {
        child,
        attempts: attempts.slice(0, 5).map(toAttemptSummaryView),
        total: attempts.length,
      };
    }),
  );
  const cards = plans.map((plan) => toParentPlanCard(plan));

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:max-w-4xl md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="返回学生端"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-wide text-muted">家长入口</p>
          <h1 className="mt-0.5 text-base font-medium md:text-lg">家长规划</h1>
        </div>
      </header>

      <p className="mt-4 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
        按考试统筹备赛节奏、阶段重点与配套练习。规划内容为人工整理；赛程与报名时间以官方通知为准。
      </p>

      <section className="mt-5">
        <h2 className="px-1 text-sm font-medium">关联孩子的练习进度</h2>
        {childActivities.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-line bg-white px-4 py-6 text-center text-xs text-muted">
            暂无关联孩子账号，请联系管理员建立关联。
          </p>
        ) : (
          <div className="mt-2 space-y-3">
            {childActivities.map(({ child, attempts, total }) => (
              <article key={child.id} className="rounded-2xl border border-line bg-white p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-medium">{child.nickname}</h3>
                  <span className="text-[11px] text-muted">共 {total} 次练习</span>
                </div>
                {attempts.length === 0 ? (
                  <p className="mt-2 text-xs text-muted">还没有练习记录。</p>
                ) : (
                  <div className="mt-2 divide-y divide-line">
                    {attempts.map((attempt) => (
                      <div key={attempt.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{attempt.paperTitle}</p>
                          <p className="mt-0.5 text-[11px] text-muted">{attempt.startedAtLabel} · {attempt.statusLabel}</p>
                        </div>
                        <span className="shrink-0 tabular-nums text-ink">
                          {attempt.status === "submitted" ? attempt.scoreLabel : attempt.progressLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {MODULES.map((module) => {
        const modulePlans = cards.filter((card) => card.moduleCode === module.code);
        const empty = emptyText(module.code);
        return (
          <section
            key={module.code}
            className="mt-5"
            style={accentTheme(module.color)}
          >
            <div className="flex items-baseline justify-between px-1">
              <h2 className="flex items-center gap-1.5 text-sm font-medium">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-lg"
                  style={{ backgroundColor: `${module.color}14`, color: module.color }}
                >
                  <Icon name={module.icon} size={14} />
                </span>
                {module.name}
              </h2>
              <span className="text-[11px] text-muted">
                {modulePlans.length > 0 ? `${modulePlans.length} 份规划` : "暂无规划"}
              </span>
            </div>
            <div className="mt-2 space-y-3">
              {modulePlans.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center">
                  <p className="text-sm text-ink">{empty.title}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">{empty.detail}</p>
                </div>
              ) : (
                modulePlans.map((card) => (
                  <ParentPlanCard key={card.slug} card={card} />
                ))
              )}
            </div>
          </section>
        );
      })}
    </main>
  );
}
