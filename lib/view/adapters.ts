import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DIFFICULTY_LABEL,
  TYPE_LABEL,
  formatYearMonth,
  levelLabel,
} from "@/lib/domain/format";
import { isObjective } from "@/lib/domain/scoring";
import type { ScratchSubmissionCheck } from "@/lib/domain/scratch-grading";
import { BASE_PATH } from "@/lib/base-path";
import type { Paper, PaperMeta, Question, StudyItem } from "@/lib/domain/types";

/* ---------------- 视图模型：组件只认识这一层 ---------------- */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "image"; src: string }
  | { kind: "code"; text: string };
export type Block = { inlines: Inline[] };

export type OptionDensity = "inline" | "responsive" | "responsive-wide" | "full";

export interface OptionView {
  label: string;
  blocks: Block[];
  /** 选项布局密度：inline 全屏两列；responsive 平板起两列；responsive-wide 更宽屏起两列；full 单列 */
  density: OptionDensity;
}

export interface QuestionView {
  id: string;
  no: number;
  type: Question["type"];
  typeLabel: string;
  difficultyLabel: string;
  score: number;
  blocks: Block[];
  options: OptionView[];
  objective: boolean;
}

/** /lab 题目抽屉使用的视图模型：只含题干与配图，不含选项、答案、解析 */
export interface LabQuestionView {
  id: string;
  no: number;
  typeLabel: string;
  score: number;
  blocks: Block[];
}

export interface PracticePaperView {
  id: string;
  boardCode: string;
  subjectCode: string;
  level: number;
  title: string;
  yearMonth: string;
  levelLabel: string;
  durationMin: number;
  totalScore: number;
  questionCount: number;
  completeness: PaperMeta["completeness"];
  missingCount: number;
  completenessNote: string;
  questions: QuestionView[];
}

export interface PaperCardView {
  id: string;
  href: string;
  title: string;
  year: number;
  month: number;
  levelLabel: string;
  questionCount: number;
  expectedCount: number;
  completeness: PaperMeta["completeness"];
  missingCount: number;
  completenessNote: string;
}

export interface SubmissionView {
  id: string;
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checks: ScratchSubmissionCheck[];
  submittedAtLabel: string;
}

export interface ResultSubmissionInput {
  id: string;
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checks: ScratchSubmissionCheck[];
  createdAt: Date;
}

export interface ResultPythonSubmissionInput {
  id: string;
  sizeBytes: number;
  stdin: string;
  stdout: string;
  stderr: string;
  maxScore: number;
  createdAt: Date;
}

export interface PythonSubmissionView {
  id: string;
  sizeBytes: number;
  stdin: string;
  stdout: string;
  stderr: string;
  maxScore: number;
  submittedAtLabel: string;
}

export interface ResultAnswerView extends QuestionView {
  userAnswer: string[];
  correctAnswer: string[];
  /** scored 仅用于编程题：已人工评分 */
  status: "correct" | "wrong" | "pending" | "scored";
  manualScore: number | null;
  submission: SubmissionView | null;
  pythonSubmission: PythonSubmissionView | null;
  analysisBlocks: Block[];
  analysisText: string;
}

/* ---------------- HTML -> 结构化块 ---------------- */

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

function unescapeHtml(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m).trim();
}

/** 按 <p> 与 <pre> 切分：代码块必须单独成块，不能和正文混在一起丢换行 */
function splitFragments(html: string): { code: boolean; html: string }[] {
  const re = /<pre[^>]*>([\s\S]*?)<\/pre>|<p[^>]*>([\s\S]*?)<\/p>/g;
  const out: { code: boolean; html: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    out.push(m[1] !== undefined ? { code: true, html: m[1] } : { code: false, html: m[2] });
  }
  if (!out.length && html.trim()) out.push({ code: false, html });
  return out;
}

/** 代码块内只保留文本，标签一律去掉（防止 <code> 之类残留） */
function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/<br\s*\/?>/gi, "\n");
}

