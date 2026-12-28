import { notFound } from "next/navigation";
import { CURRENT_USER } from "@/lib/auth";
import { attemptRepository, paperRepository, studyRepository } from "@/lib/data";
import { toPracticePaper } from "@/lib/view/adapters";
import { PracticeShell } from "./PracticeShell";

export const dynamic = "force-dynamic";

export default async function PracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { slug } = await params;
  const { q } = await searchParams;
  const paper = await paperRepository.get(slug);
  if (!paper) notFound();

  const view = toPracticePaper(paper);
  const requestedNo = q && /^\d+$/.test(q) ? Number(q) : NaN;
  const matchedIndex = view.questions.findIndex((item) => item.no === requestedNo);
  const initialIndex = matchedIndex >= 0 ? matchedIndex : 0;

  // 续答：同一张卷子未交卷的作答会被复用，刷新不丢进度
  const attempt = await attemptRepository.start(CURRENT_USER.id, paper.id, "exam");
  const draft = await attemptRepository.getDraft(attempt.id);
  const usedSec = Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000);
  const remainingSec = Math.max(paper.durationMin * 60 - usedSec, 0);

  const favorites = (await studyRepository.favoriteIds(CURRENT_USER.id)).filter((id) =>
    paper.questions.some((q) => q.id === id),
  );

  return (
    <PracticeShell
      paper={view}
      attemptId={attempt.id}
      initialAnswers={draft}
      initialFavorites={favorites}
      remainingSec={remainingSec}
      initialIndex={initialIndex}
    />
  );
}
