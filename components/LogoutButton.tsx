"use client";

import { useState, useTransition } from "react";
import { logoutAction } from "@/app/login/actions";

/** 首页「退出」入口：先弹二次确认，避免误触把登录态清掉 */
export function LogoutButton() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const close = () => {
    if (!pending) setOpen(false);
  };

  const confirmLogout = () => {
    startTransition(async () => {
      await logoutAction();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] text-muted hover:text-brand"
      >
        退出
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onClick={close}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-dialog-title"
            className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-rose-500">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <path d="m16 17 5-5-5-5" />
                  <path d="M21 12H9" />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="logout-dialog-title" className="text-base font-semibold text-ink">
                  确认退出登录？
                </h2>
                <p className="mt-1 text-xs leading-5 text-muted">
                  退出后需要重新输入账号密码才能继续做题；已保存的作答、草稿与收藏不会丢失。
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                disabled={pending}
                aria-label="关闭"
                className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg leading-none text-muted transition-colors hover:bg-page disabled:opacity-40"
              >
                ×
              </button>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={close}
                disabled={pending}
                className="min-h-11 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-page disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                disabled={pending}
                className="min-h-11 rounded-xl bg-rose-500 px-5 text-sm font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                {pending ? "正在退出…" : "确认退出"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
