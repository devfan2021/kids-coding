import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { CONTEST_GROUPS, CONTEST_ROUNDS } from "../../config/modules";
import { runCommand } from "./run-command";

const ROOT = process.cwd();

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE_RE = /^[A-Za-z0-9._-]+\.(?:png|jpe?g|gif|webp|svg)$/i;
const QUESTION_TYPES = ["single", "multiple", "judge", "coding"] as const;
export type BankQuestionType = (typeof QUESTION_TYPES)[number];
const DIFFICULTIES = ["easy", "medium", "hard"];

export interface BankOption {
  label: string;
  content: string;
  image: string;
  isCorrect: boolean;
}

export interface BankQuestion {
  no: number;
  section?: string;
  type: BankQuestionType;
  score: number;
  difficulty?: string;
  kpCode?: string;
  stem: string;
  stemHtml: string;
  images?: string[];
  options?: BankOption[];
  answer?: string[];
  analysis?: string;
  analysisHtml?: string;
  status?: string;
  sourceOrder?: number;
  [key: string]: unknown;
}

export interface BankPaper {
  paper: {
    slug: string;
    title: string;
    moduleCode?: string;
    paperKind?: string;
    year?: number;
    month?: number;
    groupCode?: string;
    roundCode?: string;
    setCode?: string;
    totalScore?: number;
    completeness?: {
      status?: string;
      note?: string;
      missingQuestionCount?: number;
      issues?: { section: string; position: string }[];
    };
    [key: string]: unknown;
  };
  questions: BankQuestion[];
}

export interface BankPaperMeta {
  slug: string;
  title: string;
  moduleCode: "exam" | "contest";
  paperKind: "real" | "drill" | "mock";
  year: number;
  month: number;
  groupCode: string;
  roundCode: string;
  setCode: string;
  totalScore: number;
  durationMin: number;
  tags: string[];
  questionCount: number;
  expectedCount: number;
  completeness: string;
  completenessNote: string;
  relPath: string;
}

type BankSource = {
  dir: string;
  moduleCode: "exam" | "contest";
  paperKind: "real" | "drill" | "mock";
};

const BANK_SOURCES: BankSource[] = [
  { dir: "data/papers", moduleCode: "exam", paperKind: "real" },
  { dir: "data/contest/papers", moduleCode: "contest", paperKind: "real" },
  { dir: "data/contest/drill", moduleCode: "contest", paperKind: "drill" },
  { dir: "data/contest/mock", moduleCode: "contest", paperKind: "mock" },
];

export interface BankPaperRecord {
  meta: BankPaperMeta;
  doc: BankPaper;
  absPath: string;
}

function noteOf(doc: BankPaper): string {
  const completeness = doc.paper.completeness;
  if (completeness?.note) return String(completeness.note);
  const issues = completeness?.issues ?? [];
  return issues.map((i) => `${i.section}${i.position}缺失`).join("；");
}

function metaOf(doc: BankPaper, source: BankSource, absPath: string): BankPaperMeta {
  const p = doc.paper;
  const missing = p.completeness?.missingQuestionCount ?? 0;
  return {
    slug: p.slug,
    title: p.title ?? p.slug,
    moduleCode: source.moduleCode,
    paperKind: source.paperKind,
    year: Number(p.year ?? 0),
    month: Number(p.month ?? 0),
    groupCode: String(p.groupCode ?? ""),
    roundCode: String(p.roundCode ?? ""),
    setCode: String(p.setCode ?? ""),
    totalScore: Number(p.totalScore ?? 0),
    durationMin: Number(p.durationMin ?? 0),
    tags: Array.isArray(p.tags) ? p.tags.map((t) => String(t)) : [],
    questionCount: doc.questions.length,
    expectedCount: doc.questions.length + missing,
    completeness: p.completeness?.status ?? "unknown",
    completenessNote: noteOf(doc),
    relPath: relative(ROOT, absPath).split(sep).join("/"),
  };
}

