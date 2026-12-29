#!/usr/bin/env bash
#
# SQLite 在线一致性热备份（可由 cron / systemd timer 定时调用）
# 用法：bash deploy/backup-db.sh
# 可用环境变量：APP_DIR BACKUP_DIR KEEP_BACKUPS
#
set -Eeuo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
KEEP_BACKUPS="${KEEP_BACKUPS:-10}"

cd "$APP_DIR"
mkdir -p "$BACKUP_DIR"

command -v python3 >/dev/null || { echo "缺少 python3，无法执行 SQLite 热备份" >&2; exit 1; }
[[ -f prisma/dev.db ]] || { echo "未找到 prisma/dev.db，跳过备份" >&2; exit 0; }

STAMP="$(date +%Y%m%d-%H%M%S)"
DEST="$BACKUP_DIR/dev-$STAMP.db"
python3 scripts/backup_sqlite.py --source prisma/dev.db --dest "$DEST"

# 保留最近 N 份 SQLite 备份，清理更早文件
ls -1t "$BACKUP_DIR"/dev-*.db 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
echo "SQLite 定时备份完成：$DEST（保留最近 $KEEP_BACKUPS 份）"
