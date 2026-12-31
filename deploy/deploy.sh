#!/usr/bin/env bash
#
# 少儿编程真题练习站 · 一键发布脚本
#
# 用法（在云主机上，仓库根目录执行）：
#   bash deploy/deploy.sh                # 拉代码 → 装依赖 → 同步题库 → 编辑器产物 → 构建 → 重启 → 健康检查
#   bash deploy/deploy.sh --nginx        # 额外校验并 reload nginx
#   bash deploy/deploy.sh --no-pull      # 已经在服务器上手动 git pull 过
#   bash deploy/deploy.sh --no-scratch   # 跳过 Scratch 编辑器静态产物（运维端不用 Scratch 在线编程时）
#   bash deploy/deploy.sh --no-python    # 跳过 Python 运行时静态产物（运维端不用 Python 在线编程时）
#   bash deploy/deploy.sh --dirty        # 允许工作区有未提交改动（仅调试用）
#   bash deploy/deploy.sh --allow-dev-dir # 在非生产目录发布（仅调试，需目录护栏放行）
#
# 目录护栏：默认只允许在 PROD_DIR（默认 /var/www/kids-coding-exam）发布，
# 防止在开发工作区（如 /root/paseo-agent/kids-coding）误跑导致 pm2 切错运行目录。
# 模型：nginx 只做反向代理，Node 进程常驻，代码目录不放进 nginx root。
# 可用环境变量覆盖：APP_DIR BRANCH APP_NAME PORT BASE_PATH SERVICE_MANAGER BACKUP_DIR KEEP_BACKUPS PROD_DIR
#
set -Eeuo pipefail

# ------------------------------------------------------------------ 配置
APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-main}"
APP_NAME="${APP_NAME:-kids-coding-exam}"
PORT="${PORT:-3000}"
BASE_PATH="${BASE_PATH:-}"
SERVICE_MANAGER="${SERVICE_MANAGER:-pm2}"   # pm2 | systemd | none
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
KEEP_BACKUPS="${KEEP_BACKUPS:-10}"
HEALTH_URL="${HEALTH_URL:-}"
LOCK_FILE="${TMPDIR:-/tmp}/${APP_NAME}-deploy.lock"
PROD_DIR="${PROD_DIR:-/var/www/kids-coding-exam}"   # 目录护栏认定的生产目录；设为空可关闭护栏

DO_PULL=1
DO_INSTALL=1
DO_SEED=1
DO_SCRATCH=1
DO_PYTHON=1
DO_BUILD=1
DO_NGINX=0
ALLOW_DIRTY=0
ALLOW_DEV_DIR=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-pull)    DO_PULL=0 ;;
    --no-install) DO_INSTALL=0 ;;
    --no-seed)    DO_SEED=0 ;;
    --no-scratch) DO_SCRATCH=0 ;;
    --no-python)  DO_PYTHON=0 ;;
    --no-build)   DO_BUILD=0 ;;
    --nginx)      DO_NGINX=1 ;;
    --dirty)      ALLOW_DIRTY=1 ;;
    --allow-dev-dir) ALLOW_DEV_DIR=1 ;;
    -h|--help)    sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "未知参数: $1"; exit 2 ;;
  esac
  shift
done

# ------------------------------------------------------------------ 基础
cd "$APP_DIR"
mkdir -p logs "$BACKUP_DIR"
LOG_FILE="logs/deploy-$(date +%Y%m%d-%H%M%S).log"
START_TS=$(date +%s)
STEP=0

exec > >(tee -a "$LOG_FILE") 2>&1

say()  { printf '\033[36m[%02d] %s\033[0m\n' "$((++STEP))" "$*"; }
ok()   { printf '\033[32m     ✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[33m     ! %s\033[0m\n' "$*"; }
die()  { printf '\033[31m     ✗ %s\033[0m\n' "$*"; exit 1; }

# ------------------------------------------------------------------ 0 目录护栏
# 防止在开发工作区（如 /root/paseo-agent/kids-coding）误跑发布：
# ecosystem.config.cjs 的 cwd 是相对脚本目录，从错误目录执行会让 pm2 切错运行目录。
# 归一化路径后比较，符号链接/尾斜杠不影响判断。
if [[ -n "$PROD_DIR" ]] && [[ $ALLOW_DEV_DIR -eq 0 ]]; then
  _GUARD_APP="$(readlink -f "$APP_DIR" || true)"
  _GUARD_PROD="$(readlink -f "$PROD_DIR" || true)"
  if [[ "$_GUARD_APP" != "$_GUARD_PROD" ]]; then
    die "目录护栏：$_GUARD_APP 不是生产目录 $_GUARD_PROD。请在 $_GUARD_PROD 执行发布；若确需在此目录发布（仅调试），加 --allow-dev-dir，或设置 PROD_DIR=$_GUARD_APP"
  fi
fi

PREV_SHA=""
DB_BACKUP=""