async function readJson(absPath: string): Promise<BankPaper> {
  return JSON.parse(await readFile(absPath, "utf-8")) as BankPaper;
}

/** 扫描全部题库 JSON（考级 + 信息素养 real/drill/mock） */
export async function listBankPapers(): Promise<BankPaperMeta[]> {
  const out: BankPaperMeta[] = [];
  for (const source of BANK_SOURCES) {
    const dir = join(ROOT, source.dir);
    let names: string[] = [];
    try {
      names = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw err;
    }
    for (const name of names) {
      const absPath = join(dir, name);
      try {
        const doc = await readJson(absPath);
        if (!doc?.paper?.slug || !Array.isArray(doc.questions)) continue;
        out.push(metaOf(doc, source, absPath));
      } catch {
        // 不可解析的文件交给校验器处理，列表页跳过，避免整页崩溃
      }
    }
  }
  return out.sort((a, b) => {
    if (a.moduleCode !== b.moduleCode) return a.moduleCode.localeCompare(b.moduleCode);
    if (a.paperKind !== b.paperKind) return a.paperKind.localeCompare(b.paperKind);
    return b.year - a.year || b.month - a.month || a.slug.localeCompare(b.slug);
  });
}

export async function getBankPaper(slug: string): Promise<BankPaperRecord | null> {
  if (!SLUG_RE.test(slug)) return null;
  for (const source of BANK_SOURCES) {
    const absPath = join(ROOT, source.dir, `${slug}.json`);
    try {
      await stat(absPath);
    } catch {
      continue;
    }
    const doc = await readJson(absPath);
    if (doc?.paper?.slug !== slug || !Array.isArray(doc.questions)) return null;
    return { meta: metaOf(doc, source, absPath), doc, absPath };
  }
  return null;
}

export interface QuestionPatchInput {
  type?: string;
  score?: number;
  difficulty?: string;
  kpCode?: string;
  stem?: string;
  stemHtml?: string;
  analysis?: string;
  analysisHtml?: string;
  options?: { content?: string; image?: string; isCorrect?: boolean }[];
}

export class QuestionBankError extends Error {}

function extractImgSrcs(html: string): string[] {
  const out: string[] = [];
  const re = /<img\b[^>]*\bsrc\s*=\s*("([^"]*)"|'([^']*)')/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const src = (m[2] ?? m[3] ?? "").trim();
    if (src) out.push(src);
  }
  return out;
}

function assertImageName(name: string): void {
  if (!IMAGE_RE.test(name) || name.includes("..")) {
    throw new QuestionBankError(`非法图片名：${name}`);
  }
}

