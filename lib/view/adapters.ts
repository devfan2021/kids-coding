import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DIFFICULTY_LABEL,
  TYPE_LABEL,
  formatDateTime,
  formatDuration,
  formatYearMonth,
  levelLabel,
} from "@/lib/domain/format";
import { isObjective } from "@/lib/domain/scoring";
import type { ResultSnapshot } from "@/lib/domain/result-snapshot";
import type { ScratchSubmissionCheck } from "@/lib/domain/scratch-grading";
import { BASE_PATH } from "@/lib/base-path";
import { groupName, roundName } from "@/config/modules";
import type {
  AttemptSummary,
  Paper,
  PaperMeta,
  PaperProgress,
  Question,
  StudyItem,
  TypeStat,
} from "@/lib/domain/types";

/* ---------------- 视图模型：组件只认识这一层 ---------------- */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "image"; src: string }
  | { kind: "code"; text: string };
/** 编程题题干分块的语义角色；仅用于展示样式，不改变题库数据 */
export type BlockRole =
  | "title"
  | "section"
  | "sampleLabel"
  | "sample"
  | "tip"
  | "tipBody";
export type Block = { inlines: Inline[]; role?: BlockRole };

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

/** 仅 practice 模式下发：客户端即时判分与展开解析；exam 模式绝不携带 */
export interface QuestionFeedbackView {
  correctAnswer: string[];
  analysisBlocks: Block[];
}

export interface PracticeQuestionView extends QuestionView {
  feedback?: QuestionFeedbackView;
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
  moduleCode: string;
  paperKind: PaperMeta["paperKind"];
  backHref: string;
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
  mode: "exam" | "practice";
  questions: PracticeQuestionView[];
}

export interface PaperCardView {
  id: string;
  href: string;
  title: string;
  moduleCode: string;
  paperKind: PaperMeta["paperKind"];
  tags: string[];
  year: number;
  month: number;
  groupCode: string;
  roundCode: string;
  setCode: string;
  levelLabel: string;
  questionCount: number;
  expectedCount: number;
  completeness: PaperMeta["completeness"];
  missingCount: number;
  completenessNote: string;
  progress: PaperProgress;
}