function toBlock(fragment: string, mediaBase: string): Block | null {
  const inlines: Inline[] = [];
  const img = /<img[^>]*src="([^"]+)"[^>]*>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = img.exec(fragment))) {
    const text = unescapeHtml(fragment.slice(last, m.index));
    if (text) inlines.push({ kind: "text", text });
    const file = m[1].startsWith("http") ? m[1] : `${mediaBase}/${m[1]}`;
    inlines.push({ kind: "image", src: file });
    last = m.index + m[0].length;
  }
  const tail = unescapeHtml(fragment.slice(last));
  if (tail) inlines.push({ kind: "text", text: tail });
  return inlines.length ? { inlines } : null;
}

/** 代码块：保留原始换行与缩进，只做实体反转义 */
function toCodeBlock(inner: string): Block | null {
  const text = stripTags(inner)
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .trimEnd();
  return text.trim() ? { inlines: [{ kind: "code", text }] } : null;
}

export function htmlToBlocks(html: string, mediaBase: string): Block[] {
  if (!html) return [];
  return splitFragments(html)
    .map((f) => (f.code ? toCodeBlock(f.html) : toBlock(f.html, mediaBase)))
    .filter((b): b is Block => Boolean(b));
}

/* ---------------- 适配函数 ---------------- */

const imageDimensionCache = new Map<string, { width: number; height: number } | null>();

function readImageDimension(paperId: string, file: string): { width: number; height: number } | null {
  const path = join(process.cwd(), "data", "media", paperId, file);
  if (imageDimensionCache.has(path)) return imageDimensionCache.get(path) ?? null;
  let size: { width: number; height: number } | null = null;
  try {
    const buf = readFileSync(path);
    if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      size = { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    } else if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i += 1; continue; }
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0xd9) { i += 2; continue; }
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          size = { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
          break;
        }
        i += 2 + len;
      }
    }
  } catch {
    size = null;
  }
  imageDimensionCache.set(path, size);
  return size;
}

/** 估算文本视觉宽度：中文按 2 个字符宽算，用于判断选项能否两列并排 */
function visualWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1;
  return w;
}

function optionDensity(
  o: { content: string; image: string },
  paperId: string,
): OptionDensity {
  const text = (o.content ?? "").trim();
  if (o.image && text) return "full";
  if (!o.image) {
    const w = visualWidth(text);
    if (w === 0) return "full";
    // 阈值按视觉宽度估：22 约等于 176px，两个并排仍有余量；34 以内等宽屏也能两列
    if (w <= 22) return "inline";
    if (w <= 34) return "responsive";
    return "full";
  }
  const dim = readImageDimension(paperId, o.image);
  if (!dim) return "full";
  const maxSide = Math.max(dim.width, dim.height);
  if (maxSide <= 120) return "inline";
  if (maxSide <= 240) return "responsive";
  if (maxSide <= 320) return "responsive-wide";
  return "full";
}

function questionView(q: Question, mediaBase: string, paperId: string): QuestionView {
  return {
    id: q.id,
    no: q.no,
    type: q.type,
    typeLabel: TYPE_LABEL[q.type],
    difficultyLabel: DIFFICULTY_LABEL[q.difficulty],
    score: q.score,
    blocks: htmlToBlocks(q.stemHtml || q.stem, mediaBase),
    options: q.options.map((o) => ({
      label: o.label,
      blocks: htmlToBlocks(o.image ? `<p><img src="${o.image}" /></p>` : `<p>${o.content}</p>`, mediaBase),
      density: optionDensity({ content: o.content, image: o.image }, paperId),
    })),
    objective: isObjective(q.type),
  };
}

export function toLabQuestion(paper: Paper, question: Question): LabQuestionView {
  const mediaBase = `${BASE_PATH}/media/${paper.id}`;
  return {
    id: question.id,
    no: question.no,
    typeLabel: TYPE_LABEL[question.type],
    score: question.score,
    blocks: htmlToBlocks(question.stemHtml || question.stem, mediaBase),
  };
}

export function toPracticePaper(paper: Paper): PracticePaperView {
  const mediaBase = `${BASE_PATH}/media/${paper.id}`;
  return {
    id: paper.id,
    boardCode: paper.boardCode,
    subjectCode: paper.subjectCode,
    level: paper.level,
    title: paper.title,
    yearMonth: formatYearMonth(paper.year, paper.month),
    levelLabel: levelLabel(paper.level),
    durationMin: paper.durationMin,
    totalScore: paper.totalScore,
    questionCount: paper.questionCount,
    completeness: paper.completeness,
    missingCount: Math.max(paper.expectedCount - paper.questionCount, 0),
    completenessNote: paper.completenessNote,
    questions: paper.questions.map((q) => questionView(q, mediaBase, paper.id)),
  };
}

