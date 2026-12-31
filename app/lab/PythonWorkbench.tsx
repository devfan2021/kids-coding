"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveCodingScoreAction } from "@/app/actions";
import { readApiErrorMessage } from "@/lib/domain/errors";
import { Icon } from "@/components/Icon";
import type { PythonRunResult, TurtleOp } from "@/lib/domain/python";
import type { LabQuestionView } from "@/lib/view/adapters";
import { PythonEditor } from "./PythonEditor";
import { PythonScorePanel, type PythonEvaluationView } from "./PythonScorePanel";
import { QuestionDrawer } from "./QuestionDrawer";
import { TurtleCanvas } from "./TurtleCanvas";

const AUTOSAVE_DEBOUNCE_MS = 3000;
const AUTOSAVE_MAX_INTERVAL_MS = 20000;
const RUN_TIMEOUT_MS = 10000;

type RuntimeState = "loading" | "ready" | "error";

interface QuestionSwitchItem {
  no: number;
  label: string;
  href: string;
}

interface Props {
  paperTitle: string | null;
  question: LabQuestionView | null;
  closeHref: string;
  attemptId: string | null;
  basePath: string;
  initialCode: string;
  initialStdin: string;
  initialUpdatedAt: string | null;
  codingQuestions?: QuestionSwitchItem[];
  initialEvaluation?: PythonEvaluationView | null;
  initialConfirmedScore?: number | null;
}

