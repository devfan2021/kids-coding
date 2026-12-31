import Link from "next/link";
import { CONTEST_GROUPS, CONTEST_MODULE } from "@/config/modules";
import { Icon } from "@/components/Icon";
import { accentTheme } from "@/lib/view/theme";

const PRACTICE_ITEMS = CONTEST_MODULE.menu.filter((item) => item.kind === "practice");
const CONTENT_ITEMS = CONTEST_MODULE.menu.filter((item) => item.kind === "content");

export default function ContestHomePage() {
  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:max-w-4xl md:px-6"
      style={accentTheme(CONTEST_MODULE.color)}
    >
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-wide text-muted">信息素养</p>
          <h1 className="mt-0.5 text-base font-medium md:text-lg">{CONTEST_MODULE.name}</h1>
        </div>
      </header>

      <section
        className="mt-4 rounded-2xl p-5 text-white md:p-6"
        style={{
          background: `linear-gradient(135deg, ${CONTEST_MODULE.color}, #0f766e)`,
        }}
      >
        <p className="text-xs text-white/80">2026 · 算法应用主题赛</p>
        <h2 className="mt-1 text-xl font-semibold md:text-2xl">算法赋能文化，编程传承文明</h2>
        <p className="mt-2 text-sm leading-6 text-white/85">
          先看赛事说明和规则，再做真题、刷题与模拟题。
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] text-white/90">
          {CONTEST_GROUPS.map((g) => (
            <span key={g.code} className="rounded-full bg-white/15 px-2.5 py-1">
              {g.name}
            </span>
          ))}
        </div>
      </section>

      <section className="mt-5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-medium">刷题</h2>
          <span className="text-[11px] text-muted">真题 · 专项刷题 · 模拟</span>
        </div>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {PRACTICE_ITEMS.map((item) => (
            <MenuCard key={item.code} item={item} />
          ))}
        </div>
      </section>

      <section className="mt-6">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-medium">赛事资料</h2>
          <span className="text-[11px] text-muted">了解规则与官方文件</span>
        </div>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {CONTENT_ITEMS.map((item) => (
            <MenuCard key={item.code} item={item} />
          ))}
        </div>
      </section>

      <p className="mt-5 text-xs leading-5 text-muted">
        官方文件与规则解读视频以最新年份（2026）为准；历史年份资料会明确标注，仅作参考。
      </p>
    </main>
  );
}

function MenuCard({
  item,
}: {
  item: (typeof CONTEST_MODULE.menu)[number];
}) {
  return (
    <Link
      href={item.path}
      className="group flex min-h-24 flex-col justify-between rounded-xl border border-line bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-sm"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              style={{
                backgroundColor: `${CONTEST_MODULE.color}14`,
                color: CONTEST_MODULE.color,
              }}
            >
              <Icon name={item.icon} size={16} />
            </span>
            <h3 className="text-[15px] font-medium">{item.name}</h3>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] ${
              item.kind === "practice"
                ? "bg-brand-soft text-brand"
                : "bg-page text-muted"
            }`}
          >
            {item.kind === "practice" ? "练习入口" : "内容"}
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-5 text-muted">{item.description}</p>
      </div>
      <span className="mt-3 inline-flex items-center gap-1 text-xs text-brand opacity-80 transition-opacity group-hover:opacity-100">
        进入 <Icon name="arrow-right" size={13} />
      </span>
    </Link>
  );
}
