import { prisma, parseImages, parseTags } from "./shared";
import type {
  PaperFilter,
  PaperRepository,
} from "./repository";
import type {
  CompletenessStatus,
  Difficulty,
  Paper,
  PaperMeta,
  Question,
  QuestionType,
} from "@/lib/domain/types";

export const paperRepository: PaperRepository = {
  async list(filter: PaperFilter): Promise<PaperMeta[]> {
    const rows = await prisma.paper.findMany({
      where: {
        status: "published",
        ...(filter.moduleCode ? { moduleCode: filter.moduleCode } : {}),
        ...(filter.paperKind ? { paperKind: filter.paperKind } : {}),
        ...(filter.boardCode ? { boardCode: filter.boardCode } : {}),
        ...(filter.subjectCode ? { subjectCode: filter.subjectCode } : {}),
        ...(filter.level ? { level: filter.level } : {}),
        ...(filter.year ? { year: filter.year } : {}),
        ...(filter.groupCode ? { groupCode: filter.groupCode } : {}),
        ...(filter.roundCode ? { roundCode: filter.roundCode } : {}),
      },
      include: { _count: { select: { questions: true, attempts: true } } },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });
    return rows.map((r) => ({
      id: r.id,
      moduleCode: r.moduleCode,
      paperKind: r.paperKind as Paper["paperKind"],
      tags: parseTags(r.tags),
      boardCode: r.boardCode,
      subjectCode: r.subjectCode,
      level: r.level,
      year: r.year,
      month: r.month,
      groupCode: r.groupCode,
      roundCode: r.roundCode,
      setCode: r.setCode,
      title: r.title,
      durationMin: r.durationMin,
      totalScore: r.totalScore,
      expectedCount: r.expectedCount,
      completeness: r.completeness as CompletenessStatus,
      completenessNote: r.completenessNote,
      questionCount: r._count.questions,
      attemptCount: r._count.attempts,
    }));
  },

  async get(id: string): Promise<Paper | null> {
    const row = await prisma.paper.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: { no: "asc" },
          include: { question: { include: { options: true } } },
        },
      },
    });
    if (!row) return null;

    const questions: Question[] = row.questions.map((link) => {
      const q = link.question;
      return {
        id: q.id,
        no: link.no,
        type: q.type as QuestionType,
        score: link.score,
        difficulty: q.difficulty as Difficulty,
        stem: q.stem,
        stemHtml: q.stemHtml,
        images: parseImages(q.images),
        analysis: q.analysis,
        analysisHtml: q.analysisHtml,
        kpCode: q.kpCode,
        options: [...q.options]
          .sort((a, b) => a.label.localeCompare(b.label))
          .map((o) => ({
            label: o.label,
            content: o.content,
            image: o.image,
            isCorrect: o.isCorrect,
          })),
      };
    });

    return {
      id: row.id,
      moduleCode: row.moduleCode,
      paperKind: row.paperKind as Paper["paperKind"],
      tags: parseTags(row.tags),
      boardCode: row.boardCode,
      subjectCode: row.subjectCode,
      level: row.level,
      year: row.year,
      month: row.month,
      groupCode: row.groupCode,
      roundCode: row.roundCode,
      setCode: row.setCode,
      title: row.title,
      durationMin: row.durationMin,
      totalScore: row.totalScore,
      expectedCount: row.expectedCount,
      completeness: row.completeness as CompletenessStatus,
      completenessNote: row.completenessNote,
      contentHash: row.contentHash,
      questionCount: questions.length,
      attemptCount: 0,
      questions,
    };
  },
};
