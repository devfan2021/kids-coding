import Link from "next/link";
import { hardwareRepository } from "@/lib/data";
import { findWeek } from "@/lib/domain/hardware-course";
import { accentTheme } from "@/lib/view/theme";
import { HARDWARE_MODULE } from "@/config/modules";
import { Icon } from "@/components/Icon";
import type { IconName } from "@/components/Icon";
import { HardwareDiagram } from "@/components/hardware/HardwareDiagram";

export const dynamic = "force-dynamic";

const STEP_ICONS: IconName[] = [
  "lightbulb",
  "puzzle",
  "play-circle",
  "zap",
  "check-circle",
  "users",
];

const STEP_STYLES = [
  "bg-amber-100 text-amber-700",
  "bg-violet-100 text-violet-700",
  "bg-emerald-100 text-emerald-700",
  "bg-sky-100 text-sky-700",
  "bg-rose-100 text-rose-600",
  "bg-brand-soft text-brand",
];

function HeroScene() {
  return (
    <svg
      viewBox="0 0 640 210"
      className="mt-4 h-auto w-full"
      role="img"
      aria-label="ESP32 连接超声波模块：喊一声、听回声，20 厘米内遇到障碍物，蜂鸣器就会响"
    >
      <rect x="4" y="4" width="632" height="202" rx="24" fill="#fffdf7" />
      {Array.from({ length: 8 }).map((_, row) =>
        Array.from({ length: 18 }).map((__, col) => (
          <circle
            key={`${row}-${col}`}
            cx={26 + col * 35}
            cy={26 + row * 24}
            r="1.2"
            fill="#f59e0b"
            opacity="0.16"
          />
        )),
      )}

      <text x="34" y="34" fontSize="11" fontWeight="700" fill="#b45309">
        STEP 4 · 测距提醒器
      </text>

      <rect x="34" y="62" width="132" height="92" rx="16" fill="#eef0ff" stroke="#4b3fe3" strokeWidth="2" />
      <text x="100" y="100" textAnchor="middle" fontSize="15" fontWeight="700" fill="#4b3fe3">
        ESP32
      </text>
      <text x="100" y="120" textAnchor="middle" fontSize="11" fill="#6b7280">
        负责想和判断
      </text>
      <circle cx="152" cy="86" r="4" fill="#4b3fe3" />
      <circle cx="152" cy="118" r="4" fill="#4b3fe3" />

      <path d="M166 86 H234" stroke="#d97706" strokeWidth="3" fill="none" />
      <path d="M166 118 H234" stroke="#059669" strokeWidth="3" fill="none" />

      <rect x="234" y="52" width="120" height="112" rx="20" fill="#eef2ff" stroke="#4b3fe3" strokeWidth="2" />
      <circle cx="272" cy="92" r="19" fill="#fff" stroke="#374151" strokeWidth="2" />
      <circle cx="316" cy="92" r="19" fill="#fff" stroke="#374151" strokeWidth="2" />
      <circle cx="272" cy="92" r="7" fill="#374151" />
      <circle cx="316" cy="92" r="7" fill="#374151" />
      <rect x="262" y="126" width="64" height="17" rx="8.5" fill="#4b3fe3" opacity="0.14" />
      <text x="294" y="186" textAnchor="middle" fontSize="11" fill="#6b7280">
        超声波：喊一声、听回声
      </text>

      <g fill="none" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" className="motion-safe:animate-pulse">
        <path d="M368 78 Q388 68 408 78" />
        <path d="M370 98 Q398 84 426 98" />
        <path d="M372 120 Q408 102 444 120" />
      </g>

      <line x1="362" y1="158" x2="492" y2="158" stroke="#d97706" strokeWidth="1.5" strokeDasharray="5 5" />
      <line x1="362" y1="151" x2="362" y2="165" stroke="#d97706" strokeWidth="1.5" />
      <line x1="492" y1="151" x2="492" y2="165" stroke="#d97706" strokeWidth="1.5" />
      <rect x="386" y="142" width="84" height="22" rx="11" fill="#fffbeb" stroke="#fcd34d" />
      <text x="428" y="157" textAnchor="middle" fontSize="10" fontWeight="700" fill="#b45309">
        &lt; 20 厘米
      </text>

      <rect x="492" y="58" width="112" height="94" rx="16" fill="#fef3c7" stroke="#f59e0b" strokeWidth="2" />
      <text x="548" y="99" textAnchor="middle" fontSize="13" fontWeight="700" fill="#92400e">
        障碍物
      </text>
      <text x="548" y="118" textAnchor="middle" fontSize="10" fill="#a16207">
        墙 / 手 / 车尾
      </text>

      <g>
        <rect x="432" y="22" width="104" height="28" rx="14" fill="#fef2f2" stroke="#fecaca" />
        <circle cx="451" cy="36" r="7" fill="#ef4444" />
        <path d="M448 36 h6 M451 33 v6" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        <text x="478" y="40" fontSize="11" fontWeight="700" fill="#b91c1c">
          近了就响
        </text>
      </g>
    </svg>
  );
}

