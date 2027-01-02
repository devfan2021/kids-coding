import Link from "next/link";
import { hardwareRepository } from "@/lib/data";
import { estimateTodoBudget, weekCount } from "@/lib/domain/hardware-course";
import { accentTheme } from "@/lib/view/theme";
import { HARDWARE_MODULE } from "@/config/modules";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";

export default async function HardwarePage() {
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

  const total = weekCount(course);
  const budget = estimateTodoBudget(course);

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 md:max-w-4xl md:px-6 md:pt-10"
      style={accentTheme(HARDWARE_MODULE.color)}
    >
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-brand"
      >
        <Icon name="chevron-left" size={14} />
        返回首页
      </Link>

      <header className="mt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Icon name="bot" size={18} />
          </span>
          <h1 className="text-xl font-semibold md:text-2xl">{course.title}</h1>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted">{course.summary}</p>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded-full border border-line bg-white px-2.5 py-1 text-ink">
            主控 {course.board}
          </span>
          {course.environment.map((e) => (
            <span key={e} className="rounded-full border border-line bg-white px-2.5 py-1 text-muted">
              {e}
            </span>
          ))}
          <span className="rounded-full border border-line bg-white px-2.5 py-1 text-muted">
            共 {total} 周
          </span>
        </div>
      </header>

      <Link
        href="/hardware/guide"
        className="group mt-4 flex items-center gap-3 rounded-xl border border-brand/20 bg-brand-soft/40 p-3.5 transition-colors hover:border-brand/50"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-brand">
          <Icon name="lightbulb" size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink transition-colors group-hover:text-brand">
            作品引导图：一张图看懂怎么陪孩子做出测距提醒器
          </span>
          <span className="mt-0.5 block text-[11px] leading-5 text-muted">
            以第 4 周为例：发现问题 → 设计 → 拖积木 → 接线 → 测试 → 分享，每一步家长怎么问都写好了
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-brand">
          看引导图
          <Icon name="arrow-right" size={13} />
        </span>
      </Link>

      <section aria-label="器材清单" className="mt-6 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-white p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-medium">
            <Icon name="check-circle" size={14} className="text-emerald-600" />
            家里已有
          </h2>
          <ul className="mt-2 space-y-2">
            {course.kit.owned.map((item) => (
              <li key={item.name} className="text-xs leading-5">
                <p className="font-medium text-ink">{item.name}</p>
                <p className="text-muted">{item.note}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-line bg-white p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-medium">
            <Icon name="zap" size={14} className="text-warn" />
            需要补买
            <span className="ml-auto text-[11px] font-normal text-muted">
              合计约 {budget} 元
            </span>
          </h2>
          <ul className="mt-2 space-y-2">
            {course.kit.todo.map((item) => (
              <li key={item.name} className="text-xs leading-5">
                <p className="font-medium text-ink">
                  {item.name}
                  <span className="ml-1 font-normal text-warn">{item.price}</span>
                </p>
                <p className="text-muted">{item.reason}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 rounded-lg bg-page px-2.5 py-2 text-[11px] leading-5 text-muted">
            主控、传感器、面包板与线材用现有的，不要再买第二块主控板。
          </p>
        </div>
      </section>

      <section aria-label="开工前的约定" className="mt-3 rounded-xl border border-line bg-white p-4">
        <h2 className="flex items-center gap-1.5 text-sm font-medium">
          <Icon name="shield" size={14} className="text-muted" />
          开工前的约定
          <span className="ml-auto text-[11px] font-normal text-muted">
            {course.rules.length} 条
          </span>
        </h2>
        <ul className="mt-2 space-y-1.5">
          {course.rules.map((rule) => (
            <li key={rule} className="flex gap-2 text-xs leading-5 text-muted">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warn" aria-hidden />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </section>

      {course.stages.map((stage) => (
        <section key={stage.id} className="mt-6" aria-label={stage.name}>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="text-base font-semibold md:text-lg">{stage.name}</h2>
            <p className="text-[11px] text-muted">
              第 {stage.weeks[0]?.no}–{stage.weeks[stage.weeks.length - 1]?.no} 周 · {stage.goal}
            </p>
          </div>
          <div className="mt-2 rounded-xl border border-brand/15 bg-brand-soft/40 px-3 py-2 text-[11px] leading-5">
            <span className="font-medium text-brand">阶段成果：</span>
            <span className="text-ink">{stage.outcome}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {stage.concepts.map((concept) => (
              <span
                key={concept}
                className="rounded-full border border-line bg-white px-1.5 py-0.5 text-[10px] text-muted"
              >
                {concept}
              </span>
            ))}
          </div>

          <div className="mt-3 space-y-2">
            {stage.weeks.map((week) => (
              <Link
                key={week.no}
                href={`/hardware/${week.no}`}
                className="group flex items-start gap-3 rounded-xl border border-line bg-white p-3.5 transition-colors hover:border-brand/40 hover:bg-brand-soft/30"
              >
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-medium text-brand">
                  {week.no}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h3 className="text-sm font-medium transition-colors group-hover:text-brand">
                      {week.title}
                    </h3>
                    <span className="text-[11px] text-muted">{week.minutes} 分钟</span>
                    {week.demo && (
                      <span className="rounded-full bg-warn/10 px-1.5 py-0.5 text-[10px] text-warn">
                        图解 + 动画
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-ink/80">
                    <span className="text-muted">本周能做出：</span>
                    {week.output}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-muted">
                    <span className="text-ink/70">验收：</span>
                    {week.verify}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {week.concepts.map((concept) => (
                      <span
                        key={concept}
                        className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] text-brand"
                      >
                        {concept}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1 text-[10px] leading-4 text-muted">
                    器件：{week.devices.join(" · ")}
                  </p>
                </div>
                <Icon
                  name="arrow-right"
                  size={14}
                  className="mt-1 shrink-0 text-muted transition-colors group-hover:text-brand"
                />
              </Link>
            ))}
          </div>
        </section>
      ))}

      <section
        aria-label="家长参考"
        className="mt-6 rounded-2xl border border-line bg-white p-4 md:p-5"
      >
        <h2 className="flex items-center gap-1.5 text-sm font-medium">
          <Icon name="users" size={14} className="text-brand" />
          家长参考
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-muted">
          不需要家长会编程：只负责安全把关和追问「为什么」，把动手和思考留给孩子。
        </p>

        <h3 className="mt-3 text-xs font-medium text-ink">家长怎么陪</h3>
        <ul className="mt-1.5 space-y-1">
          {course.parentTips.map((tip) => (
            <li key={tip} className="flex gap-2 text-xs leading-5 text-muted">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand" aria-hidden />
              <span>{tip}</span>
            </li>
          ))}
        </ul>

        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-xs font-medium text-ink">家长常问</h3>
          <div className="mt-2 space-y-1.5">
            {course.parentFaq.map((item) => (
              <details
                key={item.q}
                className="rounded-lg border border-line bg-page/50 px-3 py-2"
              >
                <summary className="cursor-pointer text-xs font-medium leading-5 text-ink">
                  {item.q}
                </summary>
                <p className="mt-1.5 text-[11px] leading-5 text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <p className="mt-6 rounded-xl border border-line bg-white p-4 text-[11px] leading-5 text-muted">
        每周只做一件事：拖完、跑通、让孩子自己说出这周验证了什么结论。讲不清就回看对应那一周，不要往前赶。
      </p>
    </main>
  );
}
