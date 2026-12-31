import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth";
import {
  attemptRepository,
  paperRepository,
  questionReportRepository,
  studyRepository,
} from "@/lib/data";
import { toPracticePaper } from "@/lib/view/adapters";
import { groupQuestionReportsByQuestion } from "@/lib/view/question-report";
import { PracticeShell } from "./PracticeShell";

export const dynamic = "force-dynamic";

export default async function PracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; mode?: string }>;
}) {
  const { slug } = await params;
  const { q, mode: modeRaw } = await searchParams;
  const user = await requirePageRole(["learner"], `/practice/${slug}`);
  const mode = modeRaw === "practice" ? "practice" : "exam";
  const paper = await paperRepository.get(slug);
  if (!paper) notFound();

  const view = toPracticePaper(paper, mode);
  const requestedNo = q && /^\d+$/.test(q) ? Number(q) : NaN;
  const matchedIndex = view.questions.findIndex((item) => item.no === requestedNo);
  const initialIndex = matchedIndex >= 0 ? matchedIndex : 0;

  // 续答：同一张卷子未交卷的作答会被复用，刷新不丢进度
  const attempt = await attemptRepository.start(user.id, paper.id, mode);
  const draft = await attemptRepository.getDraft(user.id, attempt.id);
  // 计时只统计页面实际打开的时间，离线/关闭期间不计时
  const durationSec = paper.durationMin * 60;
  const usedSec = Math.min(Math.max(attempt.elapsedSec, 0), durationSec);
  const remainingSec = Math.max(durationSec - usedSec, 0);

  const favorites = (await studyRepository.favoriteIds(user.id)).filter((id) =>
    paper.questions.some((q) => q.id === id),
  );
  const reportRows = await questionReportRepository.listForUserPaper(
    user.id,
    paper.id,
  );
  const initialReports = groupQuestionReportsByQuestion(reportRows);

  return (
    <PracticeShell
      paper={view}
      attemptId={attempt.id}
      initialAnswers={draft}
      initialFavorites={favorites}
      initialReports={initialReports}
      remainingSec={remainingSec}
      initialIndex={initialIndex}
    />
  );
}
