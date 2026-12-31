import Link from "next/link";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { listBankPapers, type BankPaperMeta } from "@/lib/data/question-bank";
import { accentTheme, SEMANTIC } from "@/lib/view/theme";
import { DesktopOnlyGate } from "@/components/DesktopOnlyGate";

export const dynamic = "force-dynamic";

const GROUP_LABEL: Record<string, string> = {
  "exam:real": "等级考试 · 真题",
  "contest:real": "信息素养 · 真题",
  "contest:drill": "信息素养 · 刷题集",
  "contest:mock": "信息素养 · 模拟卷",
};

const COMPLETENESS_LABEL: Record<string, string> = {
  complete: "完整",
  incomplete: "缺题",
  unknown: "未知",
};

function groupKey(paper: BankPaperMeta): string {
  return `${paper.moduleCode}:${paper.paperKind}`;
}

export default async function SettingsReviewPage() {
  const papers = await listBankPapers();
  const groups = new Map<string, BankPaperMeta[]>();
  for (const paper of papers) {
    const key = groupKey(paper);
    const list = groups.get(key);
    if (list) list.push(paper);
    else groups.set(key, [paper]);
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/settings"
          aria-label="返回设置"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-wide text-muted">设置 · 内容维护</p>
          <h1 className="mt-0.5 text-base font-medium md:text-lg">题目纠错审核</h1>
          <p className="text-[11px] text-muted">共 {papers.length} 套题库 JSON · 仅电脑端</p>
        </div>
      </header>

      <DesktopOnlyGate>
        <p className="mt-4 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
          选择试卷进入题目列表，可修改题干、选项、答案、解析等；题号 no 恒定不可改。保存后先写回 data 下 JSON，再跑对应校验器；校验失败自动恢复原文件，通过后执行 seed 入库并生成本地 git commit。
        </p>

        {[...groups.entries()].map(([key, list]) => (
          <section
            key={key}
            className="mt-5"
            style={accentTheme(
              key.startsWith("contest") ? CONTEST_MODULE.color : SEMANTIC.brand,
            )}
          >
            <div className="flex items-baseline justify-between px-1">
              <h2 className="flex items-center gap-1.5 text-sm font-medium">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: key.startsWith("contest")
                      ? CONTEST_MODULE.color
                      : SEMANTIC.brand,
                  }}
                  aria-hidden
                />
                {GROUP_LABEL[key] ?? key}
              </h2>
              <span className="text-[11px] text-muted">{list.length} 套</span>
            </div>
            <div className="mt-2 space-y-2">
              {list.map((paper) => (
                <Link
                  key={paper.slug}
                  href={`/settings/review/${paper.slug}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 transition-colors hover:border-brand/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{paper.title}</p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                      {paper.slug} · {paper.questionCount} 题 · {paper.totalScore} 分
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${
                      paper.completeness === "complete"
                        ? "bg-good/10 text-good"
                        : "bg-warn/10 text-warn"
                    }`}
                  >
                    {COMPLETENESS_LABEL[paper.completeness] ?? paper.completeness}
                    {paper.expectedCount > paper.questionCount
                      ? ` ${paper.expectedCount - paper.questionCount}`
                      : ""}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </DesktopOnlyGate>
    </main>
  );
}
