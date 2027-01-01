"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CONTEST_GROUPS, CONTEST_ROUNDS } from "@/config/modules";
import { savePaperBasicAction, type SavePaperBasicResult } from "@/app/settings/actions";
import { splitPaperTags } from "@/lib/view/paper-tags";

export interface PaperBasicInitial {
  slug: string;
  moduleCode: "exam" | "contest";
  paperKind: "real" | "drill" | "mock";
  title: string;
  year: number;
  month: number;
  durationMin: number;
  groupCode: string;
  roundCode: string;
  setCode: string;
  tags: string[];
}

interface FormValues {
  title: string;
  tags: string[];
  year: string;
  month: string;
  durationMin: string;
  groupCode: string;
  roundCode: string;
  setCode: string;
}

type PaperBasicPatch = Parameters<typeof savePaperBasicAction>[1];

const fieldClass =
  "w-full rounded-lg border border-line bg-white px-2.5 py-2 text-xs leading-5 outline-none focus:border-brand/50";
const labelClass = "block text-[11px] font-medium text-muted";

function toFormValues(initial: PaperBasicInitial): FormValues {
  return {
    title: initial.title,
    tags: [...initial.tags],
    year: String(initial.year || ""),
    month: String(initial.month),
    durationMin: String(initial.durationMin || ""),
    groupCode: initial.groupCode,
    roundCode: initial.roundCode,
    setCode: initial.setCode,
  };
}

function normalizeValues(v: FormValues): FormValues {
  return {
    title: v.title.trim(),
    tags: v.tags.map((t) => t.trim()).filter(Boolean),
    year: String(Number(v.year)),
    month: String(Number(v.month)),
    durationMin: String(Number(v.durationMin)),
    groupCode: v.groupCode.trim(),
    roundCode: v.roundCode.trim(),
    setCode: v.setCode.trim(),
  };
}

