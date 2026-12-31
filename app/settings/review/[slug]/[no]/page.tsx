import Link from "next/link";
import { notFound } from "next/navigation";
import { getBankPaper } from "@/lib/data/question-bank";
import { BASE_PATH } from "@/lib/base-path";
import { htmlToBlocks } from "@/lib/view/adapters";
import { Blocks } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { DesktopOnlyGate } from "@/components/DesktopOnlyGate";
import { QuestionEditor, type EditorQuestion } from "@/components/QuestionEditor";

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

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href={`/settings/review/${slug}`}
          aria-label="返回题目列表"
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
            {meta.slug} · 题号 no 锁定不可改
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
          <h2 className="text-sm font-medium">纠错编辑</h2>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            保存流程：写回 JSON（写前自动备份到 backups/question-json/）→ 运行对应校验器 → 校验失败自动回滚 → 通过后 seed 幂等入库 → 本地 git commit。
          </p>
          <div className="mt-4">
            <QuestionEditor
              slug={slug}
              question={editorQuestion}
              allowTypeAndScore={meta.moduleCode !== "exam"}
            />
          </div>
        </section>
      </DesktopOnlyGate>
    </main>
  );
}
