import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import { ContestMarkdown } from "@/components/ContestMarkdown";

export const dynamic = "force-dynamic";

export default async function ContestSyllabusPage() {
  const source = await readFile(join(process.cwd(), "data", "contest", "content", "syllabus.md"), "utf-8");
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
          <h1 className="mt-0.5 text-base font-medium">考试大纲</h1>
        </div>
        <Link href="/contest/materials" className="text-xs text-brand">
          官方资料
        </Link>
      </header>
      <article className="mt-4 rounded-2xl border border-line bg-white p-5 md:p-6">
        <ContestMarkdown source={source} />
      </article>
    </main>
  );
}