function ProblemScene() {
  return (
    <div className="flex h-full flex-col justify-center rounded-xl border border-line bg-page/70 p-3">
      <svg viewBox="0 0 480 130" className="h-auto w-full" role="img" aria-label="倒车时车尾后面有障碍物，看不见就容易撞上">
        <rect x="4" y="4" width="472" height="122" rx="16" fill="#ffffff" />
        <rect x="4" y="98" width="472" height="28" rx="8" fill="#f1f5f9" />
        <rect x="46" y="44" width="170" height="56" rx="14" fill="#fde68a" stroke="#f59e0b" strokeWidth="2" />
        <path d="M74 46 Q88 26 120 26 H144 Q176 26 190 46" fill="#fef3c7" stroke="#f59e0b" strokeWidth="2" />
        <circle cx="88" cy="102" r="14" fill="#334155" />
        <circle cx="88" cy="102" r="6" fill="#cbd5e1" />
        <circle cx="176" cy="102" r="14" fill="#334155" />
        <circle cx="176" cy="102" r="6" fill="#cbd5e1" />
        <rect x="54" y="66" width="20" height="10" rx="5" fill="#ef4444" />
        <rect x="186" y="66" width="20" height="10" rx="5" fill="#ef4444" />
        <text x="131" y="78" textAnchor="middle" fontSize="11" fontWeight="700" fill="#92400e">
          倒车中
        </text>

        <path d="M220 72 H330" stroke="#ef4444" strokeWidth="2" strokeDasharray="6 6" />
        <circle cx="360" cy="54" r="18" fill="#fee2e2" stroke="#fca5a5" />
        <text x="360" y="61" textAnchor="middle" fontSize="20" fontWeight="700" fill="#dc2626">
          ?
        </text>

        <rect x="394" y="34" width="62" height="68" rx="10" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
        <text x="425" y="73" textAnchor="middle" fontSize="11" fill="#475569">
          墙 / 车
        </text>
      </svg>
      <p className="mt-2 text-center text-[10px] leading-4 text-muted">
        真实生活问题：车尾看不见，怎么提前知道快撞上？
      </p>
    </div>
  );
}

function RuleVisual() {
  return (
    <div className="flex h-full flex-col justify-center rounded-xl border border-line bg-page/70 p-3">
      <p className="text-[10px] font-medium text-muted">把想法写成一句能验证的规则</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-medium text-ink">
          距离
        </span>
        <span className="text-sm font-semibold text-muted">&lt;</span>
        <span className="rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
          20 厘米
        </span>
        <Icon name="arrow-right" size={14} className="text-brand" />
        <span className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600">
          蜂鸣器「叫」
        </span>
      </div>
      <p className="mt-2 text-center text-[10px] leading-4 text-muted">
        先有规则，再接线和拖积木
      </p>
    </div>
  );
}

function BlocksVisual() {
  return (
    <div className="flex h-full flex-col justify-center rounded-xl border border-line bg-page/70 p-3">
      <div className="text-[10px] font-medium text-muted">积木长这样（先看数字，再加判断）</div>
      <div className="mt-2 space-y-1">
        <div className="inline-block rounded-md bg-amber-300 px-2 py-1 text-[10px] font-semibold text-amber-950">
          当 Arduino 启动
        </div>
        <div className="rounded-md bg-amber-400/80 px-2 py-1 text-[10px] font-semibold text-amber-950">
          重复执行
        </div>
        <div className="ml-2 space-y-1 border-l-2 border-amber-300 pl-2">
          <div className="rounded-md border border-line bg-white px-2 py-1 text-[10px] text-muted">
            串口打印：超声波距离
          </div>
          <div className="rounded-md border border-amber-300 bg-amber-100 px-2 py-1 text-[10px] font-medium text-amber-900">
            如果 距离 &lt; 20 → 蜂鸣器 响
          </div>
        </div>
      </div>
    </div>
  );
}

