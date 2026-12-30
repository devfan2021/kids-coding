import Link from "next/link";
import { withBasePath } from "@/lib/base-path";

export default function ContestMockPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/contest"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">信息素养大赛</p>
          <h1 className="mt-0.5 text-base font-medium">模拟题</h1>
          <p className="mt-0.5 text-xs text-muted">样题查看与在线模拟练习</p>
        </div>
      </header>

      <section className="mt-4 rounded-2xl border border-line bg-white p-5">
        <h2 className="text-[15px] font-medium">2026 算法应用主题赛样题</h2>
        <p className="mt-2 text-xs leading-5 text-muted">
          当前可先查看 2026 样题与解读（含图形化 / Python / C++ 客观题与编程题样题），在线模拟练习正在整理中。
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={withBasePath("/contest/materials/2026-algo-sample-guide.pdf")}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[13px] text-white"
          >
            查看 2026 样题 PDF
          </a>
          <Link
            href="/contest/materials"
            className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-[13px] text-ink"
          >
            全部官方资料
          </Link>
        </div>
        <p className="mt-3 text-[11px] text-muted">
          注：该样题与解读为第三方整理（非官方），仅供备考参考。
        </p>
      </section>

      <section className="mt-4 rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center">
        <p className="text-sm">在线模拟题正在整理中</p>
        <p className="mt-1 text-xs leading-5 text-muted">
          后续接入模拟题后会出现在这里，可直接在线作答与查看解析。
        </p>
      </section>
    </main>
  );
}
