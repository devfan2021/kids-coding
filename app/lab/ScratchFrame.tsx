"use client";

import type { RefObject } from "react";
import { BASE_PATH } from "@/lib/base-path";

type State = "loading" | "ready" | "error";

interface Props {
  frameRef: RefObject<HTMLIFrameElement | null>;
  state: State;
  elapsedMs: number;
  error?: string;
}

/** 用 iframe 隔离自托管的 scratch-gui，避免其 18MB bundle 进入站点主包 */
export function ScratchFrame({ frameRef, state, elapsedMs, error = "" }: Props) {
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-line bg-white">
      <iframe
        ref={frameRef}
        src={`${BASE_PATH}/scratch-host.html?lang=zh-cn`}
        title="Scratch 编辑器"
        allow="fullscreen; clipboard-read; clipboard-write"
        className="h-full w-full border-0"
      />

      {state === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/90">
          <p className="text-sm text-muted">编辑器加载中…</p>
          <p className="text-xs tabular-nums text-muted">{(elapsedMs / 1000).toFixed(1)}s</p>
        </div>
      )}

      {state === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-white/95 px-6 text-center">
          <p className="text-sm font-medium">编辑器加载失败</p>
          <p className="text-xs text-muted">{error || "请检查 public/scratch 是否已安装"}</p>
        </div>
      )}

      {state === "ready" && (
        <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/60 px-2 py-1 text-[11px] tabular-nums text-white">
          就绪 {(elapsedMs / 1000).toFixed(1)}s
        </div>
      )}
    </div>
  );
}
