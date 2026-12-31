import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import { withBasePath } from "@/lib/base-path";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { accentTheme } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

type Material = {
  id: string;
  title: string;
  year: number;
  type: string;
  file: string;
  pages: number;
  source: string;
  official: boolean;
  latest: boolean;
  description: string;
};

type MaterialData = { latestYear: number; note: string; items: Material[] };

export default async function ContestMaterialsPage() {
  const data = JSON.parse(
    await readFile(join(process.cwd(), "data", "contest", "materials.json"), "utf-8"),
  ) as MaterialData;
  const sorted = [...data.items].sort((a, b) => {
    if (a.latest !== b.latest) return a.latest ? -1 : 1;
    return b.year - a.year;
  });
  const latest = sorted.filter((m) => m.latest);
  const history = sorted.filter((m) => !m.latest);

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6"
      style={accentTheme(CONTEST_MODULE.color)}
    >
      <header className="flex items-center gap-3">
        <Link
          href="/contest"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">信息素养大赛</p>
          <h1 className="mt-0.5 text-base font-medium">官方文件</h1>
          <p className="mt-0.5 text-xs text-muted">只提供 PDF 查看入口，不解析正文</p>
        </div>
      </header>

      <p className="mt-4 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
        以最新年份（{data.latestYear}）资料为准；历史年份资料仅作参考。{data.note}
      </p>

      <MaterialSection title="最新资料" items={latest} />
      {history.length > 0 && <MaterialSection title="历史资料" items={history} muted />}
    </main>
  );
}

function MaterialSection({ title, items, muted = false }: { title: string; items: Material[]; muted?: boolean }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-5">
      <h2 className="text-sm font-medium">{title}</h2>
      <div className="mt-2 space-y-3">
        {items.map((m) => (
          <article
            key={m.id}
            className={`rounded-xl border border-line bg-white p-4 ${muted ? "opacity-85" : ""}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-medium leading-6">{m.title}</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-muted">{m.year}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-muted">{m.type}</span>
                  {!m.official && (
                    <span className="rounded border border-warn/40 bg-warn/5 px-1.5 py-0.5 text-warn">
                      非官方
                    </span>
                  )}
                  {m.latest && (
                    <span className="rounded border border-brand/30 bg-brand-soft px-1.5 py-0.5 text-brand">
                      最新
                    </span>
                  )}
                  <span className="text-muted">{m.pages} 页</span>
                </div>
              </div>
              <a
                href={withBasePath(`/contest/materials/${m.file}`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-brand px-3.5 text-xs font-medium text-white"
              >
                查看 PDF
              </a>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted">
              {m.description} · 来源：{m.source}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
