"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { backupAction } from "@/app/settings/actions";
import { Icon } from "@/components/Icon";
import { BASE_PATH } from "@/lib/base-path";

export interface BackupItemView {
  name: string;
  sizeLabel: string;
  createdAtLabel: string;
}

export function BackupCard({ backups }: { backups: BackupItemView[] }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const onBackup = () => {
    startTransition(async () => {
      const res = await backupAction();
      setMessage({ ok: res.ok, text: res.message });
      if (res.ok) router.refresh();
    });
  };

  return (
    <div className="rounded-2xl border border-line bg-white p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Icon name="download" size={18} />
          </span>
          <div>
            <h3 className="text-sm font-medium">数据备份</h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              在线热备份 SQLite（完整性校验通过后落盘），保留最近 10 份；备份不含 .uploads 草稿文件。
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBackup}
          disabled={pending}
          className="inline-flex shrink-0 min-h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-medium text-white disabled:opacity-50"
        >
          <Icon name="download" size={13} />
          {pending ? "备份中…" : "立即备份"}
        </button>
      </div>

      {message && (
        <pre
          className={`mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border px-3 py-2 text-[11px] leading-5 ${
            message.ok
              ? "border-good/30 bg-good/5 text-good"
              : "border-rose-200 bg-rose-50 text-rose-600"
          }`}
        >
          {message.text}
        </pre>
      )}

      <div className="mt-3">
        <p className="text-[11px] text-muted">已有备份（{backups.length}）</p>
        {backups.length === 0 ? (
          <p className="mt-1.5 rounded-lg border border-dashed border-line px-3 py-3 text-xs text-muted">
            暂无备份文件
          </p>
        ) : (
          <ul className="mt-1.5 divide-y divide-line rounded-lg border border-line">
            {backups.map((b) => (
              <li key={b.name} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-mono text-[11px] text-ink">{b.name}</p>
                  <p className="text-[11px] text-muted">
                    {b.createdAtLabel} · {b.sizeLabel}
                  </p>
                </div>
                <a
                  href={`${BASE_PATH}/settings/backup/${b.name}`}
                  className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] text-brand"
                >
                  下载
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
