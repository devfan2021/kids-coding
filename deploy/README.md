# 云端发布与迁移（IP + 子路径）

本文是**部署、迁移、恢复的唯一操作手册**。换到一台全新云服务器时，拿这份源码按「新服务器首次部署」即可跑起来；需要保留旧服务器的作答、草稿、收藏与提交快照时，再按「迁移已有数据」执行。

> 所有不在 Git 里的定制项、外网依赖和数据目录都列在下面的「定制项清单」中。以后新增或修改部署相关配置时，请同步更新本页。

---

## 1. 部署形态

这个站点用了 server actions 和 Prisma，答题、判分、交卷都在服务端跑，`next build` 产出的是可被 Node 执行的产物，不是静态 HTML。前期直接通过服务器 IP 访问，并且 nginx 上还挂着其他站点，所以统一走**子路径**（默认 `/kids-coding`），不占用根路径 `/`：

```
浏览器
  ├─ 页面 / 答题 / 结果 ──→ nginx :80 /kids-coding/ ──→ Node 进程（127.0.0.1:3000） ──→ SQLite
  │                                                        └─ 题库 seed 自 data/papers/*.json
  ├─ Python 在线编程：浏览器 Web Worker 内运行 Pyodide（自托管 public/python/pyodide）→ Canvas 回放 turtle
  └─ Scratch 在线编程：iframe 加载 public/scratch（自托管 scratch-gui + 素材库）
```

要点：

- **服务器不执行学生代码**：Python 在浏览器内用 Pyodide 运行，Scratch 在浏览器内用 scratch-gui 运行。服务器只在发布时用 `python3` 做题库校验与入库，不需要为在线编程安装 Python 沙箱或 Scratch 运行时。
- 代码目录只用于运行 Node，**不会**配成 nginx 的 `root`。
- 账号分配制登录：会话由 `AUTH_SECRET` 签名；首次部署需将历史 `local` 用户提升为初始管理者，历史作答与草稿仍保留原归属。会话 cookie 的 `Secure` 标志按实际请求协议自动决定：当前纯 HTTP 部署不带 `Secure`（否则浏览器直接丢弃 cookie，登录后立刻掉回登录页）；日后换成 HTTPS，nginx 需保留 `X-Forwarded-Proto $scheme`，cookie 自动带 `Secure`。
- `BASE_PATH` 的唯一配置源是 `.env`：`next.config.mjs`、`lib/base-path.ts`、`deploy.sh` 都从环境变量读取并在构建期注入前端；nginx 无法读取 `.env`，其 `location` 需与 `.env` 保持一致（默认 `/kids-coding`）。

---

## 2. 当前线上配置基线（2026-12-29 实测）

新服务器满足最低版本即可；需要完全复刻当前环境时再对齐下表。

| 项 | 当前线上值 | 最低要求/说明 |
|---|---|---|
| 系统 | Rocky Linux 9.4（x86_64），root 运行 | Linux 服务器，bash |
| 代码目录 | `/var/www/kids-coding-exam` | 可在别处，但 systemd 模板与本文命令按此路径写；也是发布脚本目录护栏的默认 `PROD_DIR` |
| 分支/远端 | `main` / `https://github.com/devfan2021/kids-coding.git` | 发布脚本会 `reset --hard origin/main` |
| Node / npm | Node v24.24.0 / npm 11.21.3 | Node ≥ 20 |
| Python 3 | Python 3.9.25 | ≥ 3.8，仅题库校验/入库用，标准库即可 |
| pm2 | 6.0.5，应用名 `kids-coding-exam`，fork 单进程，512M 内存上限 | 已通过 systemd 开启开机自启（`pm2-root.service`） |
| nginx | `/usr/sbin/nginx`，配置在 `/etc/nginx/default.d/kids-coding.conf` | 反代 `127.0.0.1:3000`，`client_max_body_size 10m` |
| 监听/健康检查 | `127.0.0.1:3000`；`http://127.0.0.1:3000/kids-coding/` | 对外只开放 nginx 80（需要 HTTPS 时再配证书） |
| 子路径 | `/kids-coding` | 与 `.env`、nginx、构建参数一致 |
| SQLite | `prisma/dev.db`（`DATABASE_URL="file:./dev.db"`，相对 schema 文件） | 不入库 |
| 用户存档目录 | `.uploads/{scratch,scratch-submissions,python,python-submissions}` | 不入库，需与 DB 一起备份/迁移 |
| 部署备份 | `backups/dev-*.db` 与 `backups/uploads-data-*.tar.gz`，默认保留最近 10 份；设置页纠错备份在 `backups/question-json/` | 不入库，不会自动同步到别处 |
| 静态运行时产物 | `public/scratch`（约 140MB，1332 个素材）；`public/python/pyodide`（约 12MB） | 不入库，发布脚本自动生成 |
| 固定运行时版本 | Scratch GUI `5.2.16` + React `16.14.0`；Pyodide `0.28.2` | 分别锁定在 `scripts/install-scratch.mjs`、`scripts/install-python-runtime.mjs` |
| 当前服务器网络定制 | npm registry 设为 `https://registry.npmmirror.com`；root 的 `~/.gitconfig` 把 `https://github.com/` 重写到 `https://gh-proxy.com/https://github.com/` | **不在仓库里**，新服务器需要时手动配置 |