function RulerVisual() {
  return (
    <div className="flex h-full flex-col justify-center rounded-xl border border-line bg-page/70 p-3">
      <div className="flex items-center justify-between text-[10px] text-muted">
        <span>近（会叫）</span>
        <span className="font-medium text-brand">20 厘米</span>
        <span>远（安静）</span>
      </div>
      <div className="relative mt-2 h-5 overflow-hidden rounded-full border border-line bg-white">
        <div className="absolute inset-y-0 left-0 w-2/3 bg-linear-to-r from-amber-200 to-amber-100" />
        <div className="absolute inset-y-0 left-2/3 w-0.5 bg-brand" />
        <div className="absolute inset-y-0 left-0 w-full flex items-center justify-between px-1 text-[9px] text-muted">
          <span>0</span>
          <span>10</span>
          <span className="font-medium text-brand">20</span>
          <span>30</span>
        </div>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-muted">
        拿尺子量 10 / 30 厘米，对照屏幕数字；差 1–2 厘米是正常的
      </p>
    </div>
  );
}

function ShareVisual() {
  return (
    <div className="flex h-full flex-col justify-center rounded-xl border border-line bg-page/70 p-3">
      <p className="text-[10px] font-medium text-muted">让孩子当小老师，家长只问三个问题</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className="rounded-full border border-brand/20 bg-white px-2 py-1 text-[10px] text-ink">
          它看见了什么？
        </span>
        <span className="rounded-full border border-brand/20 bg-white px-2 py-1 text-[10px] text-ink">
          它怎么决定？
        </span>
        <span className="rounded-full border border-brand/20 bg-white px-2 py-1 text-[10px] text-ink">
          它做了什么？
        </span>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-muted">
        能用自己的话讲明白，才算真的学会
      </p>
    </div>
  );
}

function StepVisual({ index }: { index: number }) {
  if (index === 0) return <ProblemScene />;
  if (index === 1) return <RuleVisual />;
  if (index === 2) return <BlocksVisual />;
  if (index === 4) return <RulerVisual />;
  if (index === 5) return <ShareVisual />;
  return null;
}