function normalizeQuestion(
  existing: BankQuestion,
  patch: QuestionPatchInput,
  options: { allowTypeAndScore: boolean },
): BankQuestion {
  const next: BankQuestion = { ...existing };

  if (patch.stem !== undefined) {
    if (typeof patch.stem !== "string") throw new QuestionBankError("题干文字必须是字符串");
    next.stem = patch.stem;
  }
  if (patch.stemHtml !== undefined) {
    if (typeof patch.stemHtml !== "string") throw new QuestionBankError("题干 HTML 必须是字符串");
    next.stemHtml = patch.stemHtml;
  }
  if (patch.analysis !== undefined) {
    if (typeof patch.analysis !== "string") throw new QuestionBankError("解析文字必须是字符串");
    next.analysis = patch.analysis;
  }
  if (patch.analysisHtml !== undefined) {
    if (typeof patch.analysisHtml !== "string") throw new QuestionBankError("解析 HTML 必须是字符串");
    next.analysisHtml = patch.analysisHtml;
  }
  if (patch.kpCode !== undefined) {
    if (typeof patch.kpCode !== "string") throw new QuestionBankError("知识点编码必须是字符串");
    next.kpCode = patch.kpCode;
  }
  if (patch.difficulty !== undefined) {
    if (!DIFFICULTIES.includes(String(patch.difficulty))) {
      throw new QuestionBankError("难度只能是 easy / medium / hard");
    }
    next.difficulty = String(patch.difficulty);
  }

  if (patch.type !== undefined && patch.type !== existing.type) {
    if (!options.allowTypeAndScore) {
      throw new QuestionBankError("考级卷题型由原卷小节约束，请勿在此修改（题号亦不可改）");
    }
    if (!QUESTION_TYPES.includes(patch.type as BankQuestionType)) {
      throw new QuestionBankError("未知题型");
    }
    next.type = patch.type as BankQuestionType;
  }
  if (patch.score !== undefined && patch.score !== existing.score) {
    if (!options.allowTypeAndScore) {
      throw new QuestionBankError("考级卷分值由原卷小节约束，请勿在此修改");
    }
    if (!Number.isInteger(patch.score) || patch.score < 0) {
      throw new QuestionBankError("分值必须是非负整数");
    }
    next.score = patch.score;
  }

  const type = next.type;
  if (type === "coding") {
    next.options = [];
    next.answer = [];
  } else {
    const rawOptions = patch.options ?? existing.options ?? [];
    if (!Array.isArray(rawOptions)) {
      throw new QuestionBankError("选项必须是数组");
    }
    if (rawOptions.length < 2 || rawOptions.length > 8) {
      throw new QuestionBankError("客观题需要 2–8 个选项");
    }
    const normalized: BankOption[] = rawOptions.map((raw, i) => {
      const label = String.fromCharCode(65 + i);
      const content = String(raw.content ?? "");
      const image = String(raw.image ?? "").trim();
      if (!content.trim() && !image) {
        throw new QuestionBankError(`选项 ${label} 文字与图片不能同时为空`);
      }
      if (image) assertImageName(image);
      return { label, content, image, isCorrect: Boolean(raw.isCorrect) };
    });
    const correctCount = normalized.filter((o) => o.isCorrect).length;
    if ((type === "single" || type === "judge") && correctCount !== 1) {
      throw new QuestionBankError("单选题 / 判断题必须且只能有 1 个正确答案");
    }
    if (type === "multiple" && correctCount < 2) {
      throw new QuestionBankError("多选题至少需要 2 个正确答案");
    }
    next.options = normalized;
    next.answer = normalized.filter((o) => o.isCorrect).map((o) => o.label);
  }

  // 图片清单与引用保持一致：题干 → 选项 → 解析，按出现顺序去重
  const refs: string[] = [
    ...extractImgSrcs(String(next.stemHtml ?? "")),
    ...((next.options ?? []).map((o) => o.image).filter(Boolean) as string[]),
    ...extractImgSrcs(String(next.analysisHtml ?? "")),
  ];
  const seen = new Set<string>();
  const images: string[] = [];
  for (const ref of refs) {
    assertImageName(ref);
    if (seen.has(ref)) {
      throw new QuestionBankError(`图片重复引用：${ref}（校验器要求图片清单不重复）`);
    }
    seen.add(ref);
    images.push(ref);
  }
  next.images = images;

  return next;
}

async function atomicWriteJson(absPath: string, doc: BankPaper): Promise<void> {
  // 保持原文件末尾换行风格，避免无意义的整文件 diff
  const original = await readFile(absPath, "utf-8");
  const suffix = original.endsWith("\n") ? "\n" : "";
  const body = `${JSON.stringify(doc, null, 2)}${suffix}`;
  const tmp = join(dirname(absPath), `.${randomUUID()}.tmp`);
  await writeFile(tmp, body, "utf-8");
  await rename(tmp, absPath);
}

async function backupJson(absPath: string, slug: string, prefix = "question"): Promise<string> {
  const dir = join(ROOT, "backups", "question-json");
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const dest = join(dir, `${prefix}-${slug}-${stamp}.json`);
  const body = await readFile(absPath, "utf-8");
  await writeFile(dest, body, "utf-8");
  return dest;
}

export interface UpdateQuestionResult {
  meta: BankPaperMeta;
  question: BankQuestion;
  backupPath: string;
  relPath: string;
}

