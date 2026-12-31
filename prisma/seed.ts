/**
 * 题库入库：data/papers/*.json -> SQLite
 * 幂等：卷 id 用 slug，题目 id 用 `<slug>-q<no>`，重复执行不会产生新数据。
 * 运行：npm run db:seed
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { computePaperContentHash } from "../lib/domain/paper-hash";

const prisma = new PrismaClient();
const PAPERS_DIR = join(process.cwd(), "data", "papers");
const CONTEST_DIR = join(process.cwd(), "data", "contest");
const CONTEST_PAPERS_DIR = join(CONTEST_DIR, "papers");
const CONTEST_DRILL_DIR = join(CONTEST_DIR, "drill");
const CONTEST_MOCK_DIR = join(CONTEST_DIR, "mock");

type JsonOption = { label: string; content?: string; image?: string; isCorrect?: boolean };
type JsonQuestion = {
  no: number;
  type: string;
  score: number;
  difficulty?: string;
  kpCode?: string;
  stem: string;
  stemHtml?: string;
  images?: string[];
  options?: JsonOption[];
  analysis?: string;
  analysisHtml?: string;
};
type JsonPaper = {
  paper: {
    slug: string;
    moduleCode?: string;
    paperKind?: string;
    tags?: string[];
    boardCode: string;
    subjectCode: string;
    level: number;
    year: number;
    month: number;
    groupCode?: string;
    roundCode?: string;
    setCode?: string;
    title: string;
    durationMin?: number;
    totalScore?: number;
    source?: string;
    completeness?: {
      status?: string;
      missingQuestionCount?: number;
      note?: string;
      issues?: { section: string; position: string }[];
    };
  };
  questions: JsonQuestion[];
};

async function seedUser() {
  return prisma.user.upsert({
    where: { id: "local" },
    update: {},
    create: { id: "local", nickname: "本机用户", role: "learner" },
  });
}

async function importPaper(
  json: JsonPaper,
  defaultModuleCode: string,
  defaultPaperKind = "real",
) {
  const p = json.paper;
  const moduleCode = p.moduleCode ?? defaultModuleCode;
  const paperKind = p.paperKind ?? defaultPaperKind;
  const tags = Array.from(
    new Set(
      (Array.isArray(p.tags) ? p.tags : [])
        .map((tag) => String(tag).trim())
        .filter(Boolean),
    ),
  );
  const groupCode = p.groupCode ?? "";
  const roundCode = p.roundCode ?? "";
  const setCode = p.setCode ?? "";
  const issues = p.completeness?.issues ?? [];
  const note = p.completeness?.note ?? issues.map((i) => `${i.section}${i.position}缺失`).join("；");
  const contentHash = computePaperContentHash(
    json.questions.map((q) => ({
      id: `${p.slug}-q${String(q.no).padStart(2, "0")}`,
      stem: q.stem ?? "",
      score: q.score,
      analysis: q.analysis ?? "",
      options: (q.options ?? []).map((o) => ({
        label: o.label,
        content: o.content ?? "",
        image: o.image ?? "",
        isCorrect: Boolean(o.isCorrect),
      })),
    })),
  );

  await prisma.paper.upsert({
    where: { id: p.slug },
    update: {
      moduleCode,
      paperKind,
      tags: JSON.stringify(tags),
      boardCode: p.boardCode,
      subjectCode: p.subjectCode,
      level: p.level,
      year: p.year ?? 0,
      month: p.month ?? 0,
      groupCode,
      roundCode,
      setCode,
      title: p.title,
      durationMin: p.durationMin ?? 60,
      totalScore: p.totalScore ?? 0,
      source: p.source ?? "official",
      expectedCount: json.questions.length + (p.completeness?.missingQuestionCount ?? 0),
      completeness: p.completeness?.status ?? "unknown",
      completenessNote: note,
      contentHash,
    },
    create: {
      id: p.slug,
      moduleCode,
      paperKind,
      tags: JSON.stringify(tags),
      boardCode: p.boardCode,
      subjectCode: p.subjectCode,
      level: p.level,
      year: p.year ?? 0,
      month: p.month ?? 0,
      groupCode,
      roundCode,
      setCode,
      title: p.title,
      durationMin: p.durationMin ?? 60,
      totalScore: p.totalScore ?? 0,
      source: p.source ?? "official",
      status: "published",
      expectedCount: json.questions.length + (p.completeness?.missingQuestionCount ?? 0),
      completeness: p.completeness?.status ?? "unknown",
      completenessNote: note,
      contentHash,
    },
  });

  for (const q of json.questions) {
    const qid = `${p.slug}-q${String(q.no).padStart(2, "0")}`;
    const data = {
      type: q.type,
      difficulty: q.difficulty ?? "medium",
      stem: q.stem ?? "",
      stemHtml: q.stemHtml ?? "",
      images: JSON.stringify(q.images ?? []),
      analysis: q.analysis ?? "",
      analysisHtml: q.analysisHtml ?? "",
      kpCode: q.kpCode ?? "",
      status: "verified",
    };
    await prisma.question.upsert({
      where: { id: qid },
      update: data,
      create: { id: qid, ...data },
    });

    // 选项整体替换，避免旧选项残留
    await prisma.questionOption.deleteMany({ where: { questionId: qid } });
    for (const [i, o] of (q.options ?? []).entries()) {
      await prisma.questionOption.create({
        data: {
          id: `${qid}-${o.label || i}`,
          questionId: qid,
          label: o.label,
          content: o.content ?? "",
          image: o.image ?? "",
          isCorrect: Boolean(o.isCorrect),
        },
      });
    }

    await prisma.paperQuestion.upsert({
      where: { paperId_questionId: { paperId: p.slug, questionId: qid } },
      update: { no: q.no, score: q.score },
      create: { paperId: p.slug, questionId: qid, no: q.no, score: q.score },
    });
  }

  // 清理 JSON 中已不存在的题目（保留有作答记录的，避免丢历史）
  const keepNos = new Set(json.questions.map((q) => q.no));
  const existing = await prisma.paperQuestion.findMany({ where: { paperId: p.slug } });
  for (const link of existing) {
    if (keepNos.has(link.no)) continue;
    const used = await prisma.attemptAnswer.count({ where: { questionId: link.questionId } });
    await prisma.paperQuestion.delete({ where: { paperId_questionId: link } });
    if (!used) await prisma.question.delete({ where: { id: link.questionId } });
  }
}

async function importDir(dir: string, defaultModuleCode: string, defaultPaperKind = "real") {
  if (!existsSync(dir)) return;
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  if (!files.length) {
    console.log(`${dir} 下没有题库 JSON`);
    return;
  }
  for (const f of files) {
    const json = JSON.parse(readFileSync(join(dir, f), "utf-8")) as JsonPaper;
    await importPaper(json, defaultModuleCode, defaultPaperKind);
    const kind = json.paper.paperKind ?? defaultPaperKind;
    console.log(
      `导入 [${defaultModuleCode}/${kind}] ${json.paper.title} · ${json.questions.length} 题 · ${json.paper.completeness?.status ?? "unknown"}`,
    );
  }
}

async function main() {
  await seedUser();
  await importDir(PAPERS_DIR, "exam", "real");
  await importDir(CONTEST_PAPERS_DIR, "contest", "real");
  await importDir(CONTEST_DRILL_DIR, "contest", "drill");
  await importDir(CONTEST_MOCK_DIR, "contest", "mock");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
