"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveQuestionAction, type SaveQuestionResult } from "@/app/settings/actions";

export interface EditorOption {
  content: string;
  image: string;
  isCorrect: boolean;
}

export interface EditorQuestion {
  no: number;
  type: string;
  score: number;
  difficulty: string;
  kpCode: string;
  stem: string;
  stemHtml: string;
  analysis: string;
  analysisHtml: string;
  options: EditorOption[];
}

const TYPE_OPTIONS = [
  { value: "single", label: "单选题" },
  { value: "multiple", label: "多选题" },
  { value: "judge", label: "判断题" },
  { value: "coding", label: "编程题" },
];
const DIFFICULTY_OPTIONS = [
  { value: "easy", label: "简单" },
  { value: "medium", label: "中等" },
  { value: "hard", label: "困难" },
];

const fieldClass =
  "w-full rounded-lg border border-line bg-white px-2.5 py-2 text-xs leading-5 outline-none focus:border-brand/50";
const labelClass = "block text-[11px] font-medium text-muted";

export function QuestionEditor({
  slug,
  question,
  allowTypeAndScore,
  pendingReportIds = [],
}: {
  slug: string;
  question: EditorQuestion;
  allowTypeAndScore: boolean;
  pendingReportIds?: string[];
}) {
  const router = useRouter();
  const [type, setType] = useState(question.type);
  const [score, setScore] = useState(String(question.score));
  const [difficulty, setDifficulty] = useState(question.difficulty || "medium");
  const [kpCode, setKpCode] = useState(question.kpCode || "");
  const [stem, setStem] = useState(question.stem);
  const [stemHtml, setStemHtml] = useState(question.stemHtml);
  const [analysis, setAnalysis] = useState(question.analysis);
  const [analysisHtml, setAnalysisHtml] = useState(question.analysisHtml);
  const [options, setOptions] = useState<EditorOption[]>(
    question.options.length > 0
      ? question.options
      : [
          { content: "", image: "", isCorrect: true },
          { content: "", image: "", isCorrect: false },
        ],
  );
  const [result, setResult] = useState<SaveQuestionResult | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [pending, startTransition] = useTransition();

  const objective = type !== "coding";

  const onTypeChange = (next: string) => {
    setType(next);
    if (next !== "coding" && options.length < 2) {
      setOptions([
        { content: "", image: "", isCorrect: true },
        { content: "", image: "", isCorrect: false },
      ]);
    }
  };

  const updateOption = (index: number, patch: Partial<EditorOption>) => {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  };

  const addOption = () => {
    if (options.length >= 8) return;
    setOptions((prev) => [...prev, { content: "", image: "", isCorrect: false }]);
  };

  const removeOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== index));
  };

  const onSubmit = () => {
    setResult(null);
    const patch = {
      type: allowTypeAndScore ? type : question.type,
      score: allowTypeAndScore ? Number(score) : question.score,
      difficulty,
      kpCode,
      stem,
      stemHtml,
      analysis,
      analysisHtml,
      options: objective ? options.map((o) => ({ ...o })) : [],
    };
    startTransition(async () => {
      const res = await saveQuestionAction(
        slug,
        question.no,
        patch,
        pendingReportIds.length > 0
          ? { reportIds: pendingReportIds, resolutionNote }
          : undefined,
      );
      setResult(res);
      if (res.ok) {
        setResolutionNote("");
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <label>
          <span className={labelClass}>题型</span>
          <select
            value={type}
            disabled={!allowTypeAndScore}
            onChange={(e) => onTypeChange(e.target.value)}
            className={`${fieldClass} mt-1 disabled:bg-page disabled:text-muted`}
          >
            {TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          {!allowTypeAndScore && (
            <span className="mt-1 block text-[11px] text-muted">
              考级卷题型/分值受原卷小节约束，只读
            </span>
          )}
        </label>
        <label>
          <span className={labelClass}>分值</span>
          <input
            type="number"
            min={0}
            value={score}
            disabled={!allowTypeAndScore}
            onChange={(e) => setScore(e.target.value)}
            className={`${fieldClass} mt-1 disabled:bg-page disabled:text-muted`}
          />
        </label>
        <label>
          <span className={labelClass}>难度</span>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className={`${fieldClass} mt-1`}
          >
            {DIFFICULTY_OPTIONS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelClass}>知识点编码（kpCode）</span>
          <input
            value={kpCode}
            onChange={(e) => setKpCode(e.target.value)}
            placeholder="留空表示未标注"
            className={`${fieldClass} mt-1`}
          />
        </label>
      </div>

      <label className="block">
        <span className={labelClass}>题干文字（stem）</span>
        <textarea
          value={stem}
          onChange={(e) => setStem(e.target.value)}
          rows={4}
          className={`${fieldClass} mt-1 font-mono`}
        />
      </label>

      <label className="block">
        <span className={labelClass}>题干 HTML（stemHtml，支持 p / img / pre / br 等）</span>
        <textarea
          value={stemHtml}
          onChange={(e) => setStemHtml(e.target.value)}
          rows={6}
          className={`${fieldClass} mt-1 font-mono`}
        />
      </label>

      {objective && (
        <div>
          <div className="flex items-center justify-between">
            <span className={labelClass}>选项与正确答案（保存时自动重排 A–H，answer 自动同步）</span>
            <button
              type="button"
              onClick={addOption}
              disabled={options.length >= 8}
              className="text-[11px] text-brand disabled:opacity-40"
            >
              + 添加选项
            </button>
          </div>
          <div className="mt-2 space-y-2">
            {options.map((option, index) => (
              <div key={index} className="rounded-xl border border-line bg-page/40 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[11px] font-medium text-ink">
                      {String.fromCharCode(65 + index)}
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] text-muted">
                      <input
                        type="checkbox"
                        checked={option.isCorrect}
                        onChange={(e) => updateOption(index, { isCorrect: e.target.checked })}
                      />
                      正确答案
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeOption(index)}
                    disabled={options.length <= 2}
                    className="text-[11px] text-muted disabled:opacity-40"
                  >
                    删除
                  </button>
                </div>
                <textarea
                  value={option.content}
                  onChange={(e) => updateOption(index, { content: e.target.value })}
                  rows={2}
                  placeholder="选项文字（图片选项可留空）"
                  className={`${fieldClass} mt-2`}
                />
                <input
                  value={option.image}
                  onChange={(e) => updateOption(index, { image: e.target.value })}
                  placeholder="选项图片文件名（如 q01-1.png，可留空）"
                  className={`${fieldClass} mt-1.5 font-mono`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <label className="block">
        <span className={labelClass}>解析文字（analysis）</span>
        <textarea
          value={analysis}
          onChange={(e) => setAnalysis(e.target.value)}
          rows={4}
          className={`${fieldClass} mt-1 font-mono`}
        />
      </label>

      <label className="block">
        <span className={labelClass}>解析 HTML（analysisHtml）</span>
        <textarea
          value={analysisHtml}
          onChange={(e) => setAnalysisHtml(e.target.value)}
          rows={5}
          className={`${fieldClass} mt-1 font-mono`}
        />
      </label>

      {pendingReportIds.length > 0 && (
        <label className="block rounded-xl border border-warn/30 bg-warn/5 p-3">
          <span className="block text-[11px] font-medium text-warn">
            保存成功后将同时处理本题 {pendingReportIds.length} 条待处理反馈
          </span>
          <span className="mt-0.5 block text-[11px] leading-5 text-muted">
            这些反馈会标记为「已修正」，并记录下面的处理说明（可选）。
          </span>
          <textarea
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="例如：已修正正确答案；已补充解析说明…"
            className={`${fieldClass} mt-2`}
          />
        </label>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onSubmit}
          disabled={pending}
          className="min-h-10 rounded-full bg-brand px-5 text-xs font-medium text-white disabled:opacity-50"
        >
          {pending ? "校验并入库存…" : "保存 → 校验 → 重新入库"}
        </button>
        <p className="text-[11px] text-muted">
          保存会写回 data 下 JSON（保留备份），自动跑校验与 seed，并创建本地 git commit；push 需手动执行。
        </p>
      </div>

      {result && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-xs leading-5 ${
            result.ok
              ? "border-good/30 bg-good/5 text-good"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          <p className="font-medium">{result.message.split("\n")[0]}</p>
          {result.message.includes("\n") && (
            <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px]">
              {result.message.split("\n").slice(1).join("\n")}
            </pre>
          )}
          {result.warning && <p className="mt-1 text-warn">{result.warning}</p>}
        </div>
      )}
    </div>
  );
}