/** 写回单题（原子写 + 写入前备份）；题号 no 恒不可改 */
export async function updateQuestion(
  slug: string,
  no: number,
  patch: QuestionPatchInput,
): Promise<UpdateQuestionResult> {
  if (!SLUG_RE.test(slug)) throw new QuestionBankError("非法试卷标识");
  if (!Number.isInteger(no) || no <= 0) throw new QuestionBankError("非法题号");
  const record = await getBankPaper(slug);
  if (!record) throw new QuestionBankError("试卷不存在");
  const index = record.doc.questions.findIndex((q) => q.no === no);
  if (index < 0) throw new QuestionBankError(`第 ${no} 题不存在`);

  const existing = record.doc.questions[index];
  const updated = normalizeQuestion(existing, patch, {
    allowTypeAndScore: record.meta.moduleCode !== "exam",
  });
  // 双重保险：题号必须保持不变
  if (updated.no !== existing.no) throw new QuestionBankError("题号不可修改");
  updated.no = existing.no;

  const backupPath = await backupJson(record.absPath, slug);
  const nextDoc: BankPaper = {
    ...record.doc,
    questions: record.doc.questions.map((q, i) => (i === index ? updated : q)),
  };
  await atomicWriteJson(record.absPath, nextDoc);

  return {
    meta: record.meta,
    question: updated,
    backupPath,
    relPath: record.meta.relPath,
  };
}

/** 校验失败时用备份恢复 JSON */
export async function restoreQuestionBackup(slug: string, backupPath: string): Promise<void> {
  const record = await getBankPaper(slug);
  if (!record) throw new QuestionBankError("试卷不存在，无法恢复备份");
  const body = await readFile(backupPath, "utf-8");
  const tmp = join(dirname(record.absPath), `.restore-${process.pid}-${Date.now()}.tmp`);
  await writeFile(tmp, body, "utf-8");
  await rename(tmp, record.absPath);
}

export interface PaperBasicPatchInput {
  title?: string;
  tags?: string[];
  year?: number;
  month?: number;
  groupCode?: string;
  roundCode?: string;
  setCode?: string;
  durationMin?: number;
}

export interface UpdatePaperBasicResult {
  meta: BankPaperMeta;
  doc: BankPaper;
  backupPath: string;
  relPath: string;
  changed: boolean;
}

const CONTEST_GROUP_CODES = new Set<string>(CONTEST_GROUPS.map((g) => g.code));
const CONTEST_ROUND_CODES = new Set<string>(CONTEST_ROUNDS.map((r) => r.code));