on_error() {
  local code=$1
  echo
  printf '\033[31m部署失败（退出码 %s）\033[0m\n' "$code"
  [[ -n "$DB_BACKUP" ]] && echo "数据库备份：$DB_BACKUP"
  [[ -n "$PREV_SHA" ]]  && echo "回滚命令：git reset --hard $PREV_SHA && npm ci && npm run db:seed && npm run build && pm2 startOrReload deploy/ecosystem.config.cjs"
  echo "完整日志：$LOG_FILE"
}
trap 'on_error $?' ERR

# 防并发
exec 9>"$LOCK_FILE"
flock -n 9 || die "另一个部署进程正在运行（$LOCK_FILE）"

say "部署开始：$APP_NAME @ $APP_DIR"
ok "分支 $BRANCH · 端口 $PORT · 进程管理 $SERVICE_MANAGER"

# ------------------------------------------------------------------ 1 环境检查
say "检查运行环境"
command -v node >/dev/null || die "未安装 node（建议 20 LTS 及以上）"
command -v npm  >/dev/null || die "未安装 npm"
command -v git  >/dev/null || die "未安装 git"
command -v python3 >/dev/null || die "数据库在线备份与题库入库前校验需要 Python 3"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
(( NODE_MAJOR >= 20 )) || die "Node 版本过低：$(node -v)，需要 >= 20"
[[ -f package.json ]] || die "当前目录不是项目根目录：$APP_DIR"
[[ -f .env ]] || {
  if [[ -f .env.example ]]; then cp .env.example .env; fi
  die "缺少 .env，请先配置 DATABASE_URL 与 BASE_PATH（已生成模板）"
}
if [[ -z "$BASE_PATH" ]]; then
  BASE_PATH="$(grep -E '^[[:space:]]*BASE_PATH=' .env | tail -n 1 | cut -d= -f2- | tr -d '\"' | tr -d "'" | tr -d '[:space:]' || true)"
