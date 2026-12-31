import { readdir, stat, unlink } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { runCommand } from "./run-command";

const BACKUP_DIR = join(process.cwd(), "backups");
const BACKUP_NAME_RE = /^dev-\d{8}-\d{6}\.db$/;

export interface BackupMeta {
  name: string;
  sizeBytes: number;
  createdAt: string;
}

/** 扫描 backups/ 下由备份脚本产出的 SQLite 备份，按时间倒序 */
export async function listBackups(): Promise<BackupMeta[]> {
  try {
    const names = await readdir(BACKUP_DIR);
    const files = names.filter((name) => BACKUP_NAME_RE.test(name));
    const metas = await Promise.all(
      files.map(async (name) => {
        const info = await stat(join(BACKUP_DIR, name));
        return {
          name,
          sizeBytes: info.size,
          createdAt: info.mtime.toISOString(),
        };
      }),
    );
    return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

export interface RunBackupResult {
  ok: boolean;
  file?: string;
  message: string;
}

/** 复现 deploy/backup-db.sh：在线热备份 SQLite 并按 KEEP_BACKUPS 轮转 */
export async function runBackup(): Promise<RunBackupResult> {
  const script = join(process.cwd(), "deploy", "backup-db.sh");
  const result = await runCommand("bash", [script], { cwd: process.cwd() });
  if (result.error) {
    return { ok: false, message: result.error };
  }
  if (result.code !== 0) {
    return {
      ok: false,
      message: (result.stderr || result.stdout || `备份脚本退出码 ${result.code}`).trim(),
    };
  }
  const match = /dev-\d{8}-\d{6}\.db/.exec(result.stdout);
  return {
    ok: true,
    file: match?.[0],
    message: (result.stdout || "备份完成").trim(),
  };
}

export interface DeleteBackupResult {
  ok: boolean;
  message: string;
}

/** 删除 backups/ 下符合命名规则的 .db，防止路径穿越 */
export async function deleteBackup(name: string): Promise<DeleteBackupResult> {
  const file = resolveBackupFile(name);
  if (!file) return { ok: false, message: "非法备份文件名" };
  try {
    await unlink(file);
    return { ok: true, message: `已删除备份：${name}` };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { ok: false, message: "备份不存在或已删除" };
    }
    return { ok: false, message: err instanceof Error ? err.message : "删除失败" };
  }
}

/** 仅允许下载 backups/ 下符合命名规则的 .db，防止路径穿越 */
export function resolveBackupFile(name: string): string | null {
  if (!BACKUP_NAME_RE.test(name)) return null;
  const file = normalize(join(BACKUP_DIR, name));
  if (!file.startsWith(BACKUP_DIR + sep)) return null;
  return file;
}