function normalizePaperBasic(
  existing: BankPaper["paper"],
  patch: PaperBasicPatchInput,
  meta: BankPaperMeta,
  paperKind: "real" | "drill" | "mock",
): { next: BankPaper["paper"]; changed: boolean } {
  const isContest = meta.moduleCode === "contest";
  if (
    !isContest &&
    (patch.tags !== undefined ||
      patch.groupCode !== undefined ||
      patch.roundCode !== undefined ||
      patch.setCode !== undefined)
  ) {
    throw new QuestionBankError("考级卷不支持修改标签 / 组别 / 赛程 / 套数");
  }

  const next: BankPaper["paper"] = { ...existing };

  if (patch.title !== undefined) {
    if (typeof patch.title !== "string") throw new QuestionBankError("标题必须是字符串");
    const title = patch.title.trim();
    if (!title) throw new QuestionBankError("标题不能为空");
    next.title = title;
  }

  if (patch.tags !== undefined) {
    if (!Array.isArray(patch.tags)) throw new QuestionBankError("标签必须是字符串数组");
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const raw of patch.tags) {
      if (typeof raw !== "string") throw new QuestionBankError("标签只能包含字符串");
      const tag = raw.trim();
      if (!tag) throw new QuestionBankError("标签不能包含空内容");
      if (seen.has(tag)) throw new QuestionBankError(`标签重复：${tag}`);
      seen.add(tag);
      cleaned.push(tag);
    }
    if ((paperKind === "drill" || paperKind === "mock") && cleaned.length === 0) {
      throw new QuestionBankError("刷题集 / 模拟卷至少需要保留 1 个标签");
    }
    next.tags = cleaned;
  }

  if (patch.year !== undefined) {
    if (!Number.isInteger(patch.year) || patch.year < 0) {
      throw new QuestionBankError("年份必须是非负整数");
    }
    if (meta.moduleCode === "exam" || paperKind !== "drill") {
      if (patch.year <= 0) throw new QuestionBankError("年份必须是正整数");
    }
    next.year = patch.year;
  }

  if (patch.month !== undefined) {
    if (!Number.isInteger(patch.month)) throw new QuestionBankError("月份必须是整数");
    if (isContest) {
      if (patch.month < 0 || patch.month > 12) {
        throw new QuestionBankError("月份必须在 0–12 之间");
      }
    } else if (patch.month < 1 || patch.month > 12) {
      throw new QuestionBankError("月份必须在 1–12 之间");
    }
    next.month = patch.month;
  }

  if (patch.groupCode !== undefined) {
    if (typeof patch.groupCode !== "string") throw new QuestionBankError("组别必须是字符串");
    const group = patch.groupCode.trim();
    if (group && !CONTEST_GROUP_CODES.has(group)) {
      throw new QuestionBankError(`组别取值非法：${group}`);
    }
    if ((paperKind === "real" || paperKind === "mock") && !group) {
      throw new QuestionBankError("真题 / 模拟卷必须选择组别");
    }
    next.groupCode = group;
  }

  if (patch.roundCode !== undefined) {
    if (typeof patch.roundCode !== "string") throw new QuestionBankError("赛程必须是字符串");
    const round = patch.roundCode.trim();
    if (round && !CONTEST_ROUND_CODES.has(round)) {
      throw new QuestionBankError(`赛程取值非法：${round}`);
    }
    if (paperKind === "real" && !round) throw new QuestionBankError("真题必须选择赛程");
    next.roundCode = round;
  }

  if (patch.setCode !== undefined) {
    if (typeof patch.setCode !== "string") throw new QuestionBankError("套数必须是字符串");
    next.setCode = patch.setCode.trim();
  }

  if (patch.durationMin !== undefined) {
    if (!Number.isInteger(patch.durationMin) || patch.durationMin <= 0) {
      throw new QuestionBankError("考试时长必须是正整数");
    }
    next.durationMin = patch.durationMin;
  }

  const keys: (keyof PaperBasicPatchInput)[] = [
    "title",
    "tags",
    "year",
    "month",
    "groupCode",
    "roundCode",
    "setCode",
    "durationMin",
  ];
  const changed = keys.some(
    (key) =>
      patch[key] !== undefined &&
      JSON.stringify(next[key] ?? "") !== JSON.stringify(existing[key] ?? ""),
  );
  return { next, changed };
}

/** 写回试卷基本信息（原子写 + 写入前备份）；白名单字段以外的内容不在此修改 */
export async function updatePaperBasic(
  slug: string,
  patch: PaperBasicPatchInput,
): Promise<UpdatePaperBasicResult> {
  if (!SLUG_RE.test(slug)) throw new QuestionBankError("非法试卷标识");
  const record = await getBankPaper(slug);
  if (!record) throw new QuestionBankError("试卷不存在");

  const { next, changed } = normalizePaperBasic(
    record.doc.paper,
    patch,
    record.meta,
    record.meta.paperKind,
  );
  if (!changed) {
    return {
      meta: record.meta,
      doc: record.doc,
      backupPath: "",
      relPath: record.meta.relPath,
      changed: false,
    };
  }

  const backupPath = await backupJson(record.absPath, slug, "paper");
  const nextDoc: BankPaper = { ...record.doc, paper: next };
  await atomicWriteJson(record.absPath, nextDoc);
  return {
    meta: metaOf(nextDoc, { dir: "", moduleCode: record.meta.moduleCode, paperKind: record.meta.paperKind }, record.absPath),
    doc: nextDoc,
    backupPath,
    relPath: record.meta.relPath,
    changed: true,
  };
}

