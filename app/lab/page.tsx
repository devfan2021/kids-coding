import Link from "next/link";
import { paperRepository } from "@/lib/data";
import { ScratchFrame } from "./ScratchFrame";

export const dynamic = "force-dynamic";

/** 在线编程 POC：独立静态页嵌 scratch-gui，验证 Pad 端可用性与加载成本 */
export default async function LabPage({
  searchParams,
}: {
  searchParams: Promise<{ paper?: string; no?: string }>;
}) {
  const { paper: paperId, no } = await searchParams;
  const paper = paperId ? await paperRepository.get(paperId) : null;
  const question = paper && no ? paper.questions.find((q) => q.no === Number(no)) : null;
  const backHref = paper ? `/practice/${paper.id}` : "/papers";

  return (
    <div className="flex h-[100dvh] flex-col gap-3 p-3 md:p-4">
      <header className="flex shrink-0 items-center gap-3">
        <Link
          href={backHref}
          aria-label="返回"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-medium">在线编程 · 验证版</h1>
          <p className="truncate text-xs text-muted">
            {question && paper
              ? `${paper.title} · 第 ${question.no} 题`
              : "Scratch 编辑器"}
          </p>
        </div>
        <span className="shrink-0 rounded bg-warn/10 px-2 py-1 text-[11px] text-warn">POC</span>
      </header>

      <p className="shrink-0 rounded-lg bg-page px-3 py-2 text-[11px] leading-5 text-muted landscape:hidden">
        建议横屏使用。竖屏下积木区与舞台会非常拥挤。
      </p>

      <ScratchFrame />

      <p className="shrink-0 text-[11px] leading-5 text-muted">
        本页仅验证编辑器可用性：作品不会保存，也不影响练习记录。做完后请回到结果页自评打分。
      </p>
    </div>
  );
}
