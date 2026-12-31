"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveCodingScoreAction } from "@/app/actions";
import { readApiErrorMessage } from "@/lib/domain/errors";
import { Icon } from "@/components/Icon";
import { MAX_SB3_BYTES } from "@/lib/domain/scratch";
import type { LabQuestionView } from "@/lib/view/adapters";
import { EvaluationPanel, type EvaluationView } from "./EvaluationPanel";
import { QuestionDrawer } from "./QuestionDrawer";
import { ScratchFrame } from "./ScratchFrame";

const AUTOSAVE_DEBOUNCE_MS = 3000;
const AUTOSAVE_MAX_INTERVAL_MS = 20000;
const REQUEST_TIMEOUT_MS = 30000;

type EngineState = "loading" | "ready" | "error";
type Pending = {
  resolve: (value: Record<string, unknown>) => void;
  reject: (error: Error) => void;
  timer: number;
};

interface QuestionSwitchItem {
  no: number;
  label: string;
  href: string;
}

interface Props {
  paperTitle: string | null;
  question: LabQuestionView | null;
  closeHref: string;
  hasDraft: boolean;
  attemptId: string | null;
  basePath: string;
  codingQuestions?: QuestionSwitchItem[];
  initialEvaluation?: EvaluationView | null;
  initialConfirmedScore?: number | null;
}