### 2.1 源码之外需要带走或重建的内容

拿到 Git 源码并不包含下面这些（或被 `.gitignore` 忽略）；迁移时按下表处理：

| 路径/配置 | 在 Git 里 | 迁移/新服务器处理方式 |
|---|---|---|
| `.env` | 否 | 从 `.env.example` 复制；旧服务器有自定义值则直接带走 |
| `prisma/dev.db` | 否 | 需要保留作答/收藏/分数就带走；干净安装由部署脚本自动建库 |
| `.uploads/` | 否 | 与 `prisma/dev.db` 一起带走；包含全部草稿、提交快照与其他上传文件 |
| `public/scratch/` | 否 | `npm run scratch:install` 重新生成，或直接从旧服务器拷贝（约 140MB） |
| `public/python/pyodide/` | 否 | `npm run python:install` 重新生成，或从旧服务器拷贝（约 12MB） |
| `backups/` | 否 | 可选；如需保留历史恢复点请单独拷贝 |
| `/etc/nginx/default.d/kids-coding.conf` | 否 | 用 `deploy/nginx.conf.example` 重建；同目录其他站点配置不要整目录搬走 |
| `/root/.gitconfig`、`/root/.npmrc` | 否 | 仅网络受限时需要，按 4.2 重新配置 |
| pm2 开机自启服务 | 否 | 安装 pm2 后执行 `pm2 startup` + `pm2 save` 生成 |
| `node_modules/`、`.next/`、`logs/` | 否 | 不用带走，部署脚本自动安装/构建/生成 |

---

## 3. 定制项清单（改哪里 / 迁移注意）

### 3.1 环境变量与路径

| 定制项 | 当前值 | 生效位置 | 修改时要同步 |
|---|---|---|---|
| `BASE_PATH` 子路径 | `/kids-coding` | **唯一配置源 `.env`**：`next.config.mjs` 用 `@next/env` 读取后写入 next 配置并注入前端 `lib/base-path.ts`；`deploy.sh` 读取并 `export` 给构建/PM2；nginx 仅需同步 `location` 与 `X-Forwarded-Prefix` | 只改 `.env` 的 `BASE_PATH`（以及 nginx 对应的 `location`/`X-Forwarded-Prefix`，nginx 无法读取 `.env`），然后重新执行 `bash deploy/deploy.sh` 构建；代码与 ecosystem 中已无兜底默认值 |
| `AUTH_SECRET` 会话签名密钥 | 服务器独立随机值，至少 32 字节 | `.env`；用于签名 httpOnly 登录 cookie | 新部署用 `openssl rand -base64 48` 生成并妥善保管；更换会使所有现有会话失效 |
| `PORT` Node 端口 | `3000` | `deploy/ecosystem.config.cjs` 的 `args` 和 `env.PORT`；nginx `proxy_pass`；`deploy.sh` 健康检查 `HEALTH_URL` | 改 nginx 配置与 ecosystem；如端口非 3000，发布时用 `PORT=新端口 bash deploy/deploy.sh` 让健康检查对齐 |
| 应用目录 | `/var/www/kids-coding-exam` | `deploy.sh` 默认取脚本所在项目根目录，可放任意目录 | 使用 systemd 时同步改 `deploy/kids-exam.service` 里的 `WorkingDirectory` 与日志路径 |
| 进程管理 | pm2 | `deploy/ecosystem.config.cjs`（名称、内存上限、日志） | 改 systemd：`SERVICE_MANAGER=systemd bash deploy/deploy.sh`，按需改 `deploy/kids-exam.service` 的用户/路径，并确认该用户对 `prisma/dev.db`、`.uploads/`、`data/` 有读写权限 |
| git 远端 | `origin` 指向 GitHub | `.git/config`（不在提交里） | 新服务器无 SSH key 时用 HTTPS clone；国内网络可用 gh-proxy 重写或镜像 |
| npm registry | `https://registry.npmmirror.com` | 服务器 `~/.npmrc`（不在仓库里） | `npm ci` 与两个运行时安装脚本都走 npm/pack；受限网络可预先配置镜像，或从旧服务器拷贝生成好的静态目录 |
| nginx 站点 | `/etc/nginx/default.d/kids-coding.conf` | 服务器 nginx 配置（不在仓库里） | 若同机有其他站点，只加一个 `location`，不要覆盖现有 `default.d` 文件，也不要抢 `default_server`；当前线上服务器同目录还有 biology/geography/poem 等其他站点配置，迁移本应用时只复制 `kids-coding.conf`，不要整目录拷贝 |

