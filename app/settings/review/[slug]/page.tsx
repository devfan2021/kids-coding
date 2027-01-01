import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { questionReportRepository } from "@/lib/data";
import { getBankPaper } from "@/lib/data/question-bank";
import { accentTheme, SEMANTIC } from "@/lib/view/theme";
import { toQuestionReportView } from "@/lib/view/question-report";
import { DesktopOnlyGate } from "@/components/DesktopOnlyGate";
import { PaperBasicForm, type PaperBasicInitial } from "@/components/PaperBasicForm";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<string, string> = {
  single: "单选",
  multiple: "多选",
  judge: "判断",
  coding: "编程",
};

const COMPLETENESS_LABEL: Record<string, string> = {
  complete: "完整",
  incomplete: "缺题",
  unknown: "未知",
};

function summarize(text: string, max = 70): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean || "（图片题 / 无文字）";
}

function statusBadgeClass(status: string): string {
  if (status === "pending") return "bg-warn/10 text-warn";
  if (status === "resolved") return "bg-good/10 text-good";
  return "bg-page text-muted";
}

type TabKey = "basic" | "questions" | "reports";

export default async function SettingsReviewPaperPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; filter?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const record = await getBankPaper(slug);
  if (!record) notFound();
  const { meta, doc } = record;
  const tab: TabKey =
    query.tab === "questions" || query.tab === "reports" ? query.tab : "basic";
  const pendingOnly = tab === "questions" && query.filter === "pending";

  const reportRows = await questionReportRepository.list({ paperId: slug });
  const reports = reportRows.map(toQuestionReportView);
  const pendingReports = reports.filter((r) => r.status === "pending");
  const orderedReports = [
    ...pendingReports,
    ...reports.filter((r) => r.status !== "pending"),
  ];
  const pendingCountByNo = new Map<number, number>();
  for (const report of pendingReports) {
    pendingCountByNo.set(report.questionNo, (pendingCountByNo.get(report.questionNo) ?? 0) + 1);
  }
  const reportCountByNo = new Map<number, number>();
  for (const report of reports) {
    reportCountByNo.set(report.questionNo, (reportCountByNo.get(report.questionNo) ?? 0) + 1);
  }
  const pendingQuestionCount = pendingCountByNo.size;
  const sortedQuestions = [...doc.questions].sort((a, b) => a.no - b.no);
  const visibleQuestions = pendingOnly
    ? sortedQuestions.filter((q) => (pendingCountByNo.get(q.no) ?? 0) > 0)
    : sortedQuestions;

  const basicInitial: PaperBasicInitial = {
    slug: meta.slug,
    moduleCode: meta.moduleCode,
    paperKind: meta.paperKind,
    title: meta.title,
    year: meta.year,
    month: meta.month,
    durationMin: meta.durationMin,
    groupCode: meta.groupCode,
    roundCode: meta.roundCode,
    setCode: meta.setCode,
    tags: meta.tags,
  };

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: "basic", label: "基本信息" },
    { key: "questions", label: `题目内容（${meta.questionCount}）` },
    {
      key: "reports",
      label: "纠错反馈",
      count: pendingReports.length > 0 ? pendingReports.length : undefined,
    },
  ];

  return (
    <main
      className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6"
      style={accentTheme(
        meta.moduleCode === "contest" ? CONTEST_MODULE.color : SEMANTIC.brand,
      )}
    >
      <header className="flex items-center gap-3">
        <Link
          href="/settings/review"
          aria-label="返回题库列表"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-wide text-muted">
            {meta.moduleCode === "exam" ? "等级考试" : "信息素养"} · {meta.paperKind} · 题库维护
          </p>
          <h1 className="mt-0.5 truncate text-base font-medium md:text-lg">{meta.title}</h1>
          <p className="font-mono text-[11px] text-muted">
            {meta.slug} · {meta.questionCount} 题 · {meta.relPath}
            {pendingReports.length > 0 ? ` · ${pendingReports.length} 条待处理反馈` : ""}
          </p>
        </div>
      </header>

      <DesktopOnlyGate>
        {meta.completenessNote && (
          <p className="mt-4 rounded-xl border border-warn/30 bg-warn/5 px-3.5 py-2.5 text-xs leading-5 text-warn">
            完整性说明：{meta.completenessNote}
          </p>
        )}

        <nav
          aria-label="试卷工作台分区"
          className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-line bg-white p-1 text-xs"
        >
          {tabs.map((item) => {
            const active = tab === item.key;
            return (
              <Link
                key={item.key}
                href={`/settings/review/${meta.slug}?tab=${item.key}`}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-center transition-colors ${
                  active
                    ? "bg-brand-soft font-medium text-brand"
                    : "text-muted hover:bg-page hover:text-ink"
                }`}
              >
                {item.label}
                {item.count !== undefined && (
                  <span className="rounded-full bg-warn/10 px-1.5 text-[10px] text-warn">
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {tab === "basic" && (
          <>
            <section className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5">
              <h2 className="text-sm font-medium">试卷状态（只读）</h2>
              <p className="mt-1 text-[11px] leading-5 text-muted">
                以下字段关联路由、分类、判分口径或完整性机器状态，不在此表单修改。
              </p>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-[11px] md:grid-cols-2">
                <div className="flex gap-2">
                  <dt className="w-20 shrink-0 text-muted">试卷标识</dt>
                  <dd className="min-w-0 break-all font-mono">{meta.slug}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-20 shrink-0 text-muted">模块 / 类型</dt>
                  <dd>
                    {meta.moduleCode === "exam" ? "等级考试" : "信息素养"} · {meta.paperKind}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-20 shrink-0 text-muted">题目 / 分值</dt>
                  <dd>
                    {meta.questionCount} 题
                    {meta.expectedCount > meta.questionCount
                      ? `（应有 ${meta.expectedCount} 题）`
                      : ""}{" "}
                    · {meta.totalScore} 分
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-20 shrink-0 text-muted">完整性</dt>
                  <dd>
                    {COMPLETENESS_LABEL[meta.completeness] ?? meta.completeness}
                    {meta.completeness === "incomplete" &&
                    meta.expectedCount > meta.questionCount
                      ? `（缺 ${meta.expectedCount - meta.questionCount} 题）`
                      : ""}
                  </dd>
                </div>
                <div className="flex gap-2 md:col-span-2">
                  <dt className="w-20 shrink-0 text-muted">题库文件</dt>
                  <dd className="min-w-0 break-all font-mono">{meta.relPath}</dd>
                </div>
              </dl>
            </section>
            <PaperBasicForm initial={basicInitial} />
            <p className="mt-3 px-1 text-[11px] leading-5 text-muted">
              保存后会写回 data/ 下对应 JSON，依次跑校验器与 seed 入库，并生成本地 git commit；任意步骤失败自动恢复原文件。题目内容与纠错处理请切换到对应分区。
            </p>
          </>
        )}

        {tab === "questions" && (
          <section className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-medium">题目内容</h2>
                <p className="mt-1 text-[11px] leading-5 text-muted">
                  题干、选项、答案、解析、图片与代码等复杂内容在单题编辑器中修改。
                </p>
              </div>
              <div className="inline-flex rounded-full border border-line bg-white p-0.5 text-[11px]">
                <Link
                  href={`/settings/review/${meta.slug}?tab=questions`}
                  className={`rounded-full px-2.5 py-1 ${
                    !pendingOnly ? "bg-brand-soft font-medium text-brand" : "text-muted hover:text-ink"
                  }`}
                >
                  全部（{meta.questionCount}）
                </Link>
                <Link
                  href={`/settings/review/${meta.slug}?tab=questions&filter=pending`}
                  className={`rounded-full px-2.5 py-1 ${
                    pendingOnly ? "bg-warn/10 font-medium text-warn" : "text-muted hover:text-ink"
                  }`}
                >
                  待处理反馈（{pendingQuestionCount} 题）
                </Link>
              </div>
            </div>

            {visibleQuestions.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center text-xs text-muted">
                {pendingOnly ? "本卷没有待处理反馈的题目。" : "本卷暂无题目。"}
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {visibleQuestions.map((q) => {
                  const correct = (q.options ?? [])
                    .filter((o) => o.isCorrect)
                    .map((o) => o.label);
                  const pendingCount = pendingCountByNo.get(q.no) ?? 0;
                  const totalReports = reportCountByNo.get(q.no) ?? 0;
                  return (
                    <Link
                      key={q.no}
                      href={`/settings/review/${meta.slug}/${q.no}`}
                      className="flex items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-3 transition-colors hover:border-brand/40"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-page text-xs font-medium">
                        {q.no}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs text-ink">{summarize(q.stem)}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {TYPE_LABEL[q.type] ?? q.type} · {q.score} 分 · 难度{" "}
                          {q.difficulty ?? "medium"}
                          {correct.length > 0 ? ` · 答案 ${correct.join("")}` : ""}
                          {q.type === "coding" ? " · 人工评分" : ""}
                          {pendingCount > 0
                            ? ` · ${pendingCount} 条反馈待处理`
                            : totalReports > 0
                              ? ` · ${totalReports} 条反馈已处理`
                              : ""}
                        </p>
                      </div>
                      {pendingCount > 0 && (
                        <span className="shrink-0 rounded-full bg-warn/10 px-2 py-0.5 text-[11px] text-warn">
                          {pendingCount}
                        </span>
                      )}
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-brand">
                        编辑内容 <Icon name="arrow-right" size={13} />
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === "reports" && (
          <section className="mt-4">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-medium">纠错反馈</h2>
                <p className="mt-1 text-[11px] leading-5 text-muted">
                  学生 / 家长在答题页与结果页提交的反馈；点击条目进入对应题目的内容编辑器处理。
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-muted">
                共 {reports.length} 条
                {pendingReports.length > 0 ? ` · 待处理 ${pendingReports.length} 条` : ""}
              </span>
            </div>

            {orderedReports.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center text-xs text-muted">
                本卷暂无纠错反馈。
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {orderedReports.map((report) => (
                  <li key={report.id}>
                    <Link
                      href={`/settings/review/${meta.slug}/${report.questionNo}`}
                      className="flex items-start gap-2 rounded-xl border border-line bg-white px-3.5 py-2.5 transition-colors hover:border-brand/40"
                    >
                      <span className="shrink-0 rounded-full bg-page px-2 py-0.5 text-[11px] text-ink">
                        第 {report.questionNo} 题
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] ${statusBadgeClass(report.status)}`}
                          >
                            {report.statusLabel}
                          </span>
                          <span className="text-muted">
                            {report.categoryLabel} · {report.sourceLabel} ·{" "}
                            {report.createdAtLabel}
                          </span>
                        </span>
                        <span className="mt-1 block line-clamp-2 whitespace-pre-wrap break-words text-xs leading-5">
                          {report.detail}
                        </span>
                        {report.resolutionNote && (
                          <span className="mt-1 block whitespace-pre-wrap break-words text-[11px] text-muted">
                            处理说明：{report.resolutionNote}
                            {report.resolvedAtLabel ? ` · ${report.resolvedAtLabel}` : ""}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[11px] text-brand">
                        {report.status === "pending" ? "去处理 →" : "查看题目 →"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </DesktopOnlyGate>
    </main>
  );
}
