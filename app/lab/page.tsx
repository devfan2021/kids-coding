import Link from "next/link";
import { Blocks } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { requirePageRole } from "@/lib/auth";
import { BASE_PATH } from "@/lib/base-path";
import { accentTheme, paperAccent, SEMANTIC } from "@/lib/view/theme";
import {
  attemptRepository,
  paperRepository,
  pythonDraftRepository,
  pythonSubmissionRepository,
  scratchDraftRepository,
  scratchSubmissionRepository,
} from "@/lib/data";
import { toLabQuestion } from "@/lib/view/adapters";
import type { EvaluationView } from "./EvaluationPanel";
import { LabWorkbench } from "./LabWorkbench";
import { PythonWorkbench } from "./PythonWorkbench";
import type { PythonEvaluationView } from "./PythonScorePanel";

export interface LabCodingQuestionSwitch {
  no: number;
  label: string;
  href: string;
}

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
    mode?: string;
    returnNo?: string;
  }>;
}) {
  const sp = await searchParams;
  const user = await requirePageRole(["learner"], "/lab");
  const paperId = typeof sp.paper === "string" ? sp.paper : undefined;
  const noRaw = typeof sp.no === "string" ? sp.no : undefined;
  const no = noRaw && /^\d+$/.test(noRaw) ? Number(noRaw) : NaN;
  const attemptId = typeof sp.attempt === "string" ? sp.attempt : undefined;
  const from = sp.from === "result" || sp.from === "practice" ? sp.from : undefined;
  const mode = sp.mode === "practice" ? "practice" : "exam";
  const returnNoRaw = typeof sp.returnNo === "string" ? sp.returnNo : undefined;
  const returnNo =
    returnNoRaw && /^\d+$/.test(returnNoRaw) ? Number(returnNoRaw) : no;

  const paper = paperId ? await paperRepository.get(paperId) : null;
  const rawQuestion =
    paper && Number.isInteger(no) ? paper.questions.find((q) => q.no === no) : null;
  const codingQuestion = rawQuestion?.type === "coding" ? rawQuestion : null;

  let closeHref = "/papers";
  let validAttemptId: string | null = null;
  if (paper && codingQuestion) {
    let fromResult = false;
    if (attemptId) {
      const attempt = await attemptRepository.get(user.id, attemptId);
      if (attempt && attempt.paperId === paper.id) {
        validAttemptId = attempt.id;
        if (from !== "practice" && (from === "result" || attemptId)) {
          closeHref = `/result/${attempt.id}?q=${returnNo}#q-${returnNo}`;
          fromResult = true;
        }
      }
    }
    if (!fromResult) {
      closeHref = `/practice/${paper.id}?q=${returnNo}${
        mode === "practice" ? "&mode=practice" : ""
      }`;
    }
  }

  const codingQuestions: LabCodingQuestionSwitch[] =
    paper && codingQuestion
      ? paper.questions
          .filter((q) => q.type === "coding")
          .map((q) => {
            const params = new URLSearchParams();
            params.set("paper", paper.id);
            params.set("no", String(q.no));
            if (attemptId) params.set("attempt", attemptId);
            if (from) params.set("from", from);
            if (mode === "practice") params.set("mode", "practice");
            params.set("returnNo", String(returnNo));
            return {
              no: q.no,
              label: `第 ${q.no} 题（${q.score} 分）`,
              href: `/lab?${params.toString()}`,
            };
          })
      : [];

  const question = paper && codingQuestion ? toLabQuestion(paper, codingQuestion) : null;
  const accent = paper
    ? paperAccent(paper.moduleCode, paper.boardCode, paper.subjectCode)
    : SEMANTIC.brand;

  // 当前作答里该题已确认的人工评分，切换题目后同步展示
  let initialConfirmedScore: number | null = null;
  if (validAttemptId && question) {
    const answers = await attemptRepository.answersOf(user.id, validAttemptId);
    initialConfirmedScore =
      answers.find((a) => a.questionId === question.id)?.manualScore ?? null;
  }

  if (paper?.subjectCode === "python") {
    const draft = question
      ? await pythonDraftRepository.read(user.id, question.id)
      : null;
    const latest =
      question && validAttemptId
        ? await pythonSubmissionRepository.getLatest(
            user.id,
            validAttemptId,
            question.id,
          )
        : null;
    const initialEvaluation: PythonEvaluationView | null = latest
      ? {
          id: latest.id,
          attemptId: latest.attemptId,
          questionId: latest.questionId,
          sizeBytes: latest.sizeBytes,
          sha256: latest.sha256,
          stdin: latest.stdin,
          stdout: latest.stdout,
          stderr: latest.stderr,
          maxScore: latest.maxScore,
          createdAt: latest.createdAt.toISOString(),
        }
      : null;
    return (
      <div style={accentTheme(accent)}>
        <PythonWorkbench
          key={question?.id ?? "no-question"}
          paperTitle={paper.title}
          question={question}
          closeHref={closeHref}
          attemptId={validAttemptId}
          basePath={BASE_PATH}
          initialCode={draft?.code ?? ""}
          initialStdin={draft?.stdin ?? ""}
          initialUpdatedAt={draft ? draft.meta.updatedAt.toISOString() : null}
          codingQuestions={codingQuestions}
          initialEvaluation={initialEvaluation}
          initialConfirmedScore={initialConfirmedScore}
        />
      </div>
    );
  }

  if (question && paper && paper.subjectCode !== "scratch") {
    return (
      <main
        className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6"
        style={accentTheme(accent)}
      >
        <div className="flex items-center gap-3">
          <Link
            href={closeHref}
            aria-label="关闭并返回题目"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
          >
            <Icon name="chevron-left" size={18} />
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
    ? await scratchDraftRepository.getMeta(user.id, question.id)
    : null;
  const latest =
    question && validAttemptId
      ? await scratchSubmissionRepository.getLatest(
          user.id,
          validAttemptId,
          question.id,
        )
      : null;
  const initialEvaluation: EvaluationView | null = latest
    ? {
        id: latest.id,
        attemptId: latest.attemptId,
        questionId: latest.questionId,
        sizeBytes: latest.sizeBytes,
        sha256: latest.sha256,
        autoScore: latest.autoScore,
        suggestedScore: latest.suggestedScore,
        maxScore: latest.maxScore,
        checks: latest.checks,
        createdAt: latest.createdAt.toISOString(),
      }
    : null;

  return (
    <div style={accentTheme(accent)}>
      <LabWorkbench
        key={question?.id ?? "no-question"}
        paperTitle={paper?.title ?? null}
        question={question}
        closeHref={closeHref}
        hasDraft={Boolean(draft)}
        attemptId={validAttemptId}
        basePath={BASE_PATH}
        codingQuestions={codingQuestions}
        initialEvaluation={initialEvaluation}
        initialConfirmedScore={initialConfirmedScore}
      />
    </div>
  );
}
