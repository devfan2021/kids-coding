import { getCurrentUserId } from "@/lib/auth";
import { BASE_PATH } from "@/lib/base-path";
import { attemptRepository, paperRepository, scratchDraftRepository } from "@/lib/data";
import { toLabQuestion } from "@/lib/view/adapters";
import { LabWorkbench } from "./LabWorkbench";

export const dynamic = "force-dynamic";

/** 在线编程：题目抽屉 + 可恢复 .sb3 草稿；编辑器用 iframe 隔离自托管 scratch-gui */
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
