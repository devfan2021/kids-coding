import Link from "next/link";
import { CONTEST_GROUPS, CONTEST_MODULE } from "@/config/modules";

export default function ContestHomePage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:max-w-4xl md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-wide text-muted">信息素养</p>
          <h1 className="mt-0.5 text-base font-medium md:text-lg">{CONTEST_MODULE.name}</h1>
        </div>
      </header>

      <section className="mt-4 rounded-2xl bg-gradient-to-br from-brand to-indigo-700 p-5 text-white md:p-6">
        <p className="text-xs text-white/80">2026 · 算法应用主题赛</p>
        <h2 className="mt-1 text-xl font-semibold md:text-2xl">算法赋能文化，编程传承文明</h2>
        <p className="mt-2 text-sm leading-6 text-white/85">
          了解赛制与赛程，查看官方资料和规则解读视频，再进入真题练习。
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] text-white/90">
          {CONTEST_GROUPS.map((g) => (
            <span key={g.code} className="rounded-full bg-white/15 px-2.5 py-1">
              {g.name}
            </span>
          ))}
        </div>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2">
        {CONTEST_MODULE.menu.map((item) => (
          <Link
            key={item.code}
            href={item.path}
            className="group flex min-h-24 flex-col justify-between rounded-xl border border-line bg-white p-4 transition-colors hover:border-brand/40"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-medium">{item.name}</h2>
                <span className="text-[10px] text-muted">
                  {item.kind === "practice" ? "练习入口" : "内容"}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-muted">{item.description}</p>
            </div>
            <span className="mt-3 text-xs text-brand opacity-80 transition-opacity group-hover:opacity-100">
              进入 →
            </span>
          </Link>
        ))}
      </section>

      <p className="mt-5 text-xs leading-5 text-muted">
        官方资料与视频以最新年份（2026）为准；历史年份资料会明确标注，仅作参考。
      </p>
    </main>
  );
}
