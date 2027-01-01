import Link from "next/link";
import { notFound } from "next/navigation";
import { questionReportRepository } from "@/lib/data";
import { getBankPaper } from "@/lib/data/question-bank";
import { BASE_PATH } from "@/lib/base-path";
import { htmlToBlocks } from "@/lib/view/adapters";
import { toQuestionReportView, type QuestionReportView } from "@/lib/view/question-report";
import { Blocks } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { DesktopOnlyGate } from "@/components/DesktopOnlyGate";
import { QuestionEditor, type EditorQuestion } from "@/components/QuestionEditor";
import { ReportReviewActions } from "@/components/ReportReviewActions";

export const dynamic = "force-dynamic";

export default async function SettingsReviewQuestionPage({
  params,
}: {
  params: Promise<{ slug: string; no: string }>;
}) {
  const { slug, no: noRaw } = await params;
  const no = Number(noRaw);
  if (!Number.isInteger(no) || no <= 0) notFound();
  const record = await getBankPaper(slug);
  if (!record) notFound();
  const question = record.doc.questions.find((q) => q.no === no);
  if (!question) notFound();

  const { meta, doc } = record;
  const mediaBase = `${BASE_PATH}/media/${slug}`;
  const editorQuestion: EditorQuestion = {
    no: question.no,
    type: question.type,
    score: question.score,
    difficulty: question.difficulty ?? "medium",
    kpCode: question.kpCode ?? "",
    stem: question.stem ?? "",
    stemHtml: question.stemHtml ?? "",
    analysis: question.analysis ?? "",
    analysisHtml: question.analysisHtml ?? "",
    options: (question.options ?? []).map((o) => ({
      content: o.content ?? "",
      image: o.image ?? "",
      isCorrect: Boolean(o.isCorrect),
    })),
  };
  const previewStem = htmlToBlocks(question.stemHtml || question.stem || "", mediaBase);
  const previewAnalysis = htmlToBlocks(
    question.analysisHtml || question.analysis || "",
    mediaBase,
  );
  const reportRows = await questionReportRepository.list({
    paperId: slug,
    questionNo: no,
  });
  const reports = reportRows.map(toQuestionReportView);
  const pendingReports = reports.filter((r) => r.status === "pending");
  const orderedReports: QuestionReportView[] = [
    ...pendingReports,
    ...reports.filter((r) => r.status !== "pending"),
  ];
  const pendingReportIds = pendingReports.map((r) => r.id);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href={`/settings/review/${slug}?tab=questions`}
          aria-label="返回题目内容"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs tracking-wide text-muted">
            {doc.paper.title} · 第 {no} 题
          </p>
          <h1 className="mt-0.5 text-base font-medium md:text-lg">
            编辑第 {no} 题
          </h1>
          <p className="font-mono text-[11px] text-muted">
            题目内容编辑 · {meta.slug} · 题号 no 锁定不可改
          </p>
        </div>
      </header>

      <DesktopOnlyGate>
        <section className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5">
          <h2 className="text-sm font-medium">当前已入库内容预览</h2>
          <p className="mt-1 text-[11px] text-muted">
            保存并校验入库后，本预览与答题页会同步更新。
          </p>
          <div className="mt-3 rounded-xl border border-line bg-page/40 p-3">
            <Blocks blocks={previewStem} />
            {(question.options ?? []).length > 0 && (
              <div className="mt-3 space-y-2">
                {question.options!.map((o) => (
                  <div
                    key={o.label}
                    className={`flex items-start gap-2 rounded-lg border p-2 text-xs ${
                      o.isCorrect ? "border-good/40 bg-good/5" : "border-line bg-white"
                    }`}
                  >
                    <span className="font-medium">{o.label}</span>
                    <span className="min-w-0 flex-1">
                      {o.image ? (
                        <img
                          src={`${mediaBase}/${o.image}`}
                          alt=""
                          className="max-w-full rounded border border-line bg-white"
                        />
                      ) : (
                        <span className="whitespace-pre-wrap">{o.content}</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {previewAnalysis.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs text-muted">查看解析</summary>
                <Blocks blocks={previewAnalysis} className="mt-2" />
              </details>
            )}
          </div>
        </section>

        <section className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-medium">用户纠错反馈</h2>
            <span className="text-[11px] text-muted">
              共 {reports.length} 条
              {pendingReports.length > 0 ? ` · ${pendingReports.length} 条待处理` : ""}
            </span>
          </div>
          {orderedReports.length === 0 ? (
            <p className="mt-2 text-[11px] leading-5 text-muted">
              本题暂无用户反馈。学生可在考试结果页或答题页点击「纠错」提交问题描述。
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {orderedReports.map((report) => (
                <li
                  key={report.id}
                  className={`rounded-xl border p-3 ${
                    report.status === "pending"
                      ? "border-warn/30 bg-warn/5"
                      : "border-line bg-page/40"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`rounded-full px-1.5 py-0.5 ${
                        report.status === "pending"
                          ? "bg-warn/10 text-warn"
                          : report.status === "resolved"
                            ? "bg-good/10 text-good"
                            : "bg-page text-muted"
                      }`}
                    >
                      {report.statusLabel}
                    </span>
                    <span className="rounded-full bg-white px-1.5 py-0.5 text-muted">
                      {report.categoryLabel}
                    </span>
                    <span className="text-muted">
                      {report.sourceLabel} · {report.createdAtLabel}
                    </span>
                    <span className="ml-auto">
                      <ReportReviewActions reportId={report.id} status={report.status} />
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-ink">
                    {report.detail}
                  </p>
                  {report.resolutionNote && (
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-[11px] leading-5 text-muted">
                      处理说明：{report.resolutionNote}
                      {report.resolvedAtLabel ? ` · ${report.resolvedAtLabel}` : ""}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5">
          <h2 className="text-sm font-medium">纠错编辑</h2>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            保存流程：写回 JSON（写前自动备份到 backups/question-json/）→ 运行对应校验器 → 校验失败自动回滚 → 通过后 seed 幂等入库 → 本地 git commit。
          </p>
          <div className="mt-4">
            <QuestionEditor
              slug={slug}
              question={editorQuestion}
              allowTypeAndScore={meta.moduleCode !== "exam"}
              pendingReportIds={pendingReportIds}
            />
          </div>
        </section>
      </DesktopOnlyGate>
    </main>
  );
}
