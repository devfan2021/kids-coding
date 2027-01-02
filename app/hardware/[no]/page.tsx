import Link from "next/link";
import { notFound } from "next/navigation";
import { hardwareRepository } from "@/lib/data";
import { allWeeks } from "@/lib/domain/hardware-course";
import { accentTheme } from "@/lib/view/theme";
import { HARDWARE_MODULE } from "@/config/modules";
import { Icon } from "@/components/Icon";
import { HardwareDiagram } from "@/components/hardware/HardwareDiagram";
import { BlockDemo } from "@/components/hardware/BlockDemo";

export const dynamic = "force-dynamic";

export default async function HardwareWeekPage({
  params,
}: {
  params: Promise<{ no: string }>;
}) {
  const { no } = await params;
  const course = await hardwareRepository.course();

  if (!course) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <p className="rounded-xl border border-line bg-white p-4 text-sm text-muted">
          暂时没有读取到硬件课程数据（data/hardware/course.json）。
        </p>
      </main>
    );
  }

  const weekNo = Number(no);
  const order = allWeeks(course);
  const index = Number.isInteger(weekNo)
    ? order.findIndex((item) => item.week.no === weekNo)
    : -1;
  if (index < 0) notFound();

  const { week, stage } = order[index];
  const prev = index > 0 ? order[index - 1] : null;
  const next = index < order.length - 1 ? order[index + 1] : null;

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-12 pt-6 md:px-6 md:pt-8"
      style={accentTheme(HARDWARE_MODULE.color)}
    >
      <Link
        href="/hardware"
        className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-brand"
      >
        <Icon name="chevron-left" size={14} />
        返回课程目录
      </Link>

      <header className="mt-3">
        <p className="text-[11px] text-muted">
          {stage.name} · 第 {week.no} 周 / 共 {order.length} 周
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold md:text-2xl">{week.title}</h1>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] text-muted">
            <Icon name="timer" size={12} />
            {week.minutes} 分钟
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {week.devices.map((device) => (
            <span
              key={device}
              className="rounded-full bg-page px-2 py-0.5 text-[11px] text-muted"
            >
              {device}
            </span>
          ))}
        </div>
        <div className="mt-2 rounded-lg border border-brand/15 bg-brand-soft/40 px-2.5 py-2 text-xs leading-5">
          <span className="font-medium text-brand">本周能做出：</span>
          <span className="text-ink">{week.output}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {week.concepts.map((concept) => (
            <span
              key={concept}
              className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand"
            >
              {concept}
            </span>
          ))}
        </div>
      </header>

      {week.guide && (
        <Link
          href="/hardware/guide"
          className="group mt-3 flex items-center justify-between gap-3 rounded-xl border border-brand/20 bg-brand-soft/40 px-3 py-2.5 text-xs transition-colors hover:border-brand/50"
        >
          <span className="flex items-center gap-1.5 font-medium text-brand">
            <Icon name="lightbulb" size={14} />
            家长引导图：一张图看懂怎么陪孩子完成这个作品
          </span>
          <Icon
            name="arrow-right"
            size={14}
            className="shrink-0 text-brand transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      )}

      <article className="mt-4 rounded-xl border border-line bg-white p-4">
        <p className="rounded-lg border border-warn/15 bg-warn/5 px-2.5 py-2 text-xs leading-5">
          <span className="font-medium text-warn">先想一个问题：</span>
          <span className="text-ink">{week.problem}</span>
        </p>

        {week.goal && (
          <p className="mt-2 rounded-lg bg-brand-soft/60 px-2.5 py-2 text-xs leading-5">
            <span className="font-medium text-brand">本周目标：</span>
            <span className="text-ink">{week.goal}</span>
          </p>
        )}

        <p className="mt-2 text-xs leading-5 text-muted">
          <span className="text-ink">接线：</span>
          {week.wiring}
        </p>

        {week.demo && <HardwareDiagram kind={week.demo} />}
        {week.demo && <BlockDemo kind={week.demo} />}

        {week.lesson && week.lesson.length > 0 && (
          <div className="mt-2 rounded-lg bg-page px-3 py-2">
            <p className="text-xs leading-5">
              <span className="text-ink">一步一步怎么做：</span>
            </p>
            <ol className="mt-1 space-y-1.5">
              {week.lesson.map((step, stepIndex) => (
                <li key={step.title} className="flex gap-1.5 text-xs leading-5">
                  <span className="mt-px shrink-0 text-[11px] text-muted">{stepIndex + 1}.</span>
                  <span>
                    <span className="font-medium text-ink">{step.title}：</span>
                    <span className="text-muted">{step.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {!week.lesson && week.blocks && week.blocks.length > 0 && (
          <div className="mt-2 rounded-lg bg-page px-3 py-2">
            <p className="text-xs leading-5">
              <span className="text-ink">积木步骤：</span>
              <span className="text-muted">按顺序拖，拖完就能看到动作</span>
            </p>
            <ol className="mt-1 space-y-1">
              {week.blocks.map((block, blockIndex) => (
                <li key={block} className="flex gap-1.5 text-xs leading-5 text-ink">
                  <span className="mt-px shrink-0 text-[11px] text-muted">
                    {blockIndex + 1}.
                  </span>
                  <span>{block}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <p className="mt-2 flex gap-1.5 text-xs leading-5">
          <Icon name="check-circle" size={13} className="mt-1 shrink-0 text-emerald-600" />
          <span>
            <span className="text-ink">验收：</span>
            {week.verify}
          </span>
        </p>

        <p className="mt-1.5 flex gap-1.5 rounded-lg bg-warn/5 px-2.5 py-2 text-[11px] leading-5 text-muted">
          <Icon name="flag" size={13} className="mt-0.5 shrink-0 text-warn" />
          <span>
            <span className="text-ink">易错：</span>
            {week.pitfall}
          </span>
        </p>

        <div className="mt-2 rounded-lg bg-brand-soft/50 px-2.5 py-2 text-xs leading-5">
          <p className="flex items-center gap-1 text-[11px] font-medium text-brand">
            <Icon name="lightbulb" size={13} />
            回家还能怎么改
          </p>
          <p className="mt-1 text-ink">{week.home}</p>
        </div>

        {week.parentNotes && week.parentNotes.length > 0 && (
          <div className="mt-2 rounded-lg border border-line bg-page px-2.5 py-2">
            <p className="flex items-center gap-1 text-[11px] font-medium text-ink">
              <Icon name="shield" size={13} className="text-muted" />
              家长参考（术语对照）
            </p>
            <ul className="mt-1 space-y-0.5">
              {week.parentNotes.map((note) => (
                <li key={note} className="flex gap-1.5 text-[11px] leading-5 text-muted">
                  <span aria-hidden>·</span>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {week.ask && week.ask.length > 0 && (
          <div className="mt-2 rounded-lg border border-line bg-white px-2.5 py-2">
            <p className="flex items-center gap-1 text-[11px] font-medium text-ink">
              <Icon name="lightbulb" size={13} className="text-warn" />
              收工前问孩子 {week.ask.length} 个问题
            </p>
            <ul className="mt-1 space-y-1">
              {week.ask.map((item) => (
                <li key={item.q} className="text-[11px] leading-5 text-muted">
                  <p className="flex gap-1.5">
                    <span className="text-warn" aria-hidden>
                      ·
                    </span>
                    <span>{item.q}</span>
                  </p>
                  <details className="ml-3 mt-0.5">
                    <summary className="cursor-pointer text-[11px] text-brand">看答案（家长参考）</summary>
                    <p className="mt-1 rounded-lg bg-page px-2 py-1.5 text-[11px] leading-5 text-ink">
                      {item.a}
                    </p>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        )}
      </article>

      <nav aria-label="周次导航" className="mt-4 flex flex-wrap gap-2">
        {prev && (
          <Link
            href={`/hardware/${prev.week.no}`}
            className="group min-w-0 flex-1 rounded-xl border border-line bg-white p-3 text-xs transition-colors hover:border-brand/40 hover:bg-brand-soft/30"
          >
            <span className="flex items-center gap-1 text-[11px] text-muted">
              <Icon name="chevron-left" size={12} />
              上一周 · 第 {prev.week.no} 周
            </span>
            <span className="mt-0.5 block truncate text-ink transition-colors group-hover:text-brand">
              {prev.week.title}
            </span>
          </Link>
        )}
        {next && (
          <Link
            href={`/hardware/${next.week.no}`}
            className="group min-w-0 flex-1 rounded-xl border border-line bg-white p-3 text-right text-xs transition-colors hover:border-brand/40 hover:bg-brand-soft/30"
          >
            <span className="flex items-center justify-end gap-1 text-[11px] text-muted">
              下一周 · 第 {next.week.no} 周
              <Icon name="arrow-right" size={12} />
            </span>
            <span className="mt-0.5 block truncate text-ink transition-colors group-hover:text-brand">
              {next.week.title}
            </span>
          </Link>
        )}
      </nav>
    </main>
  );
}
