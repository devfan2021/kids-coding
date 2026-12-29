import Link from "next/link";
import { Blocks } from "@/components/Blocks";
import { getCurrentUserId } from "@/lib/auth";
import { BASE_PATH } from "@/lib/base-path";
import {
  attemptRepository,
  paperRepository,
  pythonDraftRepository,
  scratchDraftRepository,
} from "@/lib/data";
import { toLabQuestion } from "@/lib/view/adapters";
import { LabWorkbench } from "./LabWorkbench";
import { PythonWorkbench } from "./PythonWorkbench";

export const dynamic = "force-dynamic";

/** 在线编程：按科目分流 Scratch（iframe 隔离）与 Python（浏览器内 Pyodide）；均支持可恢复草稿 */
export default async function LabPage({
  searchParams,
}: {
  searchParams: Promise<{
    paper?: string;
    no?: string;
    attempt?: string;
    from?: string;
  }>;
}) {
  const sp = await searchParams;
  const paperId = typeof sp.paper === "string" ? sp.paper : undefined;
  const noRaw = typeof sp.no === "string" ? sp.no : undefined;
  const no = noRaw && /^\d+$/.test(noRaw) ? Number(noRaw) : NaN;
  const attemptId = typeof sp.attempt === "string" ? sp.attempt : undefined;
  const from = sp.from === "result" || sp.from === "practice" ? sp.from : undefined;

  const paper = paperId ? await paperRepository.get(paperId) : null;
  const rawQuestion =
    paper && Number.isInteger(no) ? paper.questions.find((q) => q.no === no) : null;
  const codingQuestion = rawQuestion?.type === "coding" ? rawQuestion : null;

  let closeHref = "/papers";
  let validAttemptId: string | null = null;
  if (paper && codingQuestion) {
    let fromResult = false;
    if (attemptId) {
      const attempt = await attemptRepository.get(attemptId);
      if (attempt && attempt.paperId === paper.id) {
        validAttemptId = attempt.id;
        if (from !== "practice" && (from === "result" || attemptId)) {
          closeHref = `/result/${attempt.id}?q=${codingQuestion.no}#q-${codingQuestion.no}`;
          fromResult = true;
        }
      }
    }
    if (!fromResult) closeHref = `/practice/${paper.id}?q=${codingQuestion.no}`;
  }

  const question = paper && codingQuestion ? toLabQuestion(paper, codingQuestion) : null;

  if (paper?.subjectCode === "python") {
    const draft = question
      ? await pythonDraftRepository.read(getCurrentUserId(), question.id)
      : null;
    return (
      <PythonWorkbench
        paperTitle={paper.title}
        question={question}
        closeHref={closeHref}
        attemptId={validAttemptId}
        basePath={BASE_PATH}
        initialCode={draft?.code ?? ""}
        initialStdin={draft?.stdin ?? ""}
        initialUpdatedAt={draft ? draft.meta.updatedAt.toISOString() : null}
      />
    );
  }

  if (question && paper && paper.subjectCode !== "scratch") {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6">
        <div className="flex items-center gap-3">
          <Link
            href={closeHref}
            aria-label="关闭并返回题目"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
          >
            ←
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-medium">在线编程</h1>
            <p className="truncate text-xs text-muted">
              第 {question.no} 题（{question.typeLabel} · {question.score} 分）
            </p>
          </div>
        </div>
        <p className="mt-4 rounded-xl border border-dashed border-line bg-white px-4 py-6 text-center text-sm text-muted">
          该科目（{paper.subjectCode}）的在线编辑器暂未接入。
        </p>
        <section className="mt-4 rounded-xl border border-line bg-white p-4">
          <Blocks blocks={question.blocks} />
        </section>
      </main>
    );
  }

  const draft = question
    ? await scratchDraftRepository.getMeta(getCurrentUserId(), question.id)
    : null;

  return (
    <LabWorkbench
      paperTitle={paper?.title ?? null}
      question={question}
      closeHref={closeHref}
      hasDraft={Boolean(draft)}
      attemptId={validAttemptId}
      basePath={BASE_PATH}
    />
  );
}
