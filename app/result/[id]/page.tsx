import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth";
import { Blocks } from "@/components/Blocks";
import { CodingScoreForm } from "@/components/CodingScoreForm";
import { Icon } from "@/components/Icon";
import { QuestionReportButton } from "@/components/QuestionReportButton";
import { BASE_PATH } from "@/lib/base-path";
import {
  attemptRepository,
  paperRepository,
  pythonSubmissionRepository,
  questionReportRepository,
  scratchSubmissionRepository,
} from "@/lib/data";
import { formatDuration } from "@/lib/domain/format";
import { codingEditorName } from "@/lib/domain/python";
import {
  buildTypeStats,
  toResultQuestions,
  type ResultSubmissionInput,
} from "@/lib/view/adapters";
import { accentTheme, paperAccent } from "@/lib/view/theme";
import { groupQuestionReportsByQuestion } from "@/lib/view/question-report";
import { ResultToolbar } from "./ResultToolbar";

export const dynamic = "force-dynamic";

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageRole(["learner"], `/result/${id}`);
  const attempt = await attemptRepository.get(user.id, id);
  if (!attempt) notFound();

  const paper = await paperRepository.get(attempt.paperId);
  if (!paper) notFound();

  const rows = await attemptRepository.answersOf(user.id, id);
  const map = Object.fromEntries(rows.map((r) => [r.questionId, r]));
  const submissions = await scratchSubmissionRepository.listForAttempt(user.id, id);
  const submissionMap: Record<string, ResultSubmissionInput> = {};
  for (const s of submissions) {
    if (submissionMap[s.questionId]) continue;
    submissionMap[s.questionId] = {
      id: s.id,
      autoScore: s.autoScore,
      suggestedScore: s.suggestedScore,
      maxScore: s.maxScore,
      checks: s.checks,
      createdAt: s.createdAt,
    };
  }
  const pythonSubmissions = await pythonSubmissionRepository.listForAttempt(user.id, id);
  const pythonSubmissionMap: Record<string, {
    id: string;
    sizeBytes: number;
    stdin: string;
    stdout: string;
    stderr: string;
    maxScore: number;
    createdAt: Date;
  }> = {};
  for (const s of pythonSubmissions) {
    if (pythonSubmissionMap[s.questionId]) continue;
    pythonSubmissionMap[s.questionId] = {
      id: s.id,
      sizeBytes: s.sizeBytes,
      stdin: s.stdin,
      stdout: s.stdout,
      stderr: s.stderr,
      maxScore: s.maxScore,
      createdAt: s.createdAt,
    };
  }
  const reportRows = await questionReportRepository.listForUserPaper(user.id, paper.id);
  const reportsByQuestion = groupQuestionReportsByQuestion(reportRows);
  const questions = toResultQuestions(
    paper,
    map,
    submissionMap,
    pythonSubmissionMap,
    attempt.snapshot,
  );
  const typeStats = buildTypeStats(questions);

  const objective = questions.filter((q) => q.objective);
  const codingQuestions = questions.filter((q) => !q.objective);
  const codingScored = codingQuestions.filter((q) => q.status === "scored").length;
  const pendingCoding = questions.filter((q) => q.status === "pending");
  const maxScore = questions.reduce((s, q) => s + q.score, 0);
  const paperUpdatedAfterSubmit =
    Boolean(attempt.paperSnapshotKey) &&
    Boolean(paper.contentHash) &&
    attempt.paperSnapshotKey !== paper.contentHash;
  const accuracy = objective.length
    ? Math.round((attempt.correctCount / objective.length) * 100)
    : 0;
  const backHref =
    paper.moduleCode === "contest"
      ? paper.paperKind === "drill"
        ? "/contest/drill"
        : paper.paperKind === "mock"
          ? "/contest/mock"
          : "/contest/papers"
      : `/papers?board=${paper.boardCode}&subject=${paper.subjectCode}&level=${paper.level}`;
  const missing = Math.max(paper.expectedCount - paper.questionCount, 0);
  const scoreRatio = maxScore > 0 ? attempt.score / maxScore : 0;
  const scoreTone =
    scoreRatio >= 0.8 ? "text-good" : scoreRatio >= 0.6 ? "text-warn" : "text-rose-500";
  const accuracyTone = accuracyTextTone(accuracy);

  return (
    <main
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-6"
      style={accentTheme(
        paperAccent(paper.moduleCode, paper.boardCode, paper.subjectCode),
      )}
    >
      <div className="flex items-center gap-3">
        <Link
          href={backHref}
          aria-label="返回列表"
          className="no-print flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-medium">
            {attempt.mode === "practice" ? "练习结果" : "考试结果"}
          </h1>
          <p className="truncate text-xs text-muted">{paper.title}</p>
        </div>
        <ResultToolbar />
      </div>

      {paperUpdatedAfterSubmit && (
        <p className="mt-3 rounded-lg border border-warn/40 bg-warn/5 px-3 py-2 text-xs text-warn">
          题库已在交卷后更新，本卷成绩按交卷时的判定保留，不重算。
        </p>
      )}

      <section className="mt-4 rounded-2xl border border-line bg-white p-5">
        <div className="flex items-end gap-2">
          <span className={`text-3xl font-semibold tabular-nums ${scoreTone}`}>
            {attempt.score}
          </span>
          <span className="pb-1 text-sm text-muted">/ {maxScore} 分</span>
        </div>
        <div className="mt-4 grid grid-cols-3 divide-x divide-line text-center">
          <Stat label="正确率" value={`${accuracy}%`} valueClass={accuracyTone} />
          <Stat
            label="正确题数"
            value={`${attempt.correctCount}/${objective.length}`}
            valueClass="text-good"
          />
          <Stat label="用时" value={formatDuration(attempt.elapsedSec)} />
        </div>
        {pendingCoding.length > 0 && (
          <p className="mt-4 rounded-lg bg-page px-3 py-2 text-xs leading-5 text-muted">
            还有 {pendingCoding.length} 道编程题待评分，在下方对应题目按评分标准给自己打分，记录后总分自动更新。
          </p>
        )}
      </section>

      {(typeStats.length > 0 || codingQuestions.length > 0) && (
        <section className="mt-4 rounded-2xl border border-line bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">题型统计</h2>
            <span className="text-[11px] text-muted">按逐题结果汇总</span>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {typeStats.map((stat) => (
              <div
                key={stat.type}
                className="rounded-xl border border-line bg-page/60 p-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium">{stat.typeLabel}</span>
                  <span
                    className={`text-sm font-semibold tabular-nums ${accuracyTextTone(stat.accuracy)}`}
                  >
                    {stat.accuracy}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                  <div
                    className={`h-full rounded-full ${accuracyBarTone(stat.accuracy)}`}
                    style={{ width: `${stat.accuracy}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] leading-5 text-muted">
                  正确 {stat.correct} / {stat.total} 题
                  {stat.wrong > 0 ? ` · 错 ${stat.wrong} 题` : " · 全对"}
                </p>
                {stat.wrongNos.length > 0 && (
                  <p className="text-[11px] leading-5 text-muted">
                    错题：
                    {stat.wrongNos.map((no, i) => (
                      <span key={no}>
                        {i > 0 ? "、" : ""}
                        <a href={`#q-${no}`} className="text-rose-500 underline-offset-2 hover:underline">
                          第 {no} 题
                        </a>
                      </span>
                    ))}
                  </p>
                )}
              </div>
            ))}
            {codingQuestions.length > 0 && (
              <div className="rounded-xl border border-line bg-page/60 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium">编程题</span>
                  <span className="text-sm font-semibold tabular-nums text-brand">
                    {codingScored}/{codingQuestions.length}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{
                      width: `${codingQuestions.length ? Math.round((codingScored / codingQuestions.length) * 100) : 0}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-[11px] leading-5 text-muted">
                  已自评 {codingScored} 题 · 待评分 {codingQuestions.length - codingScored} 题
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {paper.completeness === "incomplete" && (
        <p className="mt-3 rounded-lg border border-warn/40 bg-warn/5 px-3 py-2 text-xs text-warn">
          本卷缺 {missing} 题，得分仅代表已收录题目。
        </p>
      )}

      <div className="mt-5 flex items-center justify-between">
        <h2 className="text-sm font-medium">逐题解析</h2>
        <Link
          href={`/practice/${paper.id}${
            attempt.mode === "practice" ? "?mode=practice" : ""
          }`}
          prefetch={false}
          className="no-print text-xs text-brand"
        >
          {attempt.mode === "practice" ? "再练一次" : "再考一次"}
        </Link>
      </div>

      <section className="mt-3 space-y-3">
        {questions.map((q) => (
          <article
            key={q.id}
            id={`q-${q.no}`}
            className="scroll-mt-4 rounded-xl border border-line bg-white p-4"
          >
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-muted">第 {q.no} 题</span>
              <span className="rounded bg-page px-1.5 py-0.5 text-muted">{q.typeLabel}</span>
              <span
                className={
                  q.status === "correct"
                    ? "text-good"
                    : q.status === "wrong"
                      ? "font-medium text-rose-500"
                      : q.status === "scored"
                        ? "text-brand"
                        : "text-muted"
                }
              >
                <span className="inline-flex items-center gap-1">
                  {q.status === "correct" && <Icon name="check-circle" size={13} />}
                  {q.status === "wrong" && <Icon name="x-circle" size={13} />}
                  {q.status === "correct"
                    ? "正确"
                    : q.status === "wrong"
                      ? "错误"
                      : q.status === "unknown"
                        ? "未提供答案"
                        : q.status === "scored"
                          ? `已评 ${q.manualScore}/${q.score} 分`
                          : q.submission || q.pythonSubmission
                            ? "待确认"
                            : "待自评"}
                </span>
              </span>
              <span className="ml-auto">
                <QuestionReportButton
                  paperId={paper.id}
                  questionId={q.id}
                  questionNo={q.no}
                  source="result"
                  attemptId={attempt.id}
                  initialReports={reportsByQuestion[q.id] ?? []}
                />
              </span>
            </div>

            <Blocks blocks={q.blocks} className="mt-2" />

            {q.objective ? (
              <div className="mt-3 space-y-1 rounded-lg bg-page px-3 py-2 text-xs leading-5">
                <p>
                  <span className="text-muted">我的答案：</span>
                  {q.userAnswer.length ? q.userAnswer.join("、") : "未作答"}
                </p>
                <p>
                  <span className="text-muted">正确答案：</span>
                  {q.status === "unknown"
                    ? "原卷未提供答案"
                    : q.correctAnswer.length
                      ? q.correctAnswer.join("、")
                      : "见解析"}
                </p>
              </div>
            ) : (
              <>
                <Link
                  href={`/lab?paper=${paper.id}&no=${q.no}&attempt=${attempt.id}&from=result${
                    attempt.mode === "practice" ? "&mode=practice" : ""
                  }`}
                  className="no-print mt-3 flex h-11 items-center justify-center rounded-lg border border-brand/40 bg-brand/5 text-sm font-medium text-brand"
                >
                  在 {codingEditorName(paper.subjectCode)}里试做
                </Link>
                {paper.subjectCode === "python" && q.pythonSubmission && (
                  <div className="mt-3 rounded-lg border border-brand/20 bg-brand-soft/40 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-brand">
                        最近一条代码提交快照
                      </span>
                      <span className="text-[11px] text-muted">
                        提交于 {q.pythonSubmission.submittedAtLabel}
                      </span>
                    </div>
                    {q.pythonSubmission.stdout && (
                      <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-[11px] leading-5 text-ink">
                        {q.pythonSubmission.stdout}
                      </pre>
                    )}
                    {q.pythonSubmission.stderr && (
                      <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-[11px] leading-5 text-rose-600">
                        {q.pythonSubmission.stderr}
                      </pre>
                    )}
                    {!q.pythonSubmission.stdout && !q.pythonSubmission.stderr && (
                      <p className="mt-1 text-[11px] text-muted">
                        提交时没有保存运行输出。
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={`${BASE_PATH}/api/python/submission-files/${q.pythonSubmission.id}`}
                        download
                        className="text-xs font-medium text-brand underline-offset-2 hover:underline"
                      >
                        下载提交的 .py
                      </a>
                      <span className="text-[11px] text-muted">
                        {(q.pythonSubmission.sizeBytes / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  </div>
                )}
                {q.submission && (
                  <div className="mt-3 rounded-lg border border-brand/20 bg-brand-soft/40 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-brand">
                        自动检查建议 {q.submission.suggestedScore}/{q.submission.maxScore} 分
                      </span>
                      <span className="text-[11px] text-muted">
                        提交于 {q.submission.submittedAtLabel}
                        {q.submission.autoScore !== q.submission.suggestedScore
                          ? ` · 自动分 ${q.submission.autoScore}`
                          : ""}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1 text-[11px] leading-5">
                      {q.submission.checks.map((c) => (
                        <li key={c.id} className="flex gap-2">
                          <span className={c.passed ? "text-good" : "text-rose-500"}>
                            <Icon name={c.passed ? "check-circle" : "x-circle"} size={14} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={c.passed ? "text-ink" : "text-muted"}>
                              {c.label}（{c.points} 分）
                            </span>
                            <span className="ml-1 text-muted">· {c.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[11px] leading-5 text-muted">
                      自动检查仅依据积木结构给出建议，请在下方确认分数或按评分标准调整。
                    </p>
                  </div>
                )}
                <div className="no-print">
                  <CodingScoreForm
                    attemptId={attempt.id}
                    questionId={q.id}
                    maxScore={q.score}
                    current={q.manualScore}
                    suggestedScore={
                      paper.subjectCode === "python"
                        ? null
                        : (q.submission?.suggestedScore ?? null)
                    }
                  />
                </div>
              </>
            )}

            {q.analysisBlocks.length > 0 && (
              <details className="mt-2" open={!q.objective}>
                <summary className="cursor-pointer text-xs text-muted">
                  {q.objective ? "查看解析" : "评分标准"}
                </summary>
                <Blocks blocks={q.analysisBlocks} className="mt-2" />
              </details>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}

function accuracyTextTone(accuracy: number): string {
  return accuracy >= 80 ? "text-good" : accuracy >= 60 ? "text-warn" : "text-rose-500";
}

function accuracyBarTone(accuracy: number): string {
  return accuracy >= 80 ? "bg-good" : accuracy >= 60 ? "bg-warn" : "bg-rose-500";
}

function Stat({
  label,
  value,
  valueClass = "",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="px-2">
      <p className={`text-[13px] font-medium tabular-nums ${valueClass}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-muted">{label}</p>
    </div>
  );
}
