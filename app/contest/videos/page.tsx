import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import { formatDuration } from "@/lib/domain/format";
import { withBasePath } from "@/lib/base-path";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { accentTheme } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

type VideoItem = {
  id: string;
  title: string;
  year: number;
  scene: string;
  category: string;
  file: string;
  cover: string;
  durationSec: number;
  width: number;
  height: number;
  sizeBytes: number;
  latest: boolean;
  description: string;
};

type VideoData = { latestYear: number; note: string; items: VideoItem[] };

export default async function ContestVideosPage() {
  const data = JSON.parse(
    await readFile(join(process.cwd(), "data", "contest", "videos.json"), "utf-8"),
  ) as VideoData;
  const items = [...data.items].sort((a, b) => {
    if (a.latest !== b.latest) return a.latest ? -1 : 1;
    return b.year - a.year;
  });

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
          <h1 className="mt-0.5 text-base font-medium">规则解读视频</h1>
          <p className="mt-0.5 text-xs text-muted">按年份与场景归档的规则讲解视频</p>
        </div>
      </header>

      <p className="mt-4 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
        以最新年份（{data.latestYear}）视频为准。{data.note}
      </p>

      {items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line bg-white px-5 py-12 text-center">
          <p className="text-sm">还没有规则解读视频</p>
        </div>
      ) : (
        <section className="mt-4 space-y-4">
          {items.map((v) => (
            <article key={v.id} className="overflow-hidden rounded-2xl border border-line bg-white">
              <video
                controls
                playsInline
                preload="metadata"
                poster={withBasePath(`/contest/videos/${v.cover}`)}
                className="aspect-video w-full bg-black"
              >
                <source src={withBasePath(`/contest/videos/${v.file}`)} type="video/mp4" />
                当前浏览器不支持视频播放，请
                <a href={withBasePath(`/contest/videos/${v.file}`)} target="_blank" rel="noreferrer" className="text-brand underline">
                  在新窗口打开
                </a>
                。
              </video>
              <div className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-[15px] font-medium leading-6">{v.title}</h2>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{formatDuration(v.durationSec)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-muted">{v.year}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-muted">{v.scene}</span>
                  {v.latest && (
                    <span className="rounded border border-brand/30 bg-brand-soft px-1.5 py-0.5 text-brand">
                      最新
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-5 text-muted">{v.description}</p>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