export interface CommandOutcome {
  ok: boolean;
  output: string;
}

async function runValidate(meta: BankPaperMeta): Promise<CommandOutcome> {
  const args =
    meta.moduleCode === "exam"
      ? ["scripts/validate_exam.py", "--data", "data", "--paper", meta.slug]
      : ["scripts/validate_contest.py", "--data", "data/contest"];
  const result = await runCommand("python3", args, { cwd: ROOT });
  const output = [result.stdout, result.stderr, result.error ?? ""].filter(Boolean).join("\n").trim();
  return { ok: !result.error && result.code === 0, output };
}

export async function validateBankPaper(meta: BankPaperMeta): Promise<CommandOutcome> {
  return runValidate(meta);
}

/** 运行 prisma/seed.ts（tsx），幂等入库；调用前已通过对应校验器 */
export async function reseedDatabase(): Promise<CommandOutcome> {
  const cli = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
  const result = await runCommand(
    process.execPath,
    [cli, "prisma/seed.ts"],
    { cwd: ROOT, timeoutMs: 120_000 },
  );
  const output = [result.stdout, result.stderr, result.error ?? ""].filter(Boolean).join("\n").trim();
  return { ok: !result.error && result.code === 0, output };
}

/** 入库成功后自动本地 commit（push 由维护者决定） */
export async function commitQuestionChange(
  relPath: string,
  slug: string,
  no: number,
): Promise<CommandOutcome> {
  // 无实际差异时不产生空提交
  const unstaged = await runCommand("git", ["diff", "--quiet", "--", relPath], { cwd: ROOT });
  const staged = await runCommand("git", ["diff", "--cached", "--quiet", "--", relPath], { cwd: ROOT });
  if (unstaged.code === 0 && staged.code === 0) {
    return { ok: true, output: "内容无变化，无需提交" };
  }
  const add = await runCommand("git", ["add", "--", relPath], { cwd: ROOT });
  if (add.code !== 0) {
    return { ok: false, output: (add.stderr || add.stdout || "git add 失败").trim() };
  }
  const commit = await runCommand(
    "git",
    ["commit", "-m", `fix(question): 修正 ${slug} 第 ${no} 题`],
    { cwd: ROOT },
  );
  const output = [commit.stdout, commit.stderr].filter(Boolean).join("\n").trim();
  if (commit.code === 0) return { ok: true, output };
  if (
    output.includes("nothing to commit") ||
    output.includes("no changes added to commit") ||
    output.includes("无文件要提交")
  ) {
    return { ok: true, output: "内容无变化，无需提交" };
  }
  return { ok: false, output: output || "git commit 失败" };
}

/** 试卷基本信息入库成功后自动本地 commit */
export async function commitPaperChange(relPath: string, slug: string): Promise<CommandOutcome> {
  const unstaged = await runCommand("git", ["diff", "--quiet", "--", relPath], { cwd: ROOT });
  const staged = await runCommand("git", ["diff", "--cached", "--quiet", "--", relPath], { cwd: ROOT });
  if (unstaged.code === 0 && staged.code === 0) {
    return { ok: true, output: "内容无变化，无需提交" };
  }
  const add = await runCommand("git", ["add", "--", relPath], { cwd: ROOT });
  if (add.code !== 0) {
    return { ok: false, output: (add.stderr || add.stdout || "git add 失败").trim() };
  }
  const commit = await runCommand(
    "git",
    ["commit", "-m", `fix(paper): 更新 ${slug} 基本信息`],
    { cwd: ROOT },
  );
  const output = [commit.stdout, commit.stderr].filter(Boolean).join("\n").trim();
  if (commit.code === 0) return { ok: true, output };
  if (
    output.includes("nothing to commit") ||
    output.includes("no changes added to commit") ||
    output.includes("无文件要提交")
  ) {
    return { ok: true, output: "内容无变化，无需提交" };
  }
  return { ok: false, output: output || "git commit 失败" };
}
