"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Block, BlockRole } from "@/lib/view/adapters";

type ImageInline = { kind: "image"; src: string; index: number };
type TextInline = { kind: "text"; text: string };
type ParagraphRow = { kind: "paragraph"; inlines: (TextInline | ImageInline)[]; role?: BlockRole };

/** 渲染序列：代码块独立成行，连续的纯图片块合并成一行，文字块保持段落 */
type Row =
  | { kind: "code"; text: string; role?: BlockRole }
  | { kind: "images"; items: ImageInline[] }
  | ParagraphRow;

/**
 * 只负责把结构化块渲染出来：换展示方式时改这里即可。
 *
 * - 连续的多张图（如「声音资源 + 程序截图」）并排成一行，自动换行，横向留大间隔；
 *   小图不再一张占一行造成大片空白，大图放不下时自然退化为独占一行。
 * - 同一题（同一个 Blocks 实例）内的图片串成一个图集，放大后可左右切换。
 */
export function Blocks({ blocks, className = "" }: { blocks: Block[]; className?: string }) {
  const { rows, images } = useMemo(() => {
    const srcs: string[] = [];
    const rows: Row[] = [];
    let buffer: ImageInline[] = [];

    const flush = () => {
      if (buffer.length) {
        rows.push({ kind: "images", items: buffer });
        buffer = [];
      }
    };

    for (const block of blocks) {
      const onlyCode = block.inlines.length === 1 && block.inlines[0].kind === "code";
      if (onlyCode) {
        flush();
        const inline = block.inlines[0];
        rows.push({ kind: "code", text: inline.kind === "code" ? inline.text : "", role: block.role });
        continue;
      }
      const onlyImages = block.inlines.length > 0 && block.inlines.every((i) => i.kind === "image");
      if (onlyImages) {
        for (const inline of block.inlines) {
          if (inline.kind !== "image") continue;
          buffer.push({ kind: "image", src: inline.src, index: srcs.push(inline.src) - 1 });
        }
        continue;
      }
      flush();
      rows.push({
        kind: "paragraph",
        inlines: block.inlines.map((inline): TextInline | ImageInline => {
          if (inline.kind === "text") return inline;
          // 混排段落里出现代码时退化成普通文本，避免破坏段落结构
          if (inline.kind === "code") return { kind: "text", text: inline.text };
          return { kind: "image", src: inline.src, index: srcs.push(inline.src) - 1 };
        }),
        role: block.role,
      });
    }
    flush();

    return { rows, images: srcs };
  }, [blocks]);

  const [index, setIndex] = useState<number | null>(null);
  const total = images.length;

  useEffect(() => {
    if (index === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIndex(null);
      else if (e.key === "ArrowLeft") setIndex((i) => (i === null || i === 0 ? i : i - 1));
      else if (e.key === "ArrowRight") setIndex((i) => (i === null || i >= total - 1 ? i : i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [index, total]);

  const paragraphText = (row: ParagraphRow) =>
    row.inlines.map((inline) => (inline.kind === "text" ? inline.text : "")).join("");

  const renderParagraph = (row: ParagraphRow, key: number) => (
    <p key={key} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[15px] leading-7">
      {row.inlines.map((inline, j) =>
        inline.kind === "text" ? (
          <span key={j}>{inline.text}</span>
        ) : (
          <button
            key={j}
            type="button"
            onClick={() => setIndex(inline.index)}
            aria-label="查看大图"
            className="mx-1 my-1 inline-block max-w-full cursor-zoom-in align-middle"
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
  );

  const elements: ReactNode[] = [];
  for (let i = 0; i < rows.length; ) {
    const row = rows[i];

    if (row.kind === "paragraph" && row.role === "sampleLabel") {
      let j = i + 1;
      const values: string[] = [];
      while (j < rows.length) {
        const next = rows[j];
        if (next.kind === "paragraph" && next.role === "sample") {
          values.push(paragraphText(next));
          j += 1;
        } else {
          break;
        }
      }
      elements.push(
        <div key={i} className="rounded-xl border border-line bg-slate-50 px-4 py-3">
          <p className="text-xs font-medium text-muted">{paragraphText(row).replace(/[：:]$/, "")}</p>
          {values.length > 0 && (
            <div className="mt-1.5 space-y-1 font-mono text-[14px] leading-6 text-ink">
              {values.map((value, k) => (
                <p key={k} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                  {value}
                </p>
              ))}
            </div>
          )}
        </div>,
      );
      i = j;
      continue;
    }

    if (row.kind === "paragraph" && row.role === "tip") {
      let j = i + 1;
      const body: string[] = [];
      while (j < rows.length) {
        const next = rows[j];
        if (next.kind === "paragraph" && next.role === "tipBody") {
          body.push(paragraphText(next));
          j += 1;
        } else {
          break;
        }
      }
      const text = paragraphText(row);
      const match = text.match(/^(友情提示|温馨提示|提示|注意|说明)[：:]\s*([\s\S]*)$/);
      const label = match ? `${match[1]}：` : text;
      const inlineBody = match ? match[2].trim() : "";
      elements.push(
        <div key={i} className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3">
          <p className="text-sm font-semibold text-amber-800">{label}</p>
          {(inlineBody || body.length > 0) && (
            <div className="mt-1 space-y-1.5 text-[15px] leading-7 text-amber-950">
              {inlineBody && (
                <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{inlineBody}</p>
              )}
              {body.map((value, k) => (
                <p key={k} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                  {value}
                </p>
              ))}
            </div>
          )}
        </div>,
      );
      i = j;
      continue;
    }

    if (row.kind === "paragraph" && row.role === "title") {
      elements.push(
        <h3 key={i} className="text-lg font-semibold leading-8 text-ink">
          {paragraphText(row)}
        </h3>,
      );
      i += 1;
      continue;
    }

    if (row.kind === "paragraph" && row.role === "section") {
      elements.push(
        <h4 key={i} className="flex items-center gap-2 pt-1 text-[15px] font-semibold text-ink">
          <span className="h-4 w-1 shrink-0 rounded-full bg-brand" aria-hidden="true" />
          {paragraphText(row)}
        </h4>,
      );
      i += 1;
      continue;
    }

    if (row.kind === "code") {
      elements.push(
        <pre
          key={i}
          className="overflow-x-auto rounded-lg border border-line bg-slate-900 px-3 py-2 font-mono text-[13px] leading-6 text-slate-100"
        >
          {row.text}
        </pre>,
      );
    } else if (row.kind === "images") {
      elements.push(
        <div key={i} className="flex flex-wrap items-start gap-x-8 gap-y-4">
          {row.items.map((img) => (
            <button
              key={img.index}
              type="button"
              onClick={() => setIndex(img.index)}
              aria-label="查看大图"
              className="block min-w-0 max-w-full cursor-zoom-in"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.src}
                alt=""
                className="block max-w-full rounded-lg border border-line bg-white"
              />
            </button>
          ))}
        </div>,
      );
    } else {
      elements.push(renderParagraph(row, i));
    }
    i += 1;
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {elements}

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

          {/* 首张不显示上一张、末张不显示下一张，不做循环切换 */}
          {index > 0 && (
            <button
              type="button"
              aria-label="上一张"
              onClick={(e) => {
                e.stopPropagation();
                setIndex(index - 1);
              }}
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl leading-none text-ink"
            >
              ‹
            </button>
          )}
          {index < total - 1 && (
            <button
              type="button"
              aria-label="下一张"
              onClick={(e) => {
                e.stopPropagation();
                setIndex(index + 1);
              }}
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl leading-none text-ink"
            >
              ›
            </button>
          )}
          {total > 1 && (
            <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-xs tabular-nums text-white">
              {index + 1} / {total}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