export function PaperBasicForm({ initial }: { initial: PaperBasicInitial }) {
  const router = useRouter();
  const isContest = initial.moduleCode === "contest";
  const [values, setValues] = useState<FormValues>(() => toFormValues(initial));
  const [baseline, setBaseline] = useState<FormValues>(() => toFormValues(initial));
  const [tagInput, setTagInput] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SavePaperBasicResult | null>(null);
  const [saving, setSaving] = useState(false);

  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setResult(null);
    setError(null);
  }

  function addTags() {
    const raw = tagInput.split(/[,，]/).map((t) => t.trim()).filter(Boolean);
    if (raw.length === 0) return;
    const existing = new Set(values.tags);
    const additions: string[] = [];
    let duplicate = "";
    for (const tag of raw) {
      if (existing.has(tag) || additions.includes(tag)) {
        duplicate = tag;
        continue;
      }
      additions.push(tag);
    }
    if (additions.length > 0) {
      update("tags", [...values.tags, ...additions]);
    }
    setTagError(duplicate ? `标签「${duplicate}」已存在` : null);
    setTagInput("");
  }

  function removeTag(tag: string) {
    update("tags", values.tags.filter((t) => t !== tag));
    setTagError(null);
  }

  function buildPatch(): PaperBasicPatch | null {
    const next = normalizeValues(values);
    const base = normalizeValues(baseline);
    const patch: PaperBasicPatch = {};

    if (!next.title) {
      setError("标题不能为空");
      return null;
    }
    const year = Number(next.year);
    if (!Number.isInteger(year) || year < 0) {
      setError("年份必须是非负整数");
      return null;
    }
    if ((!isContest || initial.paperKind !== "drill") && year <= 0) {
      setError("年份必须是正整数");
      return null;
    }
    const month = Number(next.month);
    if (!Number.isInteger(month) || (isContest ? month < 0 || month > 12 : month < 1 || month > 12)) {
      setError(isContest ? "月份必须在 0–12 之间" : "月份必须在 1–12 之间");
      return null;
    }
    const duration = Number(next.durationMin);
    if (!Number.isInteger(duration) || duration <= 0) {
      setError("考试时长必须是正整数");
      return null;
    }
    if (isContest) {
      if ((initial.paperKind === "real" || initial.paperKind === "mock") && !next.groupCode) {
        setError("真题 / 模拟卷必须选择组别");
        return null;
      }
      if (initial.paperKind === "real" && !next.roundCode) {
        setError("真题必须选择赛程");
        return null;
      }
      if ((initial.paperKind === "drill" || initial.paperKind === "mock") && next.tags.length === 0) {
        setError("刷题集 / 模拟卷至少需要保留 1 个标签");
        return null;
      }
    }

    if (next.title !== base.title) patch.title = next.title;
    if (JSON.stringify(next.tags) !== JSON.stringify(base.tags)) {
      patch.tags = next.tags;
    }
    if (next.year !== base.year) patch.year = year;
    if (next.month !== base.month) patch.month = month;
    if (next.durationMin !== base.durationMin) patch.durationMin = duration;
    if (isContest) {
      if (next.groupCode !== base.groupCode) patch.groupCode = next.groupCode;
      if (next.roundCode !== base.roundCode) patch.roundCode = next.roundCode;
      if (next.setCode !== base.setCode) patch.setCode = next.setCode;
    }
    if (Object.keys(patch).length === 0) {
      setValues(next);
      setBaseline(next);
      setError("内容没有变化");
      return null;
    }
    return patch;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const patch = buildPatch();
    if (!patch) return;
    setSaving(true);
    setError(null);
    setResult(null);
    try {
      const res = await savePaperBasicAction(initial.slug, patch);
      setResult(res);
      if (res.ok) {
        const next = normalizeValues(values);
        setValues(next);
        setBaseline(next);
        router.refresh();
      }
    } catch {
      setError("保存失败，请检查网络后重试");
    } finally {
      setSaving(false);
    }
  }

  const dirty =
    JSON.stringify(normalizeValues(values)) !== JSON.stringify(normalizeValues(baseline));

  const preview = splitPaperTags({
    moduleCode: initial.moduleCode,
    paperKind: initial.paperKind,
    year: Number(values.year) || 0,
    month: Number(values.month) || 0,
    groupCode: values.groupCode,
    tags: values.tags,
  });

  return (
    <form
      onSubmit={onSubmit}
      className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium">基本信息</h2>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            仅修改标题、标签、年份、组别、时长等试卷级字段；题目内容请切换到「题目内容」逐题修改。
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] text-brand">
          简单信息
        </span>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="block md:col-span-2">
          <span className={labelClass}>试卷标题 *</span>
          <input
            type="text"
            value={values.title}
            onChange={(e) => update("title", e.target.value)}
            className={`mt-1.5 ${fieldClass}`}
            aria-label="试卷标题"
          />
        </label>

        <label className="block">
          <span className={labelClass}>年份 *</span>
          <input
            type="number"
            inputMode="numeric"
            value={values.year}
            onChange={(e) => update("year", e.target.value)}
            className={`mt-1.5 ${fieldClass}`}
            aria-label="年份"
          />
        </label>

        <label className="block">
          <span className={labelClass}>月份{isContest ? "（0 表示无月份）" : " *"}</span>
          <input
            type="number"
            inputMode="numeric"
            value={values.month}
            onChange={(e) => update("month", e.target.value)}
            className={`mt-1.5 ${fieldClass}`}
            aria-label="月份"
          />
        </label>

        {isContest && (
          <label className="block">
            <span className={labelClass}>组别{initial.paperKind !== "drill" ? " *" : ""}</span>
            <select
              value={values.groupCode}
              onChange={(e) => update("groupCode", e.target.value)}
              className={`mt-1.5 ${fieldClass}`}
              aria-label="组别"
            >
              <option value="">{initial.paperKind === "drill" ? "不设置" : "请选择"}</option>
              {CONTEST_GROUPS.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {isContest && initial.paperKind !== "drill" && (
          <label className="block">
            <span className={labelClass}>赛程{initial.paperKind === "real" ? " *" : "（可选）"}</span>
            <select
              value={values.roundCode}
              onChange={(e) => update("roundCode", e.target.value)}
              className={`mt-1.5 ${fieldClass}`}
              aria-label="赛程"
            >
              <option value="">不设置</option>
              {CONTEST_ROUNDS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {isContest && initial.paperKind === "mock" && (
          <label className="block">
            <span className={labelClass}>第几套</span>
            <input
              type="text"
              value={values.setCode}
              onChange={(e) => update("setCode", e.target.value)}
              className={`mt-1.5 ${fieldClass}`}
              aria-label="套数"
              placeholder="例如 2"
            />
          </label>
        )}

        <label className="block">
          <span className={labelClass}>考试时长（分钟）*</span>
          <input
            type="number"
            inputMode="numeric"
            value={values.durationMin}
            onChange={(e) => update("durationMin", e.target.value)}
            className={`mt-1.5 ${fieldClass}`}
            aria-label="考试时长"
          />
        </label>
      </div>

      <div className="mt-4">
          <p className={labelClass}>试卷标签</p>
          <p className="mt-1 text-[10px] leading-5 text-muted">
            标签写入题库 JSON 的 paper.tags；回车或逗号可连续添加，点击 × 删除。年份、组别等卡片已展示的信息无需重复写进标签。
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {values.tags.length === 0 && (
              <span className="text-[11px] text-muted">暂无标签</span>
            )}
            {values.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-page px-2 py-0.5 text-[11px] text-ink"
              >
                #{tag}
                <button
                  type="button"
                  aria-label={`删除标签 ${tag}`}
                  onClick={() => removeTag(tag)}
                  className="rounded-full text-muted transition-colors hover:text-rose-500"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => {
                setTagInput(e.target.value);
                setTagError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "," || e.key === "，") {
                  e.preventDefault();
                  addTags();
                }
              }}
              placeholder="输入标签后回车或逗号添加"
              aria-label="添加标签"
              className={`flex-1 ${fieldClass}`}
            />
            <button
              type="button"
              onClick={addTags}
              disabled={!tagInput.trim()}
              className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-line bg-white px-3 text-[11px] text-ink transition-colors hover:border-brand/40 disabled:opacity-40"
            >
              <span aria-hidden>+</span>
              添加
            </button>
          </div>
          {tagError && <p className="mt-1.5 text-[11px] text-rose-500">{tagError}</p>}

          <div className="mt-3 rounded-xl border border-line bg-page/50 p-3">
            <p className="text-[11px] font-medium text-muted">列表卡片实际展示标签预览</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
              {preview.visible.length === 0 ? (
                <span className="text-muted">（无可见标签）</span>
              ) : (
                preview.visible.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-line bg-page px-1.5 py-0.5 text-muted"
                  >
                    #{tag}
                  </span>
                ))
              )}
            </div>
            {preview.hidden.length > 0 && (
              <p className="mt-1.5 text-[10px] leading-5 text-muted">
                已按卡片规则自动隐藏：{preview.hidden.join("、")}（与左侧徽标或年份/月份等元信息重复）
              </p>
            )}
          </div>
        </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-600"
        >
          {error}
        </div>
      )}
      {result && !result.ok && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-600"
        >
          <p className="font-medium">{result.message}</p>
          {result.error?.message && result.error.message !== result.message && (
            <p className="mt-1">{result.error.message}</p>
          )}
        </div>
      )}
      {result?.ok && (
        <div
          role="status"
          className="mt-3 rounded-xl border border-good/30 bg-good/5 px-3 py-2 text-xs leading-5 text-good"
        >
          {result.message}
          {result.warning && <p className="mt-1 text-warn">提示：{result.warning}</p>}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-[11px] text-muted">
          {dirty ? "有未保存的修改" : "当前内容已保存"}
        </span>
        <button
          type="button"
          onClick={() => {
            setValues(baseline);
            setTagInput("");
            setTagError(null);
            setError(null);
            setResult(null);
          }}
          disabled={!dirty || saving}
          className="min-h-10 rounded-xl border border-line bg-white px-4 text-xs font-medium text-ink transition-colors hover:bg-page disabled:opacity-40"
        >
          重置
        </button>
        <button
          type="submit"
          disabled={!dirty || saving}
          className="inline-flex min-h-10 items-center rounded-xl bg-brand px-5 text-xs font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-40"
        >
          {saving ? "保存并校验中…" : "保存基本信息"}
        </button>
      </div>
    </form>
  );
}