### 3.2 数据、存档与备份

- **数据库**：SQLite 文件 `prisma/dev.db`。`deploy.sh` 每次发布先用 `scripts/backup_sqlite.py` 的 SQLite 在线 Backup API（分步拷贝 + `integrity_check` + 原子替换）备份到 `backups/dev-<时间>.db`（同时带 `--uploads .uploads` 校验存档一致性），再执行 `npx prisma generate`、`npx prisma migrate deploy`、`npm run db:seed`（seed 前自动跑 `validate:data`）。迁移文件在 `prisma/migrations/`，新变更必须作为迁移提交；首次从旧库切入迁移时，脚本检测到无 `_prisma_migrations` 且已有 `User` 表会自动 `prisma migrate resolve --applied 0001_init`，再应用后续迁移。seed 按 `data/papers/*.json` 幂等 upsert，不会清空作答历史。
- **用户在期存档**：文件落在项目根 `.uploads/`，不在 `public/`，只能通过带归属校验的 API 下载：

  | 数据 | 文件路径 | 元数据表 |
  |---|---|---|
  | Scratch 草稿 | `.uploads/scratch/<userId>/<questionId>.sb3` | `ScratchDraft` |
  | Scratch 提交快照（不可变追加） | `.uploads/scratch-submissions/<userId>/<attemptId>/<questionId>-<submissionId>.sb3` | `ScratchSubmission` |
  | Python 草稿 | `.uploads/python/<userId>/<questionId>.py` | `PythonDraft`（含 stdin） |
  | Python 提交快照（不可变追加） | `.uploads/python-submissions/<userId>/<attemptId>/<questionId>-<submissionId>.py` | `PythonSubmission`（含 stdin/stdout/stderr 快照） |

  发布脚本的 `uploads-data-*.tar.gz` 会打包上述 4 个目录；`.uploads/` 根目录下另外存放的原始上传文档（如导入用的真题 `.doc`/图片）**不在自动备份内**，需要时手动复制。
- **备份一致性**：SQLite 与 `.uploads/` 是一一对应的，恢复或迁移时必须成对处理同一时间点的 DB 与 tar 包。DB 备份通过 `scripts/backup_sqlite.py` 在线热备份，不直接 `cp` 运行中的数据库文件；备份文件完整性校验通过后才落盘，可直接作为新库恢复。发布会自动带 `--uploads .uploads` 校验缺失文件 / 多余文件 / 大小或 sha256 不一致并告警，也可手动执行：
  ```bash
  python3 scripts/backup_sqlite.py --source prisma/dev.db --dest backups/dev-manual.db --uploads .uploads
  # 清理未被数据库引用的孤立存档文件（默认只列出，加 --apply 才删除）
  python3 scripts/cleanup_orphans.py --db prisma/dev.db --uploads .uploads
  python3 scripts/cleanup_orphans.py --db prisma/dev.db --uploads .uploads --apply
  ```
  建议先备份再清理；`--apply` 只删除 `.uploads/{scratch,scratch-submissions,python,python-submissions}` 中无元数据引用的文件，缺失文件只报告不补建。
- **定时备份**：可随时手动执行 `bash deploy/backup-db.sh`（在线备份 SQLite 并按 `KEEP_BACKUPS` 清理旧备份）。需要定时执行时，仓库提供 systemd 模板：

  ```bash
  sudo cp deploy/kids-backup.service deploy/kids-backup.timer /etc/systemd/system/
  # 如项目路径不是 /var/www/kids-coding-exam，先改 service 里的 WorkingDirectory
  sudo systemctl daemon-reload && sudo systemctl enable --now kids-backup.timer
  systemctl list-timers kids-backup.timer   # 默认每天 03:30 执行
  ```

  也可用 cron：`30 3 * * * cd /var/www/kids-coding-exam && bash deploy/backup-db.sh >> logs/backup.log 2>&1`。定时任务只备份 SQLite；`.uploads/` 的草稿/提交快照可随每次发布备份，重要数据请另存异地。
- **备份存放**：`backups/` 在项目目录内、只保留最近 10 份，不会自动上传异地；重要数据请自行定期下载到本机或其他存储。

### 3.3 设置页（仅电脑端）与运行时外部命令

`/settings` 是维护者入口（宽度 ≥ 1024px 才显示），依赖服务器本机可直接执行以下命令与写文件权限：

