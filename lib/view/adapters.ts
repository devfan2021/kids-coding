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

export type Inline = { kind: "text"; text: string } | { kind: "image"; src: string };
export type Block = { inlines: Inline[] };

export interface OptionView {
  label: string;
  blocks: Block[];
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

export interface ResultAnswerView extends QuestionView {
  userAnswer: string[];
  correctAnswer: string[];
  /** scored 仅用于编程题：已人工评分 */
  status: "correct" | "wrong" | "pending" | "scored";
  manualScore: number | null;
  submission: SubmissionView | null;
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

function paragraphFragments(html: string): string[] {
  const parts = html.match(/<p[^>]*>[\s\S]*?<\/p>/g);
  if (!parts?.length) return html.trim() ? [html] : [];
  return parts.map((p) => p.replace(/^<p[^>]*>/, "").replace(/<\/p>$/, ""));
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

export function htmlToBlocks(html: string, mediaBase: string): Block[] {
  if (!html) return [];
  return paragraphFragments(html)
    .map((f) => toBlock(f, mediaBase))
    .filter((b): b is Block => Boolean(b));
}

/* ---------------- 适配函数 ---------------- */

function questionView(q: Question, mediaBase: string): QuestionView {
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
    questions: paper.questions.map((q) => questionView(q, mediaBase)),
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

export function toResultQuestions(
  paper: Paper,
  answers: Record<string, { answer: string[]; isCorrect: boolean; manualScore?: number | null }>,
  submissions: Record<string, ResultSubmissionInput> = {},
): ResultAnswerView[] {
  const mediaBase = `${BASE_PATH}/media/${paper.id}`;
  return paper.questions.map((q) => {
    const base = questionView(q, mediaBase);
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
    })),
    correctAnswer: q.options.filter((o) => o.isCorrect).map((o) => o.label),
    analysisBlocks: htmlToBlocks(q.analysisHtml || q.analysis, mediaBase),
    wrongCount: item.wrongCount,
  };
}
