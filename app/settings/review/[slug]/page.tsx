import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { CONTEST_MODULE } from "@/config/modules";
import { questionReportRepository } from "@/lib/data";
import { getBankPaper } from "@/lib/data/question-bank";
import { accentTheme, SEMANTIC } from "@/lib/view/theme";
import { toQuestionReportView } from "@/lib/view/question-report";
import { DesktopOnlyGate } from "@/components/DesktopOnlyGate";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<string, string> = {
  single: "单选",
  multiple: "多选",
  judge: "判断",
  coding: "编程",
};

function summarize(text: string, max = 70): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean || "（图片题 / 无文字）";
}

export default async function SettingsReviewPaperPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const record = await getBankPaper(slug);
  if (!record) notFound();
  const { meta, doc } = record;
  const reportRows = await questionReportRepository.list({ paperId: slug });
  const reports = reportRows.map(toQuestionReportView);
  const pendingReports = reports.filter((r) => r.status === "pending");
  const pendingCountByNo = new Map<number, number>();
  for (const report of pendingReports) {
    pendingCountByNo.set(report.questionNo, (pendingCountByNo.get(report.questionNo) ?? 0) + 1);
  }
  const reportCountByNo = new Map<number, number>();
  for (const report of reports) {
    reportCountByNo.set(report.questionNo, (reportCountByNo.get(report.questionNo) ?? 0) + 1);
  }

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
          aria-label="返回试卷列表"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-wide text-muted">
            {meta.moduleCode === "exam" ? "等级考试" : "信息素养"} · {meta.paperKind}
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

        {pendingReports.length > 0 && (
          <section className="mt-4 rounded-2xl border border-warn/30 bg-warn/5 p-3.5">
            <h2 className="text-xs font-medium text-warn">
              本卷待处理反馈（{pendingReports.length} 条）
            </h2>
            <ul className="mt-2 space-y-1.5">
              {pendingReports.map((report) => (
                <li key={report.id}>
                  <Link
                    href={`/settings/review/${meta.slug}/${report.questionNo}`}
                    className="flex items-start gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs transition-colors hover:border-brand/40"
                  >
                    <span className="shrink-0 rounded-full bg-warn/10 px-1.5 py-0.5 text-[10px] text-warn">
                      第 {report.questionNo} 题
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 whitespace-pre-wrap break-words leading-5">
                        {report.detail}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-muted">
                        {report.categoryLabel} · {report.sourceLabel} · {report.createdAtLabel}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-brand">去处理 →</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-4 space-y-2">
          {doc.questions.map((q) => {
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
                    {TYPE_LABEL[q.type] ?? q.type} · {q.score} 分 · 难度 {q.difficulty ?? "medium"}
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
                  编辑 <Icon name="arrow-right" size={13} />
                </span>
              </Link>
            );
          })}
        </div>
      </DesktopOnlyGate>
    </main>
  );
}
