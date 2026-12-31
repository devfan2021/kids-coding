"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearUserDataAction, type ClearDataResult } from "@/app/settings/actions";
import { Icon } from "@/components/Icon";
import type { UserDataStats } from "@/lib/data/repository";

export function ClearDataCard({ stats }: { stats: UserDataStats }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [word, setWord] = useState("");
  const [result, setResult] = useState<ClearDataResult | null>(null);
  const [pending, startTransition] = useTransition();

  const onConfirm = () => {
    if (word.trim() !== "清空") return;
    startTransition(async () => {
      const res = await clearUserDataAction();
      setResult(res);
      if (res.ok) {
        setConfirming(false);
        setWord("");
        router.refresh();
      }
    });
  };

  return (
    <div className="rounded-2xl border border-line bg-white p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
            <Icon name="trash-2" size={18} />
          </span>
          <div>
            <h3 className="text-sm font-medium">清理做题记录</h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              清空全部作答、草稿与编程提交（全量，不可恢复）；收藏夹保留。
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-500">
          危险操作
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border border-line bg-page/60 px-2 py-2">
          <p className="text-base font-semibold">{stats.attempts}</p>
          <p className="text-[11px] text-muted">作答记录</p>
        </div>
        <div className="rounded-xl border border-line bg-page/60 px-2 py-2">
          <p className="text-base font-semibold">{stats.drafts}</p>
          <p className="text-[11px] text-muted">编程草稿</p>
        </div>
        <div className="rounded-xl border border-line bg-page/60 px-2 py-2">
          <p className="text-base font-semibold">{stats.submissions}</p>
          <p className="text-[11px] text-muted">编程提交</p>
        </div>
      </div>

      {!confirming ? (
        <button
          type="button"
          onClick={() => {
            setResult(null);
            setConfirming(true);
          }}
          className="mt-3 min-h-10 rounded-full border border-rose-300 bg-rose-50 px-4 text-xs font-medium text-rose-600"
        >
          清理做题记录
        </button>
      ) : (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3">
          <p className="text-xs leading-5 text-rose-700">
            将删除 {stats.attempts} 条作答、{stats.drafts} 个草稿、{stats.submissions} 个提交及其磁盘存档，
            错题本与练习记录会同步清空，且无法恢复。请输入「清空」确认：
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={word}
              onChange={(e) => setWord(e.target.value)}
              placeholder="输入 清空"
              className="min-h-9 w-36 rounded-lg border border-line bg-white px-3 text-xs outline-none focus:border-rose-400"
            />
            <button
              type="button"
              disabled={word.trim() !== "清空" || pending}
              onClick={onConfirm}
              className="min-h-9 rounded-full bg-rose-500 px-4 text-xs font-medium text-white disabled:opacity-40"
            >
              {pending ? "清理中…" : "确认清空"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                setWord("");
              }}
              className="min-h-9 rounded-full border border-line px-3 text-xs text-muted"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {result && (
        <p
          className={`mt-3 text-xs leading-5 ${
            result.ok ? "text-good" : "text-rose-600"
          }`}
        >
          {result.ok
            ? `已清空：作答 ${result.deleted?.attempts ?? 0} 条、草稿 ${result.deleted?.drafts ?? 0} 个、提交 ${result.deleted?.submissions ?? 0} 个。`
            : `清理失败：${result.error?.message ?? "未知错误"}`}
        </p>
      )}
    </div>
  );
}