function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function LabWorkbench({
  paperTitle,
  question,
  closeHref,
  hasDraft,
  attemptId,
  basePath,
  codingQuestions = [],
  initialEvaluation = null,
  initialConfirmedScore = null,
}: Props) {
  const router = useRouter();
  const questionId = question?.id ?? null;
  const draftUrl =
    questionId && hasDraft ? `${basePath}/api/scratch/drafts/${questionId}/file` : null;

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pendingRef = useRef(new Map<number, Pending>());
  const requestSeqRef = useRef(0);
  const readyRef = useRef(false);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const changeSeqRef = useRef(0);
  const dirtySinceRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const activeSaveRef = useRef<Promise<boolean> | null>(null);
  const restoringRef = useRef(false);
  const restoreStartedRef = useRef(false);

  const [engine, setEngine] = useState<EngineState>("loading");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [engineError, setEngineError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [restoredAt, setRestoredAt] = useState<Date | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [evalPanelOpen, setEvalPanelOpen] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState("");
  const [evaluation, setEvaluation] = useState<EvaluationView | null>(
    initialEvaluation,
  );
  const [confirming, setConfirming] = useState(false);
  const [confirmedScore, setConfirmedScore] = useState<number | null>(
    initialConfirmedScore,
  );
  const [confirmError, setConfirmError] = useState("");

  const settlePending = useCallback(
    (data: { requestId?: unknown; ok?: unknown; error?: unknown }) => {
      const id = Number(data.requestId);
      const pending = pendingRef.current.get(id);
      if (!pending) return;
      window.clearTimeout(pending.timer);
      pendingRef.current.delete(id);
      if (data.ok) {
        pending.resolve(data as Record<string, unknown>);
      } else {
        pending.reject(new Error(typeof data.error === "string" ? data.error : "操作失败"));
      }
    },
    [],
  );

  const requestFromFrame = useCallback(
    (
      type: "scratch-load" | "scratch-export",
      payload: Record<string, unknown>,
      timeoutMs = REQUEST_TIMEOUT_MS,
    ): Promise<Record<string, unknown>> => {
      return new Promise((resolve, reject) => {
        const win = iframeRef.current?.contentWindow;
        if (!win) {
          reject(new Error("编辑器尚未就绪"));
          return;
        }
        const requestId = ++requestSeqRef.current;
        const timer = window.setTimeout(() => {
          pendingRef.current.delete(requestId);
          reject(new Error("编辑器响应超时，请重试"));
        }, timeoutMs);
        pendingRef.current.set(requestId, { resolve, reject, timer });
        win.postMessage({ type, requestId, ...payload }, window.location.origin);
      });
    },
    [],
  );

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const performSaveRef = useRef<
    (reason?: "manual" | "auto" | "close") => Promise<boolean>
  >(async () => false);

  const scheduleAutosave = useCallback(() => {
    if (!questionId) return;
    clearDebounce();
    const now = Date.now();
    if (dirtySinceRef.current === null) dirtySinceRef.current = now;
    const elapsed = now - dirtySinceRef.current;
    const delay = Math.max(
      0,
      Math.min(AUTOSAVE_DEBOUNCE_MS, AUTOSAVE_MAX_INTERVAL_MS - elapsed),
    );
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void performSaveRef.current("auto");
    }, delay);
  }, [questionId, clearDebounce]);

  const performSave = useCallback(
    async (reason: "manual" | "auto" | "close" = "manual"): Promise<boolean> => {
      if (!questionId || !readyRef.current) return false;

      if (activeSaveRef.current) {
        await activeSaveRef.current;
        if (reason === "auto") return false;
        if (!dirtyRef.current && reason !== "manual") return true;
      }

      if (reason !== "manual" && !dirtyRef.current) return true;

      clearDebounce();
      const task = (async () => {
        savingRef.current = true;
        setSaving(true);
        setSaveError(null);
        const seqAtStart = changeSeqRef.current;
        let shouldReschedule = false;
        try {
          const result = await requestFromFrame("scratch-export", {});
          const buffer = result.buffer;
          if (!(buffer instanceof ArrayBuffer)) throw new Error("作品导出格式错误");
          if (buffer.byteLength > MAX_SB3_BYTES) throw new Error("作品超过 20MB 上限");

          const res = await fetch(`${basePath}/api/scratch/drafts/${questionId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            body: buffer,
            cache: "no-store",
          });
          if (!res.ok) {
            let message = `保存失败（${res.status}）`;
            try {
              const body = await res.json();
              message = readApiErrorMessage(body, message);
            } catch {
              // 忽略非 JSON 错误体
            }
            throw new Error(message);
          }
          const body = (await res.json().catch(() => ({}))) as { updatedAt?: string };
          const parsed = body.updatedAt ? new Date(body.updatedAt) : new Date();
          const savedAt = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

          setLastSavedAt(savedAt);
          setRestoredAt(null);
          setSaveError(null);
          setRestoreError(null);

          if (changeSeqRef.current === seqAtStart) {
            dirtyRef.current = false;
            dirtySinceRef.current = null;
            setDirty(false);
          } else {
            // 导出/上传期间又有新改动，保持 dirty 并重新安排保存
            dirtyRef.current = true;
            dirtySinceRef.current = Date.now();
            setDirty(true);
            shouldReschedule = true;
          }
          return true;
        } catch (err) {
          const message = err instanceof Error ? err.message : "保存失败";
          setSaveError(message);
          dirtyRef.current = true;
          setDirty(true);
          if (dirtySinceRef.current === null) dirtySinceRef.current = Date.now();
          return false;
        } finally {
          savingRef.current = false;
          setSaving(false);
          if (shouldReschedule) scheduleAutosave();
        }
      })();

      activeSaveRef.current = task;
      try {
        return await task;
      } finally {
        if (activeSaveRef.current === task) activeSaveRef.current = null;
      }
    },
    [
      questionId,
      basePath,
      requestFromFrame,
      clearDebounce,
      scheduleAutosave,
    ],
  );

  useEffect(() => {
    performSaveRef.current = performSave;
  }, [performSave]);

  const onProjectChanged = useCallback(() => {
    if (!questionId || restoringRef.current) return;
    changeSeqRef.current += 1;
    dirtyRef.current = true;
    setDirty(true);
    setRestoredAt(null);
    scheduleAutosave();
  }, [questionId, scheduleAutosave]);

  const restoreDraft = useCallback(async () => {
    if (!draftUrl || restoreStartedRef.current) return;
    restoreStartedRef.current = true;
    restoringRef.current = true;
    setRestoring(true);
    setRestoreError(null);
    try {
      await requestFromFrame("scratch-load", { url: draftUrl }, 40000);
      const now = new Date();
      setRestoredAt(now);
      setLastSavedAt(null);
      dirtyRef.current = false;
      dirtySinceRef.current = null;
      setDirty(false);
      setRestoreError(null);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : "草稿加载失败");
    } finally {
      restoringRef.current = false;
      setRestoring(false);
    }
  }, [draftUrl, requestFromFrame]);

  useEffect(() => {
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Math.round(performance.now() - startedAt));
    }, 100);

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const win = iframeRef.current?.contentWindow;
      if (!win || event.source !== win) return;
      const data = event.data as {
        type?: unknown;
        requestId?: unknown;
        ok?: unknown;
        error?: unknown;
        message?: unknown;
        bridgeVersion?: unknown;
      } | null;
      if (!data || typeof data.type !== "string") return;

      if (data.type === "scratch-ready") {
        if (data.bridgeVersion !== 1) {
          window.clearInterval(timer);
          setEngineError("编辑器桥接版本不匹配，请刷新页面");
          setEngine("error");
          return;
        }
        readyRef.current = true;
        window.clearInterval(timer);
        setElapsedMs(Math.round(performance.now() - startedAt));
        setEngine("ready");
        if (draftUrl) void restoreDraft();
      } else if (data.type === "scratch-error") {
        window.clearInterval(timer);
        setEngineError(typeof data.message === "string" ? data.message : "");
        setEngine("error");
      } else if (data.type === "scratch-changed") {
        onProjectChanged();
      } else if (
        data.type === "scratch-load-result" ||
        data.type === "scratch-export-result"
      ) {
        settlePending(data);
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [draftUrl, restoreDraft, onProjectChanged, settlePending]);

  useEffect(() => {
    return () => {
      clearDebounce();
      for (const pending of pendingRef.current.values()) {
        window.clearTimeout(pending.timer);
        pending.reject(new Error("页面已关闭"));
      }
      pendingRef.current.clear();
    };
  }, [clearDebounce]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current && !savingRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const handleClose = useCallback(async () => {
    if (closing) return;
    setClosing(true);
    try {
      if (questionId && readyRef.current && dirtyRef.current) {
        const ok = await performSave("close");
        if (!ok) {
          const proceed = window.confirm("草稿尚未保存，仍要返回题目吗？");
          if (!proceed) return;
        }
      }
      router.push(closeHref);
    } finally {
      setClosing(false);
    }
  }, [closing, questionId, performSave, router, closeHref]);

  const handleManualSave = useCallback(() => {
    void performSave("manual");
  }, [performSave]);

  const handleSwitchQuestion = useCallback(
    async (no: number) => {
      if (!question || no === question.no || switching || closing) return;
      const target = codingQuestions.find((q) => q.no === no);
      if (!target) return;
      setSwitching(true);
      try {
        if (readyRef.current && dirtyRef.current) {
          const ok = await performSave("close");
          if (!ok && !window.confirm("草稿尚未保存，仍要切换到其他编程题吗？")) {
            return;
          }
        }
        router.push(target.href);
      } finally {
        setSwitching(false);
      }
    },
    [question, switching, closing, codingQuestions, performSave, router],
  );

  const handleEvaluate = useCallback(async () => {
    if (!questionId || !attemptId || evaluating || !readyRef.current) return;
    setEvaluating(true);
    setEvalError("");
    try {
      clearDebounce();
      if (activeSaveRef.current) await activeSaveRef.current;
      const result = await requestFromFrame("scratch-export", {}, 40000);
      const buffer = result.buffer;
      if (!(buffer instanceof ArrayBuffer)) throw new Error("作品导出格式错误");
      if (buffer.byteLength > MAX_SB3_BYTES) throw new Error("作品超过 20MB 上限");
      const res = await fetch(
        `${basePath}/api/scratch/submissions/${questionId}?attemptId=${encodeURIComponent(attemptId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: buffer,
          cache: "no-store",
        },
      );
      let body: { error?: unknown } & Partial<EvaluationView> = {};
      try {
        body = (await res.json()) as { error?: unknown } & Partial<EvaluationView>;
      } catch {
        // 忽略非 JSON 错误体
      }
      if (!res.ok) {
        throw new Error(readApiErrorMessage(body, `提交评分失败（${res.status}）`));
      }
      if (
        typeof body.id !== "string" ||
        typeof body.autoScore !== "number" ||
        typeof body.suggestedScore !== "number" ||
        typeof body.maxScore !== "number" ||
        !Array.isArray(body.checks)
      ) {
        throw new Error("评分接口返回格式错误");
      }
      setEvaluation(body as EvaluationView);
      setEvalPanelOpen(true);
      setConfirmError("");
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : "提交评分失败");
    } finally {
      setEvaluating(false);
    }
  }, [questionId, attemptId, evaluating, clearDebounce, requestFromFrame, basePath]);

  const handleConfirmScore = useCallback(
    async (score: number) => {
      if (!questionId || !attemptId || confirming) return;
      setConfirming(true);
      setConfirmError("");
      try {
        const res = await saveCodingScoreAction(attemptId, questionId, score);
        if (!res.ok) {
          setConfirmError(res.error.message);
          return;
        }
        setConfirmedScore(score);
      } catch {
        setConfirmError("分数确认失败，请重试");
      } finally {
        setConfirming(false);
      }
    },
    [questionId, attemptId, confirming],
  );

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const closeEvaluation = useCallback(() => {
    setEvalPanelOpen(false);
    setConfirmError("");
  }, []);

  let statusText = "";
  if (question) {
    if (restoring) statusText = "正在恢复草稿…";
    else if (saving) statusText = "保存中…";
    else if (saveError) statusText = "保存失败";
    else if (dirty) statusText = "未保存";
    else if (lastSavedAt) statusText = `已保存 ${formatClock(lastSavedAt)}`;
    else if (restoredAt) statusText = `已恢复 ${formatClock(restoredAt)}`;
    else statusText = "未保存";
  }

  const subtitle = question
    ? [paperTitle, `第 ${question.no} 题（${question.typeLabel} · ${question.score} 分）`]
        .filter(Boolean)
        .join(" · ")
    : "未关联题目";

  return (
    <div className="flex h-[100dvh] flex-col gap-3 p-3 md:p-4">
      <header className="flex shrink-0 items-center gap-2 md:gap-3">
        <button
          type="button"
          onClick={handleClose}
          disabled={closing}
          aria-label="关闭并返回题目"
          title="关闭并返回题目"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted disabled:opacity-50"
        >
          <Icon name="chevron-left" size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-medium">
            {question ? "在线编程" : "Scratch 编辑器"}
          </h1>
          <p className="truncate text-xs text-muted">{subtitle}</p>
        </div>
        {question && codingQuestions.length > 1 && (
          <select
            aria-label="切换本卷编程题"
            value={question.no}
            disabled={switching || closing}
            onChange={(e) => void handleSwitchQuestion(Number(e.target.value))}
            className="hidden min-h-9 max-w-[110px] shrink-0 rounded-lg border border-line bg-white px-2 text-xs outline-none focus:border-brand disabled:opacity-50 sm:block"
          >
            {codingQuestions.map((q) => (
              <option key={q.no} value={q.no}>
                {q.label}
              </option>
            ))}
          </select>
        )}
        {question && (
          <>
            <button
              type="button"
              onClick={() => setDrawerOpen((open) => !open)}
              aria-expanded={drawerOpen}
              aria-controls="lab-question-drawer"
              className={`min-h-9 shrink-0 rounded-lg border px-2.5 text-xs ${
                drawerOpen
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-line bg-white text-ink"
              }`}
            >
              {drawerOpen ? "收起题目" : "看题目"}
            </button>
            <span
              title={saveError ?? undefined}
              className={`max-w-[96px] shrink-0 truncate text-[11px] ${
                saveError ? "text-rose-600" : "text-muted"
              }`}
            >
              {statusText}
            </span>
            <button
              type="button"
              onClick={handleManualSave}
              disabled={saving || restoring || engine !== "ready"}
              className="min-h-9 shrink-0 rounded-lg bg-brand px-3 text-xs text-white disabled:opacity-50"
            >
              {saving ? "保存中…" : saveError ? "重试" : "保存"}
            </button>
          </>
        )}
      </header>

      {restoreError && (
        <p
          role="alert"
          className="shrink-0 rounded-lg border border-warn/40 bg-warn/5 px-3 py-2 text-[11px] leading-5 text-warn"
        >
          草稿加载失败（{restoreError}），已使用默认项目，可继续编辑并保存。
        </p>
      )}

      {evalError && (
        <p
          role="alert"
          className="shrink-0 rounded-lg border border-warn/40 bg-warn/5 px-3 py-2 text-[11px] leading-5 text-warn"
        >
          提交评分失败：{evalError}
        </p>
      )}

      {!question && (
        <p className="shrink-0 rounded-lg bg-page px-3 py-2 text-[11px] leading-5 text-muted">
          未找到对应编程题，当前不会保存草稿。可直接体验 Scratch 编辑器，关闭后返回列表。
        </p>
      )}

      <p className="shrink-0 rounded-lg bg-page px-3 py-2 text-[11px] leading-5 text-muted landscape:hidden">
        建议横屏使用。竖屏下积木区与舞台会非常拥挤。
      </p>

      <ScratchFrame
        frameRef={iframeRef}
        state={engine}
        elapsedMs={elapsedMs}
        error={engineError}
      />

      <div className="flex shrink-0 items-center justify-between gap-3">
        <p className="text-[11px] leading-5 text-muted">
          {question
            ? "草稿自动保存到本机；提交评分会生成一份作品快照。"
            : "当前未关联题目，编辑内容不会被保存。"}
        </p>
        {question && (
          <div className="flex shrink-0 items-center gap-2">
            {evaluation && (
              <button
                type="button"
                onClick={() => setEvalPanelOpen(true)}
                className="min-h-10 rounded-lg border border-line bg-white px-3 text-xs text-ink"
              >
                {confirmedScore != null
                  ? `上次提交 · 已确认 ${confirmedScore} 分`
                  : "查看最近提交"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleEvaluate()}
              disabled={!attemptId || engine !== "ready" || evaluating || restoring || saving}
              title={!attemptId ? "请从答题页或结果页进入后提交评分" : undefined}
              className="min-h-10 shrink-0 rounded-lg border border-brand/40 bg-brand/5 px-3 text-xs font-medium text-brand disabled:opacity-50"
            >
              {evaluating ? "检查中…" : "提交评分"}
            </button>
          </div>
        )}
      </div>

      <QuestionDrawer
        open={drawerOpen}
        question={question}
        onClose={closeDrawer}
        codingQuestions={codingQuestions}
        onSwitch={(no) => void handleSwitchQuestion(no)}
        switching={switching}
      />

      {evaluation && evalPanelOpen && question && (
        <EvaluationPanel
          evaluation={evaluation}
          questionNo={question.no}
          confirming={confirming}
          confirmedScore={confirmedScore}
          confirmError={confirmError}
          onClose={closeEvaluation}
          onConfirm={(score) => void handleConfirmScore(score)}
        />
      )}
    </div>
  );
}
