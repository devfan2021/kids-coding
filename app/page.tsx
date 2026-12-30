import Link from "next/link";
import { MODULES } from "@/config/modules";

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 md:max-w-4xl md:px-6 md:pt-12">
      <header>
        <div className="flex items-center justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] tracking-wide text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
            个人备赛 · 少儿编程与信息素养
          </p>
          <Link
            href="/parent"
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-brand/40 hover:text-brand"
          >
            家长入口 <span aria-hidden>→</span>
          </Link>
        </div>
        <h1 className="mt-3 text-2xl font-semibold md:text-3xl">选考试，开始刷题</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
          电子学会编程考级、信息素养大赛的真题、专项刷题与模拟题，按目标考试进入。
        </p>
      </header>

      <section className="mt-6 grid gap-3 md:grid-cols-2">
        {MODULES.map((m) => (
          <Link
            key={m.code}
            href={m.entryPath}
            className="group flex min-h-36 flex-col justify-between rounded-2xl border border-line bg-white p-5 transition-colors hover:border-brand/40"
          >
            <div>
              <p className="text-xs text-muted">{m.tagline}</p>
              <h2 className="mt-1 text-lg font-semibold">{m.name}</h2>
              <p className="mt-2 text-xs leading-5 text-muted">{m.description}</p>
            </div>
            <span className="mt-4 text-sm text-brand">
              进入{m.short} <span aria-hidden>→</span>
            </span>
          </Link>
        ))}
      </section>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Link
          href="/me"
          className="col-span-2 flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px]"
        >
          练习记录 <span className="text-muted">→</span>
        </Link>
        <Link
          href="/wrong"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px]"
        >
          错题本 <span className="text-muted">→</span>
        </Link>
        <Link
          href="/favorites"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px]"
        >
          收藏夹 <span className="text-muted">→</span>
        </Link>
      </div>

      <p className="mt-6 text-xs leading-5 text-muted">
        信息素养大赛资料与视频以最新年份为准，历史年份资料仅作参考。
      </p>

      <section
        aria-label="免责声明"
        className="mt-5 rounded-xl border border-line bg-white p-4 text-[11px] leading-5 text-muted"
      >
        <h2 className="text-xs font-medium text-ink">免责声明</h2>
        <p className="mt-1.5">
          本站为个人自用学习工具，非官方站点，不用于任何商业用途或盈利。题目、图片、视频及相关资料均来源于公开渠道，仅供个人学习与复习参考；如相关权利方认为内容存在侵权或利益冲突，请联系网站维护者，我们将及时核实并下架相关内容。
        </p>
      </section>
    </main>
  );
}
