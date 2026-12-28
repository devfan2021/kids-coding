"use client";

import { useEffect, useMemo, useState } from "react";
import type { Block } from "@/lib/view/adapters";

/**
 * 只负责把结构化块渲染出来：换展示方式时改这里即可。
 * 同一题（同一个 Blocks 实例）内的图片会被串成一个图集，
 * 放大后可以左右切换，编程题的多张参考图不必反复关闭再点。
 */
export function Blocks({ blocks, className = "" }: { blocks: Block[]; className?: string }) {
  const { view, images } = useMemo(() => {
    const srcs: string[] = [];
    const rows = blocks.map((block) =>
      block.inlines.map((inline) => {
        if (inline.kind === "text") return inline;
        const index = srcs.push(inline.src) - 1;
        return { kind: "image" as const, src: inline.src, index };
      }),
    );
    return { view: rows, images: srcs };
  }, [blocks]);

  const [index, setIndex] = useState<number | null>(null);
  const total = images.length;

  useEffect(() => {
    if (index === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIndex(null);
      else if (total > 1 && e.key === "ArrowLeft") setIndex((i) => (i === null ? i : (i - 1 + total) % total));
      else if (total > 1 && e.key === "ArrowRight") setIndex((i) => (i === null ? i : (i + 1) % total));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [index, total]);

  return (
    <div className={`space-y-2 ${className}`}>
      {view.map((inlines, i) => (
        <p key={i} className="text-[15px] leading-7">
          {inlines.map((inline, j) =>
            inline.kind === "text" ? (
              <span key={j}>{inline.text}</span>
            ) : (
              <button
                key={j}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex(inline.index);
                }}
                aria-label="查看大图"
                className="my-2 block w-fit max-w-full cursor-zoom-in"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={inline.src}
                  alt=""
                  className="block max-w-full rounded-lg border border-line bg-white"
                />
              </button>
            ),
          )}
        </p>
      ))}

      {index !== null && images[index] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="图片大图"
          onClick={() => setIndex(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={images[index]}
            alt=""
            className="max-h-[92vh] max-w-[96vw] rounded-lg bg-white object-contain"
          />

          <button
            type="button"
            onClick={() => setIndex(null)}
            aria-label="关闭"
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-xl leading-none text-ink"
          >
            ×
          </button>

          {total > 1 && (
            <>
              <button
                type="button"
                aria-label="上一张"
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex((index - 1 + total) % total);
                }}
                className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl leading-none text-ink"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="下一张"
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex((index + 1) % total);
                }}
                className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl leading-none text-ink"
              >
                ›
              </button>
              <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-xs tabular-nums text-white">
                {index + 1} / {total}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
