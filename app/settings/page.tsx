import Link from "next/link";
import { Icon } from "@/components/Icon";
import { attemptRepository } from "@/lib/data";
import { listBackups } from "@/lib/data/maintenance";
import { formatDateTime } from "@/lib/domain/format";
import { BackupCard, type BackupItemView } from "@/components/BackupCard";
import { ClearDataCard } from "@/components/ClearDataCard";
import { DesktopOnlyGate } from "@/components/DesktopOnlyGate";
import { requirePageRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export default async function SettingsPage() {
  const admin = await requirePageRole(["admin"], "/settings");
  const [stats, backups] = await Promise.all([
    attemptRepository.userDataStats(admin.id),
    listBackups(),
  ]);
  const backupViews: BackupItemView[] = backups.map((b) => ({
    name: b.name,
    sizeLabel: formatBytes(b.sizeBytes),
    createdAtLabel: formatDateTime(new Date(b.createdAt)),
  }));

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="返回"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs tracking-wide text-muted">维护者入口</p>
          <h1 className="mt-0.5 text-base font-medium md:text-lg">设置</h1>
        </div>
      </header>

      <DesktopOnlyGate>
        <p className="mt-4 rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
          这里放本机数据维护与题库维护：清理做题记录、数据备份、试卷信息与题目内容修正。题库唯一事实来源仍是
          data/ 下的 JSON，所有修改只写 JSON 再校验入库，不会直接改数据库。
        </p>

        <section className="mt-5">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-sm font-medium">数据维护</h2>
            <span className="text-[11px] text-muted">本机 SQLite 与 .uploads 存档</span>
          </div>
          <div className="mt-2 grid gap-3 lg:grid-cols-2">
            <ClearDataCard stats={stats} />
            <BackupCard backups={backupViews} />
          </div>
        </section>
        <Link
          href="/settings/users"
          className="mt-4 flex items-center justify-between rounded-xl border border-line bg-white p-4 text-sm hover:border-brand/40"
        >
          账号与家长关联
          <Icon name="arrow-right" size={15} className="text-muted" />
        </Link>

        <section className="mt-5">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-sm font-medium">内容维护</h2>
            <span className="text-[11px] text-muted">仅电脑端</span>
          </div>
          <Link
            href="/settings/review"
            className="mt-2 flex items-center justify-between gap-4 rounded-2xl border border-line bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-sm md:p-5"
          >
            <div className="flex items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Icon name="pencil" size={18} />
              </span>
              <div>
                <h3 className="text-sm font-medium">题库维护</h3>
                <p className="mt-1 text-xs leading-5 text-muted">
                  进入试卷工作台：修改标题、标签等基本信息，或逐题修正题干 / 选项 / 答案 / 解析；写回 JSON 后自动校验并重新入库。
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-sm text-brand">
              进入 <Icon name="arrow-right" size={15} />
            </span>
          </Link>
        </section>
      </DesktopOnlyGate>
    </main>
  );
}