export default async function HardwareGuidePage() {
  const course = await hardwareRepository.course();
  const week = course ? findWeek(course, 4)?.week : null;

  if (!week || !week.guide) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-10">
        <p className="rounded-xl border border-line bg-white p-4 text-sm text-muted">
          暂时没有读取到作品引导图（请检查 data/hardware/course.json 第 4 周 guide）。
        </p>
        <Link
          href="/hardware"
          className="mt-3 inline-flex items-center gap-1 text-xs text-muted hover:text-brand"
        >
          <Icon name="chevron-left" size={14} />
          返回课程目录
        </Link>
      </main>
    );
  }

  const guide = week.guide;

  return (
    <main
      className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 md:px-6 md:pt-8"
      style={accentTheme(HARDWARE_MODULE.color)}
    >
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/hardware"
          className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-brand"
        >
          <Icon name="chevron-left" size={14} />
          返回课程目录
        </Link>
        <span className="rounded-full border border-brand/20 bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand">
          作品引导图 · 第 {week.no} 周
        </span>
      </div>

      <section className="relative mt-4 overflow-hidden rounded-3xl border border-brand/20 bg-linear-to-br from-amber-50 via-white to-amber-50 p-4 md:p-6">
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full bg-brand px-2.5 py-1 font-medium text-white">
              家长和孩子一起做
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-muted">
              <Icon name="timer" size={12} />
              {week.minutes} 分钟
            </span>
            <span className="rounded-full border border-line bg-white px-2.5 py-1 text-muted">
              拖积木 · 不写代码
            </span>
          </div>

          <h1 className="mt-3 text-xl font-semibold leading-8 md:text-2xl md:leading-9">
            {guide.title}
          </h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">{guide.subtitle}</p>
          <HeroScene />

          <div className="mt-3 rounded-2xl border border-line bg-white/90 p-3.5 text-xs leading-5 text-ink md:p-4">
            {guide.intro}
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
        </div>
      </section>

      <section
        aria-label="六步总览"
        className="mt-4 rounded-2xl border border-line bg-white p-4"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">6 步走完一个小发明</h2>
          <span className="text-[11px] text-muted">孩子动手 · 家长引导</span>
        </div>
        <ol className="mt-3 grid grid-cols-3 gap-2 md:grid-cols-6">
          {guide.steps.map((step, index) => (
            <li
              key={step.title}
              className="flex flex-col items-center rounded-xl bg-page/70 px-1.5 py-2.5 text-center"
            >
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                  STEP_STYLES[index % STEP_STYLES.length]
                }`}
              >
                <Icon name={STEP_ICONS[index % STEP_ICONS.length]} size={15} />
              </span>
              <span className="mt-1.5 text-[11px] font-medium text-ink">{step.title}</span>
              <span className="mt-0.5 text-[10px] text-muted">0{index + 1}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="六步详解" className="mt-4 space-y-3">
        {guide.steps.map((step, index) => {
          const isWiring = index === 3;
          return (
            <article
              key={step.title}
              className="relative overflow-hidden rounded-2xl border border-line bg-white p-4 md:p-5"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -right-1 top-0 text-[64px] font-bold leading-none text-brand/5"
              >
                0{index + 1}
              </span>

              <div className="relative">
                <div className="flex items-start gap-3">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                      STEP_STYLES[index % STEP_STYLES.length]
                    }`}
                  >
                    <Icon name={STEP_ICONS[index % STEP_ICONS.length]} size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-semibold tracking-wider text-brand">
                        STEP 0{index + 1}
                      </span>
                      <h2 className="text-base font-semibold text-ink">{step.title}</h2>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] leading-5 text-muted">
                      <Icon name="check-circle" size={12} className="shrink-0 text-emerald-600" />
                      <span>
                        这一步的产出：
                        <span className="text-ink">{step.output}</span>
                      </span>
                    </p>
                  </div>
                </div>

                <div
                  className={`mt-3 grid gap-3 ${
                    isWiring ? "" : "md:grid-cols-[1.08fr_0.92fr]"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="rounded-xl bg-page/70 p-3">
                      <p className="text-[11px] font-medium text-ink">孩子做</p>
                      <p className="mt-1 text-xs leading-5 text-muted">{step.child}</p>
                    </div>
                    <div className="rounded-xl bg-brand-soft/50 p-3">
                      <p className="text-[11px] font-medium text-brand">家长问</p>
                      <p className="mt-1 text-xs leading-5 text-ink">{step.parent}</p>
                    </div>
                  </div>

                  {isWiring ? (
                    <div>
                      <HardwareDiagram kind="ultrasonic-buzzer" />
                    </div>
                  ) : (
                    <StepVisual index={index} />
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      <section className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-medium">
            <Icon name="check-circle" size={15} className="text-emerald-600" />
            怎么判断真的学会了
          </h2>
          <p className="mt-2 rounded-xl bg-white/80 px-3 py-2 text-xs leading-5 text-ink">
            <span className="text-muted">验收现象：</span>
            {week.verify}
          </p>
          {week.ask && week.ask.length > 0 && (
            <ul className="mt-2 space-y-1">
              {week.ask.map((item) => (
                <li key={item.q} className="flex gap-1.5 text-xs leading-5 text-muted">
                  <Icon
                    name="check-circle"
                    size={12}
                    className="mt-0.5 shrink-0 text-emerald-600"
                  />
                  <span>{item.q}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-medium">
            <Icon name="lightbulb" size={15} className="text-amber-600" />
            回家还能怎么改
          </h2>
          <p className="mt-2 text-xs leading-5 text-ink">{week.home}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="rounded-full border border-amber-200 bg-white px-2 py-1 text-[10px] text-amber-800">
              把 20 改成 10：更晚才叫
            </span>
            <span className="rounded-full border border-amber-200 bg-white px-2 py-1 text-[10px] text-amber-800">
              把 20 改成 30：更早提醒
            </span>
          </div>
          <p className="mt-2 flex gap-1.5 rounded-lg bg-white/80 px-2.5 py-2 text-[11px] leading-5 text-muted">
            <Icon name="shield" size={13} className="mt-0.5 shrink-0 text-muted" />
            <span>接线和上电由家长把关；改线前先断电，核对电源、地线与引脚号。</span>
          </p>
        </div>
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link
          href={`/hardware/${week.no}`}
          className="inline-flex min-h-9 items-center gap-1 rounded-full bg-brand px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-95"
        >
          看第 {week.no} 周完整教学
          <Icon name="arrow-right" size={13} />
        </Link>
        <Link
          href="/hardware"
          className="inline-flex min-h-9 items-center rounded-full border border-line bg-white px-3.5 text-xs text-muted transition-colors hover:border-brand/40 hover:text-brand"
        >
          返回课程目录
        </Link>
      </div>
    </main>
  );
}