- **清理做题记录**：删除当前用户 `Attempt/AttemptAnswer/ScratchSubmission/PythonSubmission/ScratchDraft/PythonDraft` 及 `.uploads/{scratch,scratch-submissions,python,python-submissions}/<userId>/` 磁盘存档，保留 `Favorite`；需要 `prisma/dev.db` 与 `.uploads/` 可写。
- **数据备份**：调用 `bash deploy/backup-db.sh`（内部用 `python3` 与 `scripts/backup_sqlite.py`）写入 `backups/dev-*.db`，页面可下载；需要 Python 3、bash 与 `backups/` 可写。
- **题目纠错入库**：写回 `data/` 下题库 JSON（先备份到 `backups/question-json/`）→ 调 `python3 scripts/validate_exam.py` 或 `validate_contest.py` → `node_modules/tsx/dist/cli.mjs prisma/seed.ts` 入库 → `git add/commit`。要求 `data/` 可写、Node 能启动子进程、仓库目录是 git 工作树且已配置提交身份（`git config user.name/user.email`）。
- **重要**：设置页纠错会在服务器本地产生 git commit；下次 `deploy.sh` 会 `git reset --hard origin/main`，**发布前必须先把这个 commit push 回远端仓库**（或在发布前手动合回），否则服务器上未推送的纠错会被重置覆盖。
- **不复用旧 DB 的干净安装**：不拷贝 `prisma/dev.db` 与 `.uploads/` 即可，首次发布会自动建库并导入 9 套题库。

### 3.3 外网依赖与离线/弱网处理

新服务器首次 `npm ci` 与生成静态产物时需要访问：

1. npm registry：安装 `package-lock.json` 中的所有依赖，以及 `npm pack` 拉取 `scratch-gui@5.2.16`、`react@16.14.0`、`react-dom@16.14.0`、`pyodide@0.28.2`。
2. Scratch 素材：`scripts/install-scratch.mjs` 通过 `doh.pub` 解析 `assets.scratch.mit.edu`（失败回退 Fastly IP `140.248.166.133`），以 HTTP 下载默认项目与素材库文件，并逐一校验文件 MD5；生成的素材由 `/scratch-assets` 路由自托管，浏览器不再直连 Scratch CDN。
3. Pyodide 运行时：从 npm 包拷贝 6 个文件到 `public/python/pyodide`，浏览器从本站加载，运行时不访问外网。

如果新服务器网络访问不了 npm 或 Scratch 素材：

- 在允许联网的机器/旧服务器上执行 `npm run scratch:install`、`npm run python:install`，把生成的 `public/scratch/` 和 `public/python/pyodide/` 直接拷贝到新服务器项目同位置（`public/scratch-host.html`、`public/python/*.py`、`public/python/*.js` 已在仓库内）。
- 或发布时临时加 `--no-scratch` / `--no-python` 跳过对应产物，但这会让对应科目的 `/lab` 编辑器不可用，且不能替代构建前的静态文件准备。
- 两个产物目录都能被 `git reset --hard` 保留（已加入 `.gitignore`），但**必须在 `npm run build` 之前存在**，因为 Next 构建时会收集 `public/` 清单。
- 需要更换运行时版本时，修改对应当前脚本里的固定版本字符串并执行 `npm run scratch:install -- --force` 或 `npm run python:install -- --force`，再重新构建。Python 执行协议/画布实现见 `docs/python-coding-lab-plan.md`。

### 3.4 题库与产品文案定制

| 定制项 | 位置 | 说明 |
|---|---|---|
| 主办方 / 科目 / 等级 | `config/exams.ts` | 只改这一处；页面不硬编码分类 |
| 顶层模块 / 栏目 / 信息素养组别与赛程 | `config/modules.ts` | 考级与信息素养的顶层入口、栏目菜单、组别/赛程/年度取值 |
| 真题 JSON 与题图 | `data/papers/*.json`、`data/media/<slug>/` | 唯一事实来源；修改后按 `docs/exam-import-spec.md` 校验入库，不要手改数据库 |
| 信息素养题库 JSON 与题图 | `data/contest/papers/*.json`、`data/media/<slug>/` | 与考级物理分离；seed 同时扫描两个目录；校验用 `scripts/validate_contest.py`，契约见 `docs/contest-import-spec.md` |
| 信息素养配套资料与视频 | `data/contest/content/*.md`、`materials.json`、`materials/`、`videos.json`、`videos/` | 运行时读取，不解析正文；资料与视频随仓库部署（约 33 MB），`data/` 需可读 |
| 家长规划内容 | `data/parent/plans/*.json` | 运行时读取、不入库；入口 `/parent`，修改后执行 `scripts/validate_parent_plans.py`（已纳入 `npm run validate:data`） |
| 题库校验/解析脚本 | `scripts/validate_exam.py`、`scripts/validate_contest.py`、`scripts/validate_parent_plans.py`、`scripts/import_exam.py` | 仅用 Python 3 标准库；`npm run validate:data` 校验考级题库、信息素养题库与家长规划，`db:seed` 前置执行 |
| 站点标题/描述/文案 | `app/layout.tsx`、`app/page.tsx` | 站点名称与首页文案 |
| 主题色/字体 | `app/globals.css` 的 `@theme` | Tailwind v4 CSS 变量 |
| 编辑器名称文案 | `lib/domain/python.ts` 的 `codingEditorName()` | 答题/结果页按科目显示 Scratch/Python 编辑器 |
| 题库/README 等 | `AGENTS.md`、`docs/` | 开发与题库契约 |

