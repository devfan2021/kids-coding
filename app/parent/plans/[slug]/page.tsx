import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth";
import { Icon } from "@/components/Icon";
import { findModule } from "@/config/modules";
import { planRepository } from "@/lib/data";
import { toParentPlanDetail } from "@/lib/view/parent-plan";
import { accentTheme } from "@/lib/view/theme";
import { PlanStageTimeline } from "@/components/PlanStageTimeline";

export const dynamic = "force-dynamic";

export default async function ParentPlanDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await requirePageRole(["parent"], "/parent");
  const { slug } = await params;
  const plan = await planRepository.get(slug);
  if (!plan) notFound();
  const detail = toParentPlanDetail(plan);
  const module = findModule(detail.moduleCode);

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6"
      style={accentTheme(module.color)}
    >
      <header className="flex items-center gap-3">
        <Link
          href="/parent"
          aria-label="返回家长规划"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">{detail.targetLabel}</p>
          <h1 className="mt-0.5 text-base font-medium leading-6 md:text-lg">
            {detail.title}
          </h1>
        </div>
      </header>

      <section className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5">
        <p className="text-sm leading-6 text-ink">{detail.summary}</p>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
          <span className="rounded-full border border-line bg-page px-2 py-0.5">
            共 {detail.stageCount} 个阶段
          </span>
          <span className="rounded-full border border-line bg-page px-2 py-0.5">
            {detail.sourceLabel}
          </span>
          <span className="rounded-full border border-line bg-page px-2 py-0.5">
            {detail.updatedAtLabel}
          </span>
          {detail.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-line bg-page px-2 py-0.5"
            >
              #{tag}
            </span>
          ))}
        </div>
      </section>

      {detail.currentStage && (
        <section className="mt-3 rounded-2xl border border-brand/25 bg-brand-soft/50 p-4 md:p-5">
          <p className="flex items-center gap-1 text-[11px] text-brand">
            <Icon name="timer" size={12} />
            当前阶段
          </p>
          <p className="mt-1 text-sm font-medium">{detail.currentStage.period}</p>
          <p className="mt-1.5 text-xs leading-5 text-ink/80">
            {detail.currentStage.focus}
          </p>
        </section>
      )}

      <section className="mt-5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-medium">阶段安排</h2>
          <span className="text-[11px] text-muted">按时间顺序</span>
        </div>
        <PlanStageTimeline stages={detail.stages} />
      </section>

      {detail.sections.length > 0 && (
        <section className="mt-5">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-sm font-medium">执行节奏与原则</h2>
            <span className="text-[11px] text-muted">可照此执行</span>
          </div>
          <div className="mt-3 space-y-3">
            {detail.sections.map((section) => (
              <div
                key={section.id}
                className="rounded-2xl border border-line bg-white p-4 md:p-5"
              >
                <h3 className="text-sm font-medium">{section.title}</h3>
                <ul className="mt-2.5 space-y-2">
                  {section.items.map((item, index) => (
                    <li
                      key={index}
                      className="flex gap-2 text-xs leading-5 text-ink/85"
                    >
                      <span
                        className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-brand"
                        aria-hidden
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-5 rounded-2xl border border-line bg-white p-4 md:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium">相关入口</h2>
          <span className="text-[11px] text-muted">练习与关联规划</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {detail.practiceLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-xs text-ink transition-colors hover:border-brand/40 hover:text-brand"
            >
              {link.label} <Icon name="arrow-right" size={13} />
            </Link>
          ))}
        </div>
      </section>

      <p className="mt-5 px-1 text-[11px] leading-5 text-muted">
        本规划为个人备考安排，阶段时间仅用于进度提示；赛程、报名与比赛时间以官方通知为准。
      </p>
    </main>
  );
}