export function toPaperCard(meta: PaperMeta): PaperCardView {
  return {
    id: meta.id,
    href: `/practice/${meta.id}`,
    title: meta.title,
    year: meta.year,
    month: meta.month,
    levelLabel: levelLabel(meta.level),
    questionCount: meta.questionCount,
    expectedCount: meta.expectedCount,
    completeness: meta.completeness,
    missingCount: Math.max(meta.expectedCount - meta.questionCount, 0),
    completenessNote: meta.completenessNote,
  };
}

function submissionView(submission: ResultSubmissionInput | undefined): SubmissionView | null {
  if (!submission) return null;
  const time = submission.createdAt.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return {
    id: submission.id,
    autoScore: submission.autoScore,
    suggestedScore: submission.suggestedScore,
    maxScore: submission.maxScore,
    checks: submission.checks,
    submittedAtLabel: time,
  };
}

function pythonSubmissionView(
  submission: ResultPythonSubmissionInput | undefined,
): PythonSubmissionView | null {
  if (!submission) return null;
  const date = submission.createdAt;
  const time = `${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
  return {
    id: submission.id,
    sizeBytes: submission.sizeBytes,
    stdin: submission.stdin,
    stdout: submission.stdout,
    stderr: submission.stderr,
    maxScore: submission.maxScore,
    submittedAtLabel: time,
  };
}

export function toResultQuestions(
  paper: Paper,
  answers: Record<string, { answer: string[]; isCorrect: boolean; manualScore?: number | null }>,
  submissions: Record<string, ResultSubmissionInput> = {},
  pythonSubmissions: Record<string, ResultPythonSubmissionInput> = {},
): ResultAnswerView[] {
  const mediaBase = `${BASE_PATH}/media/${paper.id}`;
  return paper.questions.map((q) => {
    const base = questionView(q, mediaBase, paper.id);
    const mine = answers[q.id];
    const manualScore = mine?.manualScore ?? null;
    const status: ResultAnswerView["status"] = !isObjective(q.type)
      ? manualScore == null
        ? "pending"
        : "scored"
      : mine?.isCorrect
        ? "correct"
        : "wrong";
    return {
      ...base,
      userAnswer: mine?.answer ?? [],
      correctAnswer: q.options.filter((o) => o.isCorrect).map((o) => o.label),
      status,
      manualScore,
      submission: submissionView(submissions[q.id]),
      pythonSubmission: pythonSubmissionView(pythonSubmissions[q.id]),
      analysisBlocks: htmlToBlocks(q.analysisHtml || q.analysis, mediaBase),
      analysisText: q.analysis,
    };
  });
}

export interface StudyCardView {
  id: string;
  paperId: string;
  paperTitle: string;
  meta: string;
  blocks: Block[];
  options: OptionView[];
  correctAnswer: string[];
  analysisBlocks: Block[];
  wrongCount: number;
}

/** 错题本 / 收藏共用：带正确答案与解析的只读卡片 */
export function toStudyCard(item: StudyItem): StudyCardView {
  const q = item.question;
  const mediaBase = `${BASE_PATH}/media/${item.paperId}`;
  return {
    id: q.id,
    paperId: item.paperId,
    paperTitle: item.paperTitle,
    meta: `第 ${q.no} 题 · ${TYPE_LABEL[q.type]} · ${q.score} 分`,
    blocks: htmlToBlocks(q.stemHtml || q.stem, mediaBase),
    options: q.options.map((o) => ({
      label: o.label,
      blocks: htmlToBlocks(
        o.image ? `<p><img src="${o.image}" /></p>` : `<p>${o.content}</p>`,
        mediaBase,
      ),
      density: optionDensity({ content: o.content, image: o.image }, item.paperId),
    })),
    correctAnswer: q.options.filter((o) => o.isCorrect).map((o) => o.label),
    analysisBlocks: htmlToBlocks(q.analysisHtml || q.analysis, mediaBase),
    wrongCount: item.wrongCount,
  };
}
