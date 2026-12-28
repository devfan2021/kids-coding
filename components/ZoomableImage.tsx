"use client";

import { useEffect, useState } from "react";

/**
 * 题目里的图片（尤其编程题的积木/舞台截图）在手机上很小，
 * 点一下全屏放大，点遮罩或 Esc 关闭。仅客户端交互，不改数据结构。
 */
export function ZoomableImage({ src, className = "" }: { src: string; className?: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="查看大图"
        className="my-2 block w-fit max-w-full cursor-zoom-in"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          className={`block max-w-full rounded-lg border border-line bg-white ${className}`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="图片大图"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt=""
            className="max-h-[92vh] max-w-[96vw] rounded-lg bg-white object-contain"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="关闭"
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-xl leading-none text-ink"
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