export interface AttemptSummaryView {
  id: string;
  paperId: string;
  paperTitle: string;
  meta: string;
  mode: AttemptSummary["mode"];
  modeLabel: string;
  status: AttemptSummary["status"];
  statusLabel: string;
  startedAtLabel: string;
  submittedAtLabel: string | null;
  elapsedLabel: string;
  score: number;
  maxScore: number;
  scoreLabel: string;
  progressLabel: string;
  resultHref: string;
  continueHref: string;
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
  /** scored 仅用于编程题：已人工评分；unknown 表示原卷未提供客观题答案 */
  status: "correct" | "wrong" | "pending" | "scored" | "unknown";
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

/* ---------------- 编程题题干分块：视图层语义标注 ---------------- */

const SECTION_HEADING = "(?:准备工作|功能实现|题目要求|任务要求|操作步骤|实现步骤)";
const SECTION_RE = new RegExp(`^(?:[0-9一二三四五六七八九十]+[、.．]\\s*)?${SECTION_HEADING}[：:]?$`);
const MERGED_SECTION_RE = new RegExp(
  `^(?:[0-9一二三四五六七八九十]+[、.．]\\s*)?(${SECTION_HEADING})[：:]?\\s*(\\S[\\s\\S]*)$`,
);
const SAMPLE_LABEL_RE = /^(?:输入样例|输出样例|样例输入|样例输出|输入示例|输出示例|样例)[：:]?$/;
const TIP_LABEL_RE = /^(友情提示|温馨提示|提示|注意|说明)[：:]?$/;
const TIP_INLINE_RE = /^(友情提示|温馨提示|提示|注意|说明)[：:]\s*\S/;

/** 纯文本块返回拼接后的文本；含图片或代码的块返回 null */
function plainText(block: Block): string | null {
  if (!block.inlines.length || !block.inlines.every((i) => i.kind === "text")) return null;
  return block.inlines
    .map((i) => (i.kind === "text" ? i.text : ""))
    .join("")
    .trim();
}

/** 源文档偶发把「准备工作/功能实现」和小节正文压在同一段，拆成标题 + 正文两个视图块 */
function splitMergedSection(block: Block): Block[] {
  const text = plainText(block);
  if (!text) return [block];
  const m = text.match(MERGED_SECTION_RE);
  if (!m) return [block];
  const heading = text.slice(0, text.length - m[2].length).trim();
  return [
    { inlines: [{ kind: "text", text: heading }] },
    { inlines: [{ kind: "text", text: m[2].trim() }] },
  ];
}

/**
 * 给编程题题干块标注展示角色：标题 / 小节 / 样例 / 提示。
 * 只做视图层标注，不改题库 JSON，也不影响客观题题干。
 */
export function annotateCodingBlocks(blocks: Block[]): Block[] {
  const expanded = blocks.flatMap(splitMergedSection);
  const out: Block[] = [];
  let expectTipBody = false;

  expanded.forEach((block, index) => {
    const text = plainText(block);
    if (text === null) {
      expectTipBody = false;
      out.push(block);
      return;
    }

    if (expectTipBody) {
      expectTipBody = false;
      if (!SECTION_RE.test(text) && !SAMPLE_LABEL_RE.test(text) && !TIP_LABEL_RE.test(text)) {
        out.push({ ...block, role: "tipBody" });
        return;
      }
    }

    const prev = out[out.length - 1];
    if (TIP_LABEL_RE.test(text)) {
      out.push({ ...block, role: "tip" });
      expectTipBody = true;
      return;
    }
    if (TIP_INLINE_RE.test(text)) {
      out.push({ ...block, role: "tip" });
      return;
    }
    if (SECTION_RE.test(text)) {
      out.push({ ...block, role: "section" });
      return;
    }
    if (SAMPLE_LABEL_RE.test(text)) {
      out.push({ ...block, role: "sampleLabel" });
      return;
    }
    if (prev && (prev.role === "sampleLabel" || prev.role === "sample")) {
      out.push({ ...block, role: "sample" });
      return;
    }
    if (index === 0 && text.length <= 24 && !/[。！？；：.!?;:]$/.test(text)) {
      out.push({ ...block, role: "title" });
      return;
    }
    out.push(block);
  });

  return out;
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

function stemBlocks(q: Question, mediaBase: string): Block[] {
  const blocks = htmlToBlocks(q.stemHtml || q.stem, mediaBase);
  return q.type === "coding" ? annotateCodingBlocks(blocks) : blocks;
}

function questionView(q: Question, mediaBase: string, paperId: string): QuestionView {
  return {
    id: q.id,
    no: q.no,
    type: q.type,
    typeLabel: TYPE_LABEL[q.type],
    difficultyLabel: DIFFICULTY_LABEL[q.difficulty],
    score: q.score,
    blocks: stemBlocks(q, mediaBase),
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
    blocks: annotateCodingBlocks(htmlToBlocks(question.stemHtml || question.stem, mediaBase)),
  };
}

export function toPracticePaper(
  paper: Paper,
  mode: "exam" | "practice" = "exam",
): PracticePaperView {
  const mediaBase = `${BASE_PATH}/media/${paper.id}`;
  return {
    id: paper.id,
    moduleCode: paper.moduleCode,
    paperKind: paper.paperKind,
    backHref:
      paper.moduleCode === "contest"
        ? paper.paperKind === "drill"
          ? "/contest/drill"
          : paper.paperKind === "mock"
            ? "/contest/mock"
            : "/contest/papers"
        : `/papers?board=${paper.boardCode}&subject=${paper.subjectCode}&level=${paper.level}`,
    boardCode: paper.boardCode,
    subjectCode: paper.subjectCode,
    level: paper.level,
    title: paper.title,
    yearMonth:
      paper.moduleCode === "contest"
        ? paper.paperKind === "drill" || !paper.year
          ? "刷题练习"
          : `${paper.year}年`
        : formatYearMonth(paper.year, paper.month),
    levelLabel:
      paper.moduleCode === "contest"
        ? paper.paperKind === "drill"
          ? paper.tags.length > 0
            ? paper.tags.join(" · ")
            : "专项刷题"
          : paper.paperKind === "mock"
            ? `${paper.groupCode ? groupName(paper.groupCode) : "信息素养"} · 模拟题${paper.setCode ? ` · 第${paper.setCode}套` : ""}`
            : `${groupName(paper.groupCode)} · ${roundName(paper.roundCode)}${paper.setCode ? ` · 第${paper.setCode}套` : ""}`
        : levelLabel(paper.level),
    durationMin: paper.durationMin,
    totalScore: paper.totalScore,
    questionCount: paper.questionCount,
    completeness: paper.completeness,
    missingCount: Math.max(paper.expectedCount - paper.questionCount, 0),
    completenessNote: paper.completenessNote,
    mode,
    questions: paper.questions.map((q) => {
      const base = questionView(q, mediaBase, paper.id);
      if (mode !== "practice") return base;
      return {
        ...base,
        feedback: {
          correctAnswer: q.options
            .filter((o) => o.isCorrect)
            .map((o) => o.label)
            .sort(),
          analysisBlocks: htmlToBlocks(q.analysisHtml || q.analysis, mediaBase),
        },
      };
    }),
  };
}

export function toPaperCard(
  meta: PaperMeta,
  progress?: PaperProgress,
  preview = false,
): PaperCardView {
  return {
    id: meta.id,
    href: preview
      ? `/preview/${meta.id}`
      : meta.paperKind === "drill"
        ? `/practice/${meta.id}?mode=practice`
        : `/practice/${meta.id}`,
    title: meta.title,
    moduleCode: meta.moduleCode,
    paperKind: meta.paperKind,
    tags: meta.tags,
    year: meta.year,
    month: meta.month,
    groupCode: meta.groupCode,
    roundCode: meta.roundCode,
    setCode: meta.setCode,
    levelLabel:
      meta.moduleCode === "contest"
        ? meta.paperKind === "drill"
          ? meta.tags.length > 0
            ? meta.tags.join(" · ")
            : "专项刷题"
          : meta.paperKind === "mock"
            ? `${meta.groupCode ? groupName(meta.groupCode) : "信息素养"} · 模拟题${meta.setCode ? ` · 第${meta.setCode}套` : ""}`
            : `${groupName(meta.groupCode)} · ${roundName(meta.roundCode)}${meta.setCode ? ` · 第${meta.setCode}套` : ""}`
        : levelLabel(meta.level),
    questionCount: meta.questionCount,
    expectedCount: meta.expectedCount,
    completeness: meta.completeness,
    missingCount: Math.max(meta.expectedCount - meta.questionCount, 0),
    completenessNote: meta.completenessNote,
    progress: progress ?? {
      paperId: meta.id,
      inProgressAttemptId: null,
      inProgressMode: null,
      submittedCount: 0,
      bestScore: null,
      bestAccuracy: null,
      latestScore: null,
      latestAttemptId: null,
      latestMode: null,
    },
  };
}

export function toAttemptSummaryView(a: AttemptSummary): AttemptSummaryView {
  const started = formatDateTime(a.startedAt);
  const submitted = a.submittedAt ? formatDateTime(a.submittedAt) : null;
  return {
    id: a.id,
    paperId: a.paperId,
    paperTitle: a.paperTitle,
    meta:
      a.moduleCode === "contest"
        ? a.paperKind === "drill"
          ? "信息素养 · 刷题"
          : a.paperKind === "mock"
            ? `${a.year}年 · ${a.groupCode ? groupName(a.groupCode) : "信息素养"} · 模拟题`
            : `${a.year}年 · ${groupName(a.groupCode)} · ${roundName(a.roundCode)}`
        : `${formatYearMonth(a.year, a.month)} · ${levelLabel(a.level)}`,
    mode: a.mode,
    modeLabel:
      a.mode === "practice"
        ? a.paperKind === "drill"
          ? "刷题练习"
          : "顺序练习"
        : a.paperKind === "mock"
          ? "模拟考试"
          : "真题模考",
    status: a.status,
    statusLabel: a.status === "submitted" ? "已交卷" : "进行中",
    startedAtLabel: started,
    submittedAtLabel: submitted,
    elapsedLabel: formatDuration(a.elapsedSec),
    score: a.score,
    maxScore: a.totalScore,
    scoreLabel: `${a.score}/${a.totalScore} 分`,
    progressLabel: `已答 ${a.answeredCount}/${a.questionCount} 题`,
    resultHref: `/result/${a.id}`,
    continueHref:
      a.mode === "practice"
        ? `/practice/${a.paperId}?mode=practice`
        : `/practice/${a.paperId}`,
  };
}

/** 结果页题型统计：与逐题 status 保持同一口径 */
export function buildTypeStats(questions: ResultAnswerView[]): TypeStat[] {
  const order: QuestionView["type"][] = ["single", "multiple", "judge"];
  const groups = new Map<QuestionView["type"], ResultAnswerView[]>();
  for (const q of questions) {
    if (!q.objective) continue;
    const list = groups.get(q.type) ?? [];
    list.push(q);
    groups.set(q.type, list);
  }
  const stats: TypeStat[] = [];
  for (const type of order) {
    const list = groups.get(type);
    if (!list || list.length === 0) continue;
    const correct = list.filter((q) => q.status === "correct").length;
    const wrongNos = list
      .filter((q) => q.status === "wrong")
      .map((q) => q.no)
      .sort((a, b) => a - b);
    stats.push({
      type,
      typeLabel: TYPE_LABEL[type],
      total: list.length,
      correct,
      wrong: list.length - correct,
      accuracy: Math.round((correct / list.length) * 100),
      wrongNos,
    });
  }
  return stats;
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
  snapshot: ResultSnapshot | null = null,
): ResultAnswerView[] {
  const mediaBase = `${BASE_PATH}/media/${paper.id}`;
  return paper.questions.map((q) => {
    const snap = snapshot?.[q.id];
    const rawBase = questionView(q, mediaBase, paper.id);
    const base = snap ? { ...rawBase, score: snap.score } : rawBase;
    const mine = answers[q.id];
    const manualScore = mine?.manualScore ?? snap?.manualScore ?? null;
    const correctAnswer = snap
      ? snap.correctOptions
      : q.options.filter((o) => o.isCorrect).map((o) => o.label);
    const status: ResultAnswerView["status"] = !isObjective(q.type)
      ? manualScore == null
        ? "pending"
        : "scored"
      : correctAnswer.length === 0
        ? "unknown"
        : snap
          ? snap.isCorrect
            ? "correct"
            : "wrong"
          : mine?.isCorrect
            ? "correct"
            : "wrong";
    const analysisText = snap ? snap.analysis : q.analysis;
    return {
      ...base,
      userAnswer: snap ? snap.answer : (mine?.answer ?? []),
      correctAnswer,
      status,
      manualScore,
      submission: submissionView(submissions[q.id]),
      pythonSubmission: pythonSubmissionView(pythonSubmissions[q.id]),
      analysisBlocks: htmlToBlocks(
        snap ? snap.analysisHtml || snap.analysis : q.analysisHtml || q.analysis,
        mediaBase,
      ),
      analysisText,
    };
  });
}

export interface StudyCardView {
  id: string;
  no: number;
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
    no: q.no,
    paperId: item.paperId,
    paperTitle: item.paperTitle,
    meta: `第 ${q.no} 题 · ${TYPE_LABEL[q.type]} · ${q.score} 分`,
    blocks: stemBlocks(q, mediaBase),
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