fi
[[ -n "$BASE_PATH" ]] || die "缺少 BASE_PATH，请在 .env 中配置（例如 BASE_PATH=\"/kids-coding\"）"
BASE_PATH="${BASE_PATH%/}"
[[ "$BASE_PATH" == /* ]] || die "BASE_PATH 必须以 / 开头：$BASE_PATH"
export BASE_PATH
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:$PORT${BASE_PATH}/}"
ok "node $(node -v) · npm $(npm -v) · 子路径 $BASE_PATH"

# ------------------------------------------------------------------ 2 拉代码
if [[ $DO_PULL -eq 1 ]]; then
  say "拉取最新代码（$BRANCH）"
  git rev-parse --git-dir >/dev/null 2>&1 || die "不是 git 仓库"
  if [[ $ALLOW_DIRTY -eq 0 ]] && [[ -n "$(git status --porcelain)" ]]; then
    die "工作区有未提交改动，先提交或用 --dirty 跳过检查"
  fi
  PREV_SHA=$(git rev-parse HEAD)
  git fetch --prune origin "$BRANCH"
  git checkout "$BRANCH"
  git reset --hard "origin/$BRANCH"
  ok "当前版本 $(git rev-parse --short HEAD) · $(git log -1 --pretty=%s)"
else
  PREV_SHA=$(git rev-parse HEAD 2>/dev/null || echo "")
  warn "跳过 git 拉取（--no-pull）"
fi

# ------------------------------------------------------------------ 3 依赖
if [[ $DO_INSTALL -eq 1 ]]; then
  say "安装依赖"
  if [[ -f package-lock.json ]]; then npm ci; else npm install; fi
  ok "依赖安装完成"
else
  warn "跳过依赖安装（--no-install）"
fi

# ------------------------------------------------------------------ 4 数据库备份与同步
say "备份数据库"
if [[ -f prisma/dev.db ]]; then
  DB_BACKUP="$BACKUP_DIR/dev-$(date +%Y%m%d-%H%M%S).db"
  # 使用 SQLite 在线 Backup API 热备份，避免运行中 cp 到半写库
  python3 scripts/backup_sqlite.py --source prisma/dev.db --dest "$DB_BACKUP" --uploads .uploads
  ok "已在线备份到 $DB_BACKUP（已校验 .uploads 一致性）"
  # 只保留最近 N 份
  ls -1t "$BACKUP_DIR"/dev-*.db 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
else
  warn "还没有数据库文件，首次部署会新建"
fi

UPLOAD_DIRS=()
for d in scratch scratch-submissions python python-submissions; do
  if [[ -d "$APP_DIR/.uploads/$d" ]] && [[ -n "$(find "$APP_DIR/.uploads/$d" -type f -print -quit)" ]]; then
    UPLOAD_DIRS+=("$d")
  fi
done
if [[ ${#UPLOAD_DIRS[@]} -gt 0 ]]; then
  UPLOADS_BACKUP="$BACKUP_DIR/uploads-data-$(date +%Y%m%d-%H%M%S).tar.gz"
  tar -czf "$UPLOADS_BACKUP" -C "$APP_DIR/.uploads" "${UPLOAD_DIRS[@]}"
  ok "Scratch/Python 草稿/提交快照已备份到 $UPLOADS_BACKUP"
  ls -1t "$BACKUP_DIR"/uploads-*.tar.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
else
  warn "还没有 Scratch/Python 草稿或提交快照，跳过备份"
fi

say "同步表结构（Prisma Migrate）"
npx prisma generate
# 首次引入迁移时，旧库无 _prisma_migrations 表：先按旧的 baseline 标记 0001，
# 再由 migrate deploy 应用后续迁移（0002+），避免 P3005 阻塞发布。
if [[ -f prisma/dev.db ]]; then
  LEGACY_DB=$(python3 - <<'PY'
import sqlite3
conn = sqlite3.connect("file:prisma/dev.db?mode=ro", uri=True)
try:
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    print("yes" if "User" in tables and "_prisma_migrations" not in tables else "no")
finally:
    conn.close()
PY
)
  if [[ "$LEGACY_DB" == "yes" ]]; then
    npx prisma migrate resolve --applied 0001_init
  fi
fi
npx prisma migrate deploy
ok "表结构已通过迁移同步"

if [[ $DO_SEED -eq 1 ]]; then
  say "校验并同步题库（JSON/图片 → 独立校验 → SQLite，幂等）"
  # predb:seed 会先执行 validate:data；校验失败时 npm 不会启动 seed。
  npm run db:seed
  ok "题库校验与同步完成"
fi

# ------------------------------------------------------------------ 5 编辑器静态产物
if [[ $DO_SCRATCH -eq 1 ]]; then
  say "准备 Scratch 编辑器静态产物（public/scratch，约 86 MB，不纳入版本库）"
  # 脚本幂等：目录已存在则直接跳过；重装需手动 npm run scratch:install -- --force。
  # 必须放在构建之前：Next 在 build 时收集 public/ 清单，构建后新增的静态文件不会生效。
  npm run scratch:install
  [[ -f public/scratch/scratch-gui.js ]] ||
    die "编辑器产物缺失：public/scratch/scratch-gui.js，可手动执行 npm run scratch:install 排查"
  ok "编辑器静态产物就绪"
else
  warn "跳过 Scratch 编辑器静态产物（--no-scratch），Scratch 在线编程页 /lab 将不可用"
fi

if [[ $DO_PYTHON -eq 1 ]]; then
  say "准备 Python 运行时静态产物（public/python/pyodide，约 12 MB，不纳入版本库）"
  # 脚本幂等：文件已存在则跳过；重装需手动 npm run python:install -- --force。
  npm run python:install
  [[ -f public/python/pyodide/pyodide.js ]] ||
    die "Python 运行时缺失：public/python/pyodide/pyodide.js，可手动执行 npm run python:install 排查"
  ok "Python 运行时静态产物就绪"
else
  warn "跳过 Python 运行时静态产物（--no-python），Python 在线编程页 /lab 将不可用"
fi

# ------------------------------------------------------------------ 6 构建
if [[ $DO_BUILD -eq 1 ]]; then
  say "构建生产包（BASE_PATH=$BASE_PATH）"
  NODE_ENV=production BASE_PATH="$BASE_PATH" npm run build
  ok "构建完成"
else
  warn "跳过构建（--no-build）"
fi

# ------------------------------------------------------------------ 7 重启进程
say "重启应用进程（$SERVICE_MANAGER）"
case "$SERVICE_MANAGER" in
  pm2)
    command -v pm2 >/dev/null || die "未安装 pm2：npm i -g pm2"
    pm2 startOrReload deploy/ecosystem.config.cjs --update-env
    pm2 save
    ;;
  systemd)
    sudo systemctl restart "$APP_NAME"
    sudo systemctl is-active --quiet "$APP_NAME" || die "systemd 服务未启动：systemctl status $APP_NAME"
    ;;
  none)
    warn "未托管进程，请自行重启（例如手动 node ./node_modules/next/dist/bin/next start -p $PORT）"
    ;;
  *)
    die "未知 SERVICE_MANAGER：$SERVICE_MANAGER"
    ;;
esac
if [[ "$SERVICE_MANAGER" != "none" ]]; then
  ok "进程已重启"
fi

# ------------------------------------------------------------------ 8 健康检查
say "健康检查 $HEALTH_URL"
for i in $(seq 1 30); do
  if curl -fsSL --max-time 2 "$HEALTH_URL" >/dev/null 2>&1; then
    ok "第 ${i} 次探活成功"
    break
  fi
  [[ $i -eq 30 ]] && die "健康检查失败，请查看 pm2 logs $APP_NAME 或 logs/pm2-error.log"
  sleep 1
done

# ------------------------------------------------------------------ 9 nginx
if [[ $DO_NGINX -eq 1 ]]; then
  say "校验并 reload nginx"
  sudo nginx -t
  if command -v systemctl >/dev/null; then
    sudo systemctl reload nginx
  else
    sudo nginx -s reload
  fi
  ok "nginx 已重载"
fi

# ------------------------------------------------------------------ 完成
COST=$(( $(date +%s) - START_TS ))
echo
printf '\033[32m部署完成\033[0m  版本 %s · 耗时 %ss\n' "$(git rev-parse --short HEAD 2>/dev/null || echo unknown)" "$COST"
echo "日志：$LOG_FILE"
echo "访问：$HEALTH_URL"