function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function parseDate(raw: string | null): Date | null {
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function PythonWorkbench({
  paperTitle,
  question,
  closeHref,
  attemptId,
  basePath,
  initialCode,
  initialStdin,
  initialUpdatedAt,
  codingQuestions = [],
  initialEvaluation = null,
  initialConfirmedScore = null,
}: Props) {
  const router = useRouter();
  const questionId = question?.id ?? null;

  const codeRef = useRef(initialCode);
  const stdinRef = useRef(initialStdin);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const changeSeqRef = useRef(0);
  const dirtySinceRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const activeSaveRef = useRef<Promise<boolean> | null>(null);
  const performSaveRef = useRef<
    (reason?: "manual" | "auto" | "close") => Promise<boolean>
  >(async () => false);

  const workerRef = useRef<Worker | null>(null);
  const spawnWorkerRef = useRef<(() => void) | null>(null);
  const runSeqRef = useRef(0);
  const activeRunRef = useRef<{ id: number; timeout: number } | null>(null);
  const runtimeStartedAtRef = useRef(0);
  const runResultRef = useRef<PythonRunResult | null>(null);

  const initialRestoredAt = parseDate(initialUpdatedAt);

  const [stdin, setStdin] = useState(initialStdin);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [restoredAt, setRestoredAt] = useState<Date | null>(initialRestoredAt);
  const [closing, setClosing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [evalPanelOpen, setEvalPanelOpen] = useState(false);

  const [runtime, setRuntime] = useState<RuntimeState>("loading");
  const [runtimeError, setRuntimeError] = useState("");
  const [runtimeElapsedMs, setRuntimeElapsedMs] = useState(0);
  const [running, setRunning] = useState(false);
  const [runElapsedMs, setRunElapsedMs] = useState(0);
  const [runResult, setRunResult] = useState<PythonRunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState("");
  const [evaluation, setEvaluation] = useState<PythonEvaluationView | null>(
    initialEvaluation,
  );
  const [confirming, setConfirming] = useState(false);
  const [confirmedScore, setConfirmedScore] = useState<number | null>(
    initialConfirmedScore,
  );
  const [confirmError, setConfirmError] = useState("");

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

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
      if (!questionId) return false;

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
          const res = await fetch(`${basePath}/api/python/drafts/${questionId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: codeRef.current, stdin: stdinRef.current }),
            cache: "no-store",
          });
          if (!res.ok) {
            let message = `保存失败（${res.status}）`;
            try {
              const body = (await res.json()) as { error?: unknown };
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

          if (changeSeqRef.current === seqAtStart) {
            dirtyRef.current = false;
            dirtySinceRef.current = null;
            setDirty(false);
          } else {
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
    [questionId, basePath, clearDebounce, scheduleAutosave],
  );

  useEffect(() => {
    performSaveRef.current = performSave;
  }, [performSave]);

  const markDirty = useCallback(() => {
    if (!questionId) return;
    changeSeqRef.current += 1;
    dirtyRef.current = true;
    setDirty(true);
    setRestoredAt(null);
    scheduleAutosave();
  }, [questionId, scheduleAutosave]);

  const handleCodeChange = useCallback(
    (next: string) => {
      codeRef.current = next;
      markDirty();
    },
    [markDirty],
  );

  const handleStdinChange = useCallback(
    (next: string) => {
      stdinRef.current = next;
      setStdin(next);
      markDirty();
    },
    [markDirty],
  );

  const spawnWorker = useCallback(() => {
    const existing = workerRef.current;
    if (existing) {
      existing.terminate();
      workerRef.current = null;
    }
    if (activeRunRef.current) {
      window.clearTimeout(activeRunRef.current.timeout);
      activeRunRef.current = null;
    }
    setRunning(false);
    setRuntime("loading");
    setRuntimeError("");
    runtimeStartedAtRef.current = performance.now();
    setRuntimeElapsedMs(0);

    let worker: Worker;
    try {
      worker = new Worker(`${basePath}/python/python-worker.js`);
    } catch (err) {
      setRuntime("error");
      setRuntimeError(err instanceof Error ? err.message : "无法创建 Python 运行线程");
      return;
    }
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent) => {
      if (workerRef.current !== worker) return;
      const data = event.data as {
        type?: unknown;
        id?: unknown;
        ok?: unknown;
        stdout?: unknown;
        stderr?: unknown;
        turtle?: unknown;
        durationMs?: unknown;
        error?: unknown;
      } | null;
      if (!data || typeof data.type !== "string") return;

      if (data.type === "ready") {
        setRuntimeElapsedMs(performance.now() - runtimeStartedAtRef.current);
        setRuntime("ready");
        return;
      }
      if (data.type === "init-error") {
        setRuntime("error");
        setRuntimeError(
          typeof data.error === "string" && data.error
            ? data.error
            : "Python 运行时加载失败",
        );
        return;
      }
      if (data.type === "result") {
        const active = activeRunRef.current;
        const id = Number(data.id);
        if (!active || active.id !== id) return;
        window.clearTimeout(active.timeout);
        activeRunRef.current = null;
        setRunning(false);

        const result: PythonRunResult = {
          ok: Boolean(data.ok),
          stdout: typeof data.stdout === "string" ? data.stdout : "",
          stderr: typeof data.stderr === "string" ? data.stderr : "",
          turtle: Array.isArray(data.turtle) ? (data.turtle as TurtleOp[]) : [],
          durationMs: typeof data.durationMs === "number" ? data.durationMs : 0,
        };
        runResultRef.current = result;
        setRunResult(result);
        setRunError(null);
        return;
      }
      if (data.type === "fatal") {
        const active = activeRunRef.current;
        if (active) {
          window.clearTimeout(active.timeout);
          activeRunRef.current = null;
        }
        setRunning(false);
        setRunError(
          typeof data.error === "string" && data.error ? data.error : "Python 运行时异常",
        );
      }
    };

    worker.onerror = (event) => {
      if (workerRef.current !== worker) return;
      worker.terminate();
      workerRef.current = null;
      if (activeRunRef.current) {
        window.clearTimeout(activeRunRef.current.timeout);
        activeRunRef.current = null;
      }
      setRunning(false);
      const message = event.message || "Python 运行线程加载失败";
      setRuntime("error");
      setRuntimeError(message);
      setRunError(message);
    };

    worker.postMessage({ type: "init", basePath });
  }, [basePath]);

  useEffect(() => {
    spawnWorkerRef.current = spawnWorker;
    spawnWorker();
    return () => {
      spawnWorkerRef.current = null;
      const worker = workerRef.current;
      workerRef.current = null;
      worker?.terminate();
      if (activeRunRef.current) {
        window.clearTimeout(activeRunRef.current.timeout);
        activeRunRef.current = null;
      }
    };
  }, [spawnWorker]);

  useEffect(() => {
    if (runtime !== "loading") return;
    const timer = window.setInterval(() => {
      setRuntimeElapsedMs(performance.now() - runtimeStartedAtRef.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [runtime]);

  useEffect(() => {
    if (!running) return;
    const started = performance.now();
    setRunElapsedMs(0);
    const timer = window.setInterval(() => {
      setRunElapsedMs(performance.now() - started);
    }, 100);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    return () => {
      clearDebounce();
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

  const handleRun = useCallback(() => {
    if (running) return;
    const worker = workerRef.current;
    if (runtime !== "ready" || !worker) return;

    const id = ++runSeqRef.current;
    const timeout = window.setTimeout(() => {
      if (!activeRunRef.current || activeRunRef.current.id !== id) return;
      activeRunRef.current = null;
      setRunning(false);
      setRunError("运行超时（10 秒），已停止。请检查是否有死循环。");
      runResultRef.current = null;
      setRunResult(null);
      const current = workerRef.current;
      workerRef.current = null;
      current?.terminate();
      spawnWorkerRef.current?.();
    }, RUN_TIMEOUT_MS);

    activeRunRef.current = { id, timeout };
    setRunning(true);
    setRunError(null);
    runResultRef.current = null;
    setRunResult(null);
    setRunElapsedMs(0);
    worker.postMessage({
      type: "run",
      id,
      code: codeRef.current,
      stdin: stdinRef.current,
    });
  }, [running, runtime]);

  const handleStop = useCallback(() => {
    if (!running) return;
    if (activeRunRef.current) {
      window.clearTimeout(activeRunRef.current.timeout);
      activeRunRef.current = null;
    }
    setRunning(false);
    setRunError("已停止运行。");
    runResultRef.current = null;
    setRunResult(null);
    const worker = workerRef.current;
    workerRef.current = null;
    worker?.terminate();
    spawnWorkerRef.current?.();
  }, [running]);

  const handleClose = useCallback(async () => {
    if (closing) return;
    setClosing(true);
    try {
      if (questionId && dirtyRef.current) {
        const ok = await performSaveRef.current("close");
        if (!ok) {
          const proceed = window.confirm("草稿尚未保存，仍要返回题目吗？");
          if (!proceed) return;
        }
      }
      router.push(closeHref);
    } finally {
      setClosing(false);
    }
  }, [closing, questionId, router, closeHref]);

  const handleManualSave = useCallback(() => {
    void performSaveRef.current("manual");
  }, []);

  const handleSwitchQuestion = useCallback(
    async (no: number) => {
      if (!question || no === question.no || switching || closing) return;
      const target = codingQuestions.find((q) => q.no === no);
      if (!target) return;
      setSwitching(true);
      try {
        if (dirtyRef.current) {
          const ok = await performSaveRef.current("close");
          if (!ok && !window.confirm("草稿尚未保存，仍要切换到其他编程题吗？")) {
            return;
          }
        }
        router.push(target.href);
      } finally {
        setSwitching(false);
      }
    },
    [question, switching, closing, codingQuestions, router],
  );

  const handleEvaluate = useCallback(async () => {
    if (!questionId || !attemptId || evaluating) return;
    setEvaluating(true);
    setEvalError("");
    try {
      clearDebounce();
      const saved = await performSaveRef.current("manual");
      if (!saved) throw new Error("草稿保存失败，无法提交评分，请先重试保存");

      const last = runResultRef.current;
      const res = await fetch(
        `${basePath}/api/python/submissions/${questionId}?attemptId=${encodeURIComponent(attemptId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: codeRef.current,
            stdin: stdinRef.current,
            stdout: last?.stdout ?? "",
            stderr: last?.stderr ?? "",
          }),
          cache: "no-store",
        },
      );
      let body: { error?: unknown } & Partial<PythonEvaluationView> = {};
      try {
        body = (await res.json()) as { error?: unknown } & Partial<PythonEvaluationView>;
      } catch {
        // 忽略非 JSON 错误体
      }
      if (!res.ok) {
        throw new Error(readApiErrorMessage(body, `提交评分失败（${res.status}）`));
      }
      if (
        typeof body.id !== "string" ||
        typeof body.maxScore !== "number" ||
        typeof body.createdAt !== "string"
      ) {
        throw new Error("提交接口返回格式错误");
      }
      setEvaluation(body as PythonEvaluationView);
      setEvalPanelOpen(true);
      setConfirmError("");
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : "提交评分失败");
    } finally {
      setEvaluating(false);
    }
  }, [questionId, attemptId, evaluating, clearDebounce, basePath]);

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
    if (saving) statusText = "保存中…";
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

  const turtleOps = runResult?.turtle ?? [];

  return (
    <div className="flex min-h-[100dvh] flex-col gap-3 p-3 md:p-4 lg:h-[100dvh] lg:overflow-hidden">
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
          <h1 className="truncate text-sm font-medium">Python 编辑器</h1>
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
                saveError ? "text-red-600" : "text-muted"
              }`}
            >
              {statusText}
            </span>
            <button
              type="button"
              onClick={handleManualSave}
              disabled={saving || closing}
              className="min-h-9 shrink-0 rounded-lg bg-brand px-3 text-xs text-white disabled:opacity-50"
            >
              {saving ? "保存中…" : saveError ? "重试" : "保存"}
            </button>
          </>
        )}
      </header>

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
          未找到对应编程题，当前不会保存草稿。关闭后返回列表。
        </p>
      )}

      <main className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2">
            <span className="text-xs font-medium">代码</span>
            <span className="text-[11px] text-muted">main.py</span>
          </div>
          <div className="h-[42dvh] min-h-[220px] lg:h-auto lg:min-h-0 lg:flex-1">
            <PythonEditor
              initialCode={initialCode}
              onChange={handleCodeChange}
              readOnly={running}
            />
          </div>
        </section>

        <div className="flex min-h-0 flex-col gap-3">
          <section className="shrink-0 rounded-xl border border-line bg-white p-3">
            <label htmlFor="python-stdin" className="text-xs font-medium">
              运行输入
            </label>
            <p className="mt-0.5 text-[11px] text-muted">
              每行对应一次 input()，没有输入时留空。
            </p>
            <textarea
              id="python-stdin"
              value={stdin}
              onChange={(e) => handleStdinChange(e.target.value)}
              rows={3}
              spellCheck={false}
              placeholder="例如：36"
              className="mt-2 w-full resize-y rounded-lg border border-line bg-white px-2.5 py-2 font-mono text-xs leading-5 outline-none focus:border-brand"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRun}
                disabled={runtime !== "ready" || running}
                className="min-h-10 rounded-lg bg-brand px-4 text-xs font-medium text-white disabled:opacity-50"
              >
                {running ? "运行中…" : "运行代码"}
              </button>
              <button
                type="button"
                onClick={handleStop}
                disabled={!running}
                className="min-h-10 rounded-lg border border-line bg-white px-3 text-xs text-ink disabled:opacity-40"
              >
                停止
              </button>
              <span className="text-[11px] text-muted">
                {runtime === "loading" && (
                  <>Python 环境加载中… {(runtimeElapsedMs / 1000).toFixed(1)}s</>
                )}
                {runtime === "ready" && running && (
                  <>运行中 {(runElapsedMs / 1000).toFixed(1)}s</>
                )}
                {runtime === "ready" && !running && "Python 环境就绪"}
              </span>
              {runtime === "error" && (
                <button
                  type="button"
                  onClick={() => {
                    setRunError(null);
                    spawnWorker();
                  }}
                  className="min-h-9 rounded-lg border border-line bg-white px-2.5 text-[11px] text-ink"
                >
                  重试加载
                </button>
              )}
            </div>
            {runtime === "error" && (
              <p role="alert" className="mt-2 text-[11px] leading-5 text-red-600">
                Python 环境加载失败：{runtimeError || "请检查 public/python/pyodide 是否已安装"}
              </p>
            )}
            {runError && (
              <p role="alert" className="mt-2 text-[11px] leading-5 text-warn">
                {runError}
              </p>
            )}
          </section>

          {turtleOps.length > 0 && (
            <section className="shrink-0 rounded-xl border border-line bg-white p-3">
              <h2 className="mb-2 text-xs font-medium">绘图结果</h2>
              <TurtleCanvas ops={turtleOps} />
            </section>
          )}

          <section className="flex min-h-[160px] flex-1 flex-col overflow-hidden rounded-xl border border-line bg-white">
            <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2">
              <span className="text-xs font-medium">运行输出</span>
              {runResult && (
                <span className="text-[11px] text-muted">
                  用时 {(runResult.durationMs / 1000).toFixed(2)}s
                </span>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3">
              {!runResult && !running && !runError && (
                <p className="text-[11px] leading-5 text-muted">
                  点击「运行代码」后，输出会显示在这里。
                </p>
              )}
              {running && (
                <p className="text-[11px] leading-5 text-muted">代码运行中…</p>
              )}
              {runResult && (
                <div className="space-y-2">
                  {runResult.stdout ? (
                    <pre className="whitespace-pre-wrap break-words rounded-lg bg-page p-2 text-[11px] leading-5 text-ink">
                      {runResult.stdout}
                    </pre>
                  ) : null}
                  {runResult.stderr ? (
                    <pre className="whitespace-pre-wrap break-words rounded-lg bg-red-50 p-2 text-[11px] leading-5 text-red-600">
                      {runResult.stderr}
                    </pre>
                  ) : null}
                  {!runResult.stdout && !runResult.stderr && runResult.ok && (
                    <p className="text-[11px] leading-5 text-muted">
                      程序运行完成，没有输出。
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <p className="text-[11px] leading-5 text-muted">
          {question
            ? "代码与运行输入自动保存到本机；提交评分会生成一份不可修改的代码快照。"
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
              disabled={!attemptId || evaluating || saving || closing || running}
              title={!attemptId ? "请从答题页或结果页进入后提交评分" : undefined}
              className="min-h-10 shrink-0 rounded-lg border border-brand/40 bg-brand/5 px-3 text-xs font-medium text-brand disabled:opacity-50"
            >
              {evaluating ? "提交中…" : "提交评分"}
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
        <PythonScorePanel
          evaluation={evaluation}
          questionNo={question.no}
          basePath={basePath}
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