---

## 4. 新服务器首次部署（干净安装）

以下命令以 root 为例；非 root 请在需要处加 `sudo` 并保证项目目录归运行用户所有。

### 4.1 安装系统依赖

Rocky / AlmaLinux（当前线上系统）：

```bash
sudo dnf install -y nginx git curl tar util-linux python3
# 安装 Node.js ≥ 20（NodeSource、nvm 或官方二进制包任选）
# 确认下面命令都有输出且版本满足要求
node -v    # ≥ 20
npm -v
python3 --version   # ≥ 3.8，题库校验必需
sudo npm i -g pm2
```

Debian / Ubuntu 把第一行换成：

```bash
sudo apt-get update && sudo apt-get install -y nginx git curl tar util-linux python3
```

> Python 3 用于发布前校验题库与 SQLite 在线备份，不用于执行学生代码，无需安装第三方 pip 包。

### 4.2 配置网络镜像（国内服务器按需）

当前线上服务器网络定制（不在源码里）：

```bash
npm config set registry https://registry.npmmirror.com
git config --global url."https://gh-proxy.com/https://github.com/".insteadOf "https://github.com/"
```

直连 GitHub / npm 正常时可跳过；如果使用 SSH clone，可跳过 git 重写。

### 4.3 获取源码

```bash
sudo mkdir -p /var/www && cd /var/www
sudo git clone https://github.com/devfan2021/kids-coding.git kids-coding-exam
cd kids-coding-exam
sudo chown -R "$USER":"$USER" .
```

- 用 SSH 且已配好 deploy key：`git clone git@github.com:devfan2021/kids-coding.git kids-coding-exam`。
- 只拿到源码压缩包、暂时没有 `.git` 时，也可以解压到 `/var/www/kids-coding-exam`，首次发布用 `bash deploy/deploy.sh --no-pull`；但仍建议补成 git 仓库，后续日常发布才能一键拉取与回滚。

### 4.4 配置 `.env`

```bash
cp .env.example .env
```

默认值即可直接运行：

```dotenv
DATABASE_URL="file:./dev.db"
BASE_PATH="/kids-coding"
AUTH_SECRET="<至少 32 字节的随机密钥>"
```

`.env` 在 `.gitignore` 中，不会随 Git 提交，也不会被 `git reset --hard` 删除。每个环境必须有独立的 `AUTH_SECRET`；不要使用示例占位值或将该密钥提交到 Git。

### 4.5 配置 nginx

