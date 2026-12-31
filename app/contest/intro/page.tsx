import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import { ContestMarkdown } from "@/components/ContestMarkdown";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { accentTheme } from "@/lib/view/theme";

export const dynamic = "force-dynamic";

export default async function ContestIntroPage() {
  const source = await readFile(join(process.cwd(), "data", "contest", "content", "intro.md"), "utf-8");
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
          <h1 className="mt-0.5 text-base font-medium">赛事说明</h1>
        </div>
        <Link href="/contest/materials" className="text-xs text-brand">
          官方文件
        </Link>
      </header>
      <article className="mt-4 rounded-2xl border border-line bg-white p-5 md:p-6">
        <ContestMarkdown source={source} />
      </article>
    </main>
  );
}
