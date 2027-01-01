import Link from "next/link";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { questionReportRepository } from "@/lib/data";
import { listBankPapers, type BankPaperMeta } from "@/lib/data/question-bank";
import { accentTheme, SEMANTIC } from "@/lib/view/theme";
import { toQuestionReportView, type QuestionReportView } from "@/lib/view/question-report";
import { DesktopOnlyGate } from "@/components/DesktopOnlyGate";

export const dynamic = "force-dynamic";

const GROUP_LABEL: Record<string, string> = {
  "exam:real": "等级考试 · 真题",
  "contest:real": "信息素养 · 真题",
  "contest:drill": "信息素养 · 刷题集",
  "contest:mock": "信息素养 · 模拟卷",
};

const GROUP_ORDER = ["exam:real", "contest:real", "contest:drill", "contest:mock"] as const;

const COMPLETENESS_LABEL: Record<string, string> = {
  complete: "完整",
  incomplete: "缺题",
  unknown: "未知",
};

function groupKey(paper: BankPaperMeta): string {
  return `${paper.moduleCode}:${paper.paperKind}`;
}

function groupAccent(key: string): string {
  return key.startsWith("contest") ? CONTEST_MODULE.color : SEMANTIC.brand;
}

export default async function SettingsReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; category?: string }>;
}) {
  const query = await searchParams;
  const [papers, pendingReportsRaw, pendingByPaper] = await Promise.all([
    listBankPapers(),
    questionReportRepository.list({ status: "pending" }),
    questionReportRepository.pendingCountByPaper(),
  ]);
  const pendingReports = pendingReportsRaw.map(toQuestionReportView);
  const groups = new Map<string, BankPaperMeta[]>();
  for (const paper of papers) {
    const key = groupKey(paper);
    const list = groups.get(key);
    if (list) list.push(paper);
    else groups.set(key, [paper]);
  }
  const orderedKeys = [
    ...GROUP_ORDER.filter((key) => groups.has(key)),
    ...[...groups.keys()].filter((key) => !GROUP_ORDER.includes(key as (typeof GROUP_ORDER)[number])),
  ];
  const tab = query.tab === "reports" ? "reports" : "papers";
  const selectedCategory =
    tab === "papers" && query.category && groups.has(query.category) ? query.category : null;

  const reportsByPaper = new Map<string, QuestionReportView[]>();
  for (const report of pendingReports) {
    const list = reportsByPaper.get(report.paperId);
    if (list) list.push(report);
    else reportsByPaper.set(report.paperId, [report]);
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
          <h1 className="mt-0.5 text-base font-medium md:text-lg">题库维护</h1>
          <p className="text-[11px] text-muted">
            共 {papers.length} 套题库 JSON
            {pendingReports.length > 0 ? ` · ${pendingReports.length} 条待处理反馈` : ""} · 仅电脑端
          </p>
        </div>
      </header>

      <DesktopOnlyGate>
        <p className="mt-4 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
          试卷维护按分类进入具体试卷，再在试卷工作台里修改基本信息或题目内容；学生 / 家长提交的纠错反馈集中在「纠错反馈」分区处理。保存只写 data 下 JSON，校验通过后 seed 入库并生成本地 commit，失败自动恢复。
        </p>

        <nav
          aria-label="题库维护分区"
          className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-white p-1 text-xs"
        >
          <Link
            href="/settings/review"
            aria-current={tab === "papers" ? "page" : undefined}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-center transition-colors ${
              tab === "papers"
                ? "bg-brand-soft font-medium text-brand"
                : "text-muted hover:bg-page hover:text-ink"
            }`}
          >
            试卷维护
            <span className="rounded-full bg-page px-1.5 text-[10px] text-muted">
              {papers.length}
            </span>
          </Link>
          <Link
            href="/settings/review?tab=reports"
            aria-current={tab === "reports" ? "page" : undefined}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-center transition-colors ${
              tab === "reports"
                ? "bg-warn/10 font-medium text-warn"
                : "text-muted hover:bg-page hover:text-ink"
            }`}
          >
            纠错反馈
            {pendingReports.length > 0 && (
              <span className="rounded-full bg-warn/10 px-1.5 text-[10px] text-warn">
                {pendingReports.length}
              </span>
            )}
          </Link>
        </nav>

        {tab === "reports" && (
          <section className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
              <div>
                <h2 className="text-sm font-medium">待处理纠错反馈</h2>
                <p className="mt-1 text-[11px] leading-5 text-muted">
                  按试卷归组展示待处理反馈；点击单条进入题目内容编辑，已处理记录请在对应试卷工作台的「纠错反馈」分区查看。
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-muted">
                共 {pendingReports.length} 条
              </span>
            </div>

            {pendingReports.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-line bg-white px-5 py-10 text-center text-xs text-muted">
                当前没有待处理的纠错反馈。
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                {[...reportsByPaper.entries()].map(([paperId, list]) => (
                  <div
                    key={paperId}
                    className="rounded-2xl border border-warn/30 bg-warn/5 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-ink">
                          {list[0]?.paperTitle ?? paperId}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
                          {paperId} · {list.length} 条待处理
                        </p>
                      </div>
                      <Link
                        href={`/settings/review/${paperId}?tab=reports`}
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] text-brand hover:underline"
                      >
                        本卷全部反馈
                        <Icon name="arrow-right" size={12} />
                      </Link>
                    </div>
                    <ul className="mt-2 space-y-2">
                      {list.map((report) => (
                        <li key={report.id}>
                          <Link
                            href={`/settings/review/${report.paperId}/${report.questionNo}`}
                            className="block rounded-xl border border-line bg-white px-3.5 py-2.5 transition-colors hover:border-brand/40"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                              <span className="rounded-full bg-warn/10 px-1.5 py-0.5 text-warn">
                                {report.categoryLabel}
                              </span>
                              <span>{report.sourceLabel}</span>
                              <span>· 第 {report.questionNo} 题</span>
                              <span className="ml-auto shrink-0 text-brand">去处理 →</span>
                            </div>
                            <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-5 text-ink">
                              {report.detail}
                            </p>
                            <p className="mt-1 text-[10px] text-muted">{report.createdAtLabel}</p>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "papers" && !selectedCategory && (
          <section className="mt-4">
            <div className="flex items-baseline justify-between gap-2 px-1">
              <div>
                <h2 className="text-sm font-medium">选择题库分类</h2>
                <p className="mt-1 text-[11px] leading-5 text-muted">
                  先按大分类筛选，再进入具体试卷的工作台修改题目或基本信息。
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-muted">
                {orderedKeys.length} 个分类 · {papers.length} 套
              </span>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {orderedKeys.map((key) => {
                const list = groups.get(key) ?? [];
                const pendingCount = list.reduce(
                  (sum, paper) => sum + (pendingByPaper[paper.slug] ?? 0),
                  0,
                );
                const incompleteCount = list.filter(
                  (paper) => paper.completeness !== "complete",
                ).length;
                const color = groupAccent(key);
                return (
                  <Link
                    key={key}
                    href={`/settings/review?category=${encodeURIComponent(key)}`}
                    className="group flex flex-col justify-between rounded-2xl border border-line bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-sm md:p-5"
                    style={accentTheme(color)}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: color }}
                            aria-hidden
                          />
                          {GROUP_LABEL[key] ?? key}
                        </span>
                        <span className="shrink-0 rounded-full bg-page px-2 py-0.5 text-[11px] text-muted">
                          {list.length} 套
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {pendingCount > 0 && (
                          <span className="rounded-full bg-warn/10 px-2 py-0.5 text-warn">
                            {pendingCount} 条待处理反馈
                          </span>
                        )}
                        {incompleteCount > 0 && (
                          <span className="rounded-full bg-warn/10 px-2 py-0.5 text-warn">
                            {incompleteCount} 套缺题
                          </span>
                        )}
                        {pendingCount === 0 && incompleteCount === 0 && (
                          <span className="text-muted">全部完整 · 无待处理反馈</span>
                        )}
                      </div>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-brand">
                      查看分类试卷
                      <Icon name="arrow-right" size={13} />
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {tab === "papers" && selectedCategory && (() => {
          const list = groups.get(selectedCategory) ?? [];
          const color = groupAccent(selectedCategory);
          return (
            <section className="mt-4" style={accentTheme(color)}>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="min-w-0">
                  <Link
                    href="/settings/review"
                    className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-brand"
                  >
                    <Icon name="chevron-left" size={12} />
                    全部分类
                  </Link>
                  <h2 className="mt-1 flex items-center gap-1.5 text-sm font-medium">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden
                    />
                    {GROUP_LABEL[selectedCategory] ?? selectedCategory}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {list.length} 套试卷 · 点击进入对应试卷工作台
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {orderedKeys.map((key) => (
                    <Link
                      key={key}
                      href={`/settings/review?category=${encodeURIComponent(key)}`}
                      aria-current={key === selectedCategory ? "page" : undefined}
                      className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                        key === selectedCategory
                          ? "border-brand bg-brand text-white"
                          : "border-line bg-white text-muted hover:border-brand/40 hover:text-brand"
                      }`}
                    >
                      {GROUP_LABEL[key] ?? key}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="mt-3 space-y-2">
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
                    <span className="flex shrink-0 items-center gap-1.5">
                      {(pendingByPaper[paper.slug] ?? 0) > 0 && (
                        <span className="rounded-full bg-warn/10 px-2 py-0.5 text-[11px] text-warn">
                          {pendingByPaper[paper.slug]} 条待处理
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${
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
                      <Icon name="arrow-right" size={14} className="text-muted" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })()}
      </DesktopOnlyGate>
    </main>
  );
}