Rocky / AlmaLinux（默认 IP 站点已 `include /etc/nginx/default.d/*.conf`）：

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/default.d/kids-coding.conf
sudo /usr/sbin/nginx -t && sudo systemctl enable --now nginx && sudo systemctl reload nginx
```

Debian / Ubuntu 或其他发行版：

- 把 `deploy/nginx.conf.example` 里的 **`location /kids-coding { ... }` 整段**放进已有的 `server { ... }` 块（例如 `/etc/nginx/sites-available/default`）的 `server` 内。
- 不要直接把只含 `location` 的文件丢进 `/etc/nginx/conf.d/`（该目录在 `http` 上下文，`location` 不合法）。也可以存到 `/etc/nginx/snippets/kids-coding-location.conf`，在 `server {}` 内 `include` 它。
- 如改了 `BASE_PATH`，同步改 `location` 与 `X-Forwarded-Prefix`；如改了 Node 端口，同步改 `proxy_pass`。

常见系统问题：

- Rocky 开启 SELinux 时若 nginx 反代返回 502：`sudo setsebool -P httpd_can_network_connect 1`。
- 防火墙只放行 80/443，例如 `sudo firewall-cmd --permanent --add-service=http && sudo firewall-cmd --reload`；不要将 3000 直接暴露公网（nginx 通过 `127.0.0.1:3000` 访问）。

### 4.6 首次发布

```bash
cd /var/www/kids-coding-exam
bash deploy/deploy.sh --nginx
```

首次发布会自动执行：

1. 环境检查（Node ≥ 20、Python 3、`.env`、git 仓库、无并发部署）
2. `git fetch` + `git reset --hard origin/main`
3. `npm ci`
4. 备份已有 `prisma/dev.db` 与 `.uploads/` 存档（首次为空则提示跳过；数据库备份同时校验 `.uploads` 一致性）
5. `prisma generate` + `prisma migrate deploy` 应用迁移（旧库首次自动 resolve baseline 0001）
6. `npm run db:seed`：先独立校验 `data/papers/*.json` 与图片，再幂等导入题库
7. `npm run scratch:install`：生成 `public/scratch`（需网络或已有产物）
8. `npm run python:install`：生成 `public/python/pyodide`（需网络或已有产物）
9. 读取 `.env` 的 `BASE_PATH` 执行 `npm run build`
10. `pm2 startOrReload deploy/ecosystem.config.cjs --update-env` 启动
11. 探活 `http://127.0.0.1:3000/kids-coding/`（最多 30 秒）
12. `--nginx` 时校验并 reload nginx

题库校验失败会阻断 seed 和后续发布，不会用坏数据覆盖数据库。

#### 首次启用账号

首次部署成功并完成数据库 schema 更新后，在服务器上仅执行一次初始管理员提升。输入账号、昵称与初始密码时使用 shell 隐藏密码输入，避免把密码写进命令历史：

```bash
cd /var/www/kids-coding-exam
read -rp "管理员账号: " BOOTSTRAP_ADMIN_USERNAME
read -rp "管理员昵称: " BOOTSTRAP_ADMIN_NICKNAME
read -srp "管理员初始密码（至少 10 字节）: " BOOTSTRAP_ADMIN_PASSWORD; echo
export BOOTSTRAP_ADMIN_USERNAME BOOTSTRAP_ADMIN_NICKNAME BOOTSTRAP_ADMIN_PASSWORD
npm run user:bootstrap
unset BOOTSTRAP_ADMIN_USERNAME BOOTSTRAP_ADMIN_NICKNAME BOOTSTRAP_ADMIN_PASSWORD
pm2 restart kids-coding-exam --update-env
```

脚本会把原 `local` 用户提升为管理者（保留其作答、收藏、草稿、提交与纠错记录），不会搬移或删除数据；若已有启用中的管理者则拒绝再次初始化。后续账号由 `/settings/users` 创建和停用，无公开注册入口。用户登录后可在首页点击昵称修改密码。

### 4.7 开机自启

```bash
pm2 startup systemd -u root --hp /root
# 如果命令打印了需要执行的 sudo 命令，按提示复制执行
pm2 save
```

当前线上服务器已执行并启用 `pm2-root.service`。若使用 systemd 托管方案而非 pm2：编辑 `deploy/kids-exam.service` 的 `User`、`WorkingDirectory`、环境变量与日志路径，执行 `sudo cp deploy/kids-exam.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now kids-exam`，之后发布用 `SERVICE_MANAGER=systemd bash deploy/deploy.sh`。

### 4.8 上线验收清单

```bash
# 1) 本机健康检查（跟随 308 到 200）
curl -fsSL -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/kids-coding/
# 2) 静态运行时文件存在且可访问
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/kids-coding/python/pyodide/pyodide.asm.wasm
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/kids-coding/scratch/scratch-gui.js
# 3) 经 nginx 访问（替换为服务器 IP/域名）
curl -fsSL -o /dev/null -w '%{http_code}\n' http://<服务器IP>/kids-coding/
```

浏览器逐项确认：

- [ ] 首页可见「等级考试 / 信息素养大赛」两个模块入口；`/exam` 与 `/papers` 可见 9 套考级题（Scratch 7 套 + Python 1 级 2 套）。
- [ ] `/contest` 栏目导航可用；`/contest/materials` 可打开 2026 官方 PDF 与历史资料；`/contest/videos` 可播放两个 2026 规则解读视频并拖动进度。
- [ ] 打开 `/kids-coding/lab?paper=cie-python-l1-202606&no=36`：显示「Python 编辑器」，等待「Python 环境就绪」，输入代码与运行输入后点「运行代码」能输出；刷新后草稿恢复。
- [ ] 在 `/lab` 顶部或题目抽屉切换本卷另一道编程题：题干、草稿与提交状态切换；关闭仍回到进入时的题目。
- [ ] 浏览器可访问 `/kids-coding/manifest.webmanifest` 与 `/kids-coding/sw.js`；添加到主屏后独立窗口打开，断网刷新显示离线提示页。
- [ ] 打开 `/kids-coding/lab?paper=cie-python-l1-202606&no=37`：turtle 代码运行后画布出现图形。
- [ ] 打开 `/kids-coding/lab?paper=cie-scratch-l1-202603&no=31`：Scratch 编辑器正常加载（非空白 iframe）。
- [ ] 在 Python 编程题点「提交评分」：生成快照、可下载 `.py`、确认分数后结果页显示最近提交快照与分数。
- [ ] 项目目录下出现 `.uploads/python/local/` 或 `.uploads/scratch/local/` 的草稿文件；下次发布前 `backups/` 出现成对的 DB 与 uploads 备份。

---

## 5. 迁移已有数据到新服务器（保留作答、草稿、收藏、提交快照）

适用场景：换云主机、换系统，但希望保留旧服务器上的账号数据。**必须同时迁移 `prisma/dev.db` 和 `.uploads/`**，只迁数据库会导致草稿/提交文件 404。

### 5.1 旧服务器：停止写入并打包

建议短暂停止应用，保证 SQLite 文件一致：

```bash
cd /var/www/kids-coding-exam
pm2 stop kids-coding-exam

# 线上备份脚本（SQLite 在线一致性备份，停止应用后同样适用）
python3 scripts/backup_sqlite.py --source prisma/dev.db --dest /tmp/kids-dev.db

# 配置 + 数据库 + 全部用户存档（含草稿、提交快照与其他原始上传文件）
# 把一致性 DB 以 prisma/dev.db 相对路径放进包
mkdir -p /tmp/kids-pack/prisma
cp /tmp/kids-dev.db /tmp/kids-pack/prisma/dev.db
tar -czf /tmp/kids-data.tar.gz -C /var/www/kids-coding-exam .env .uploads -C /tmp/kids-pack prisma/dev.db

# 可选：连静态运行时一起带走，省去新服务器重新下载 140MB Scratch 素材
tar -czf /tmp/kids-static.tar.gz -C /var/www/kids-coding-exam public/scratch public/python/pyodide

# 传完后可重新启动旧服务（或永久停用）
pm2 start kids-coding-exam
```

> 如果只想迁移题库而不要旧作答，直接走「新服务器首次部署」即可，无需本步骤。

### 5.2 传输到新服务器

```bash
scp /tmp/kids-data.tar.gz /tmp/kids-static.tar.gz root@<新服务器IP>:/tmp/
```

### 5.3 新服务器：先按第 4 节准备到「配置 nginx」，再恢复数据

```bash
cd /var/www/kids-coding-exam
# 恢复 .env、DB、.uploads（-C . 保持相对路径）
tar -xzf /tmp/kids-data.tar.gz -C .
# 可选：恢复已生成的静态运行时产物
tar -xzf /tmp/kids-static.tar.gz -C .
sudo chown -R "$USER":"$USER" .

# 首次发布：--no-pull 表示使用刚恢复的源码/数据；已拷贝静态产物时两个 install 脚本会自动跳过
bash deploy/deploy.sh --no-pull --nginx
```

如果新服务器是从 Git 新 clone 的仓库，也可以直接 `bash deploy/deploy.sh --nginx`（自动拉取代码）；恢复的 `.env`、`prisma/dev.db`、`.uploads/` 已被 `.gitignore` 忽略，`git reset --hard` 不会覆盖它们。

### 5.4 迁移后验证与收尾

- 按 4.8 清单验首页、Python/Scratch `/lab`、提交评分与下载。
- 在浏览器打开旧服务器上已有的某次作答 `/result/<旧attemptId>`，确认作答记录、分数、收藏与错题本都在；打开 Python/Scratch 草稿确认「已恢复」。
- 确认新服务器运行正常后，停掉旧服务器上的应用或切换访问入口，避免两边同时写入产生分叉；旧服务器建议保留至少一次备份再下线。

---

## 6. 日常发布

```bash
cd /var/www/kids-coding-exam
bash deploy/deploy.sh              # git fetch/reset → 安装/校验/构建 → pm2 重启 → 健康检查
bash deploy/deploy.sh --nginx      # 本次改了 nginx 配置时加上
```

> **目录护栏**：`deploy.sh` 默认只允许在 `PROD_DIR`（默认 `/var/www/kids-coding-exam`）执行。因为 `deploy/ecosystem.config.cjs` 的 `cwd` 是相对脚本目录（`path.resolve(__dirname, "..")`），在开发工作区（如 `/root/paseo-agent/kids-coding`）误跑会让 pm2 切错运行目录。在别处执行会报「目录护栏」并退出；确需在非生产目录发布（仅调试）时加 `--allow-dev-dir`，或 `PROD_DIR=/你的目录 bash deploy/deploy.sh`，或 `PROD_DIR="" bash deploy/deploy.sh` 关闭护栏。

当前线上服务器手工发布等价步骤：

```bash
cd /var/www/kids-coding-exam
git fetch --prune origin main && git reset --hard origin/main && bash deploy/deploy.sh --no-pull
```

`deploy.sh` 会保留所有 `.gitignore` 忽略的本地数据与产物：`.env`、`prisma/dev.db`、`.uploads/`、`backups/`、`public/scratch/`、`public/python/pyodide/`、`logs/`。

常用参数：

| 参数 | 作用 |
|---|---|
| `--no-pull` | 已手动拉取/恢复数据，跳过 `git reset` |
| `--no-install` | 依赖没变时跳过 `npm ci` |
| `--no-seed` | 题库 JSON 没变时跳过校验与入库 |
| `--no-scratch` | 跳过 Scratch 编辑器静态产物（此时 Scratch `/lab` 不可用） |
| `--no-python` | 跳过 Python 运行时静态产物（此时 Python `/lab` 不可用） |
| `--no-build` | 不重新构建，只做备份/同步/重启（调试用） |
| `--nginx` | 校验并 reload nginx |
| `--dirty` | 允许工作区有未提交改动（仅调试） |
| `--allow-dev-dir` | 在非生产目录发布（仅调试，跳过目录护栏） |

可用环境变量覆盖：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `APP_DIR` | 脚本所在项目根目录 | 项目路径 |
| `PROD_DIR` | `/var/www/kids-coding-exam` | 目录护栏认定的生产目录；设为空可关闭护栏 |
| `BRANCH` | `main` | 发布分支 |
| `APP_NAME` | `kids-coding-exam` | 部署锁与日志文件名；pm2 应用名在 `deploy/ecosystem.config.cjs` 中 |
| `PORT` | `3000` | 健康检查端口；改 Node 端口需同步改 `deploy/ecosystem.config.cjs` 与 nginx |
| `BASE_PATH` | 从 `.env` 读取（必填，无硬编码兜底） | 构建与启动子路径；nginx 需手动保持一致 |
| `SERVICE_MANAGER` | `pm2` | `pm2` / `systemd` / `none` |
| `BACKUP_DIR` | `<项目>/backups` | 数据库与存档备份目录 |
| `KEEP_BACKUPS` | `10` | 各备份保留份数 |
| `HEALTH_URL` | `http://127.0.0.1:$PORT$BASE_PATH/` | 健康检查地址 |

---

## 7. 回滚与恢复

### 7.1 代码回滚

发布失败时脚本会打印回滚命令，核心是：

```bash
cd /var/www/kids-coding-exam
git reset --hard <上一个 commit>
npm ci && npm run db:seed && npm run build
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
```

### 7.2 数据库与存档恢复

`backups/` 中时间戳相同的 `dev-<时间>.db` 与 `uploads-data-<时间>.tar.gz` 应成对恢复：

```bash
pm2 stop kids-coding-exam
cp backups/dev-<时间>.db prisma/dev.db
tar -xzf backups/uploads-data-<时间>.tar.gz -C .uploads
npx prisma generate && npm run db:migrate   # 应用迁移；若恢复的是引入迁移前的旧备份，先执行 npx prisma migrate resolve --applied 0001_init
npm run db:seed       # 只同步题库 JSON，不会清空作答历史
npm run build
pm2 start kids-coding-exam && pm2 save
```

只恢复数据库不恢复 `.uploads/`，会导致存档元数据存在但源文件缺失（草稿/提交下载 404）。恢复后可用 `python3 scripts/cleanup_orphans.py --db prisma/dev.db --uploads .uploads` 检查两侧是否一致。

### 7.3 排查入口

- 发布日志：`logs/deploy-*.log`
- 应用日志：`pm2 logs kids-coding-exam` 或 `logs/pm2-out.log`、`logs/pm2-error.log`
- 健康检查：`curl -fsSL http://127.0.0.1:3000/kids-coding/`
- 常见问题：
  - `/kids-coding/` 404：检查 nginx `location`、`BASE_PATH` 与构建参数是否一致。
  - nginx 502：检查 `pm2 status`、Node 监听端口、SELinux `httpd_can_network_connect`、防火墙。
  - Python 页提示「Python 环境加载失败」：检查 `public/python/pyodide` 是否在构建前生成，以及 `/kids-coding/python/` 下静态文件是否 200。
  - Scratch 页素材加载失败：检查 `public/scratch` 与 `asset-store` 是否完整（1332 个素材），重新执行 `npm run scratch:install -- --force` 后重新构建。
  - `npm run scratch:install` 下载失败：见 3.3「离线/弱网处理」，从旧服务器拷贝产物。

---

## 8. 注意事项

- **数据库**：SQLite 单文件，当前采用账号分配制；在线备份使用 SQLite Backup API（`scripts/backup_sqlite.py`），备份在本地 `backups/`，重要数据请另存异地。
- **安全边界**：未登录用户只读浏览题目；作答、结果与用户存档要求 learner 登录，家长只能读取显式关联孩子的汇总记录，维护功能要求 admin。不要将 Node 的 3000 端口直接暴露公网。
- **题图**：`data/media/` 随仓库走；题库 JSON 是唯一事实来源，上线后不要手改 `prisma/dev.db`。
- **磁盘空间**：`node_modules` 约 800MB、`public/scratch` 约 140MB、`public/python` 约 12MB、`.next` 约 130MB，加上每份 DB 备份和 uploads tar，建议新服务器磁盘至少预留 3–5GB。`.next`、`node_modules` 不入库，由部署自动生成。
- **权限**：运行用户需要对项目根目录、`prisma/`、`.uploads/`、`backups/`、`logs/` 有写权限；`data/` 与 `public/` 需可读。
- **系统时区**：答题/提交/日志时间由服务器本地时区决定；新服务器按需设置 `timedatectl set-timezone Asia/Shanghai`。
