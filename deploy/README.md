# 云端发布（IP + 子路径）

## 部署形态

这个站点用了 server actions 和 Prisma，答题、判分、交卷都在服务端跑，`next build` 产出的是可被 Node 执行的产物，不是一堆静态 HTML。前期直接通过服务器 IP 访问，并且 nginx 上还挂着其他站点，所以统一走**子路径**（默认 `/kids-coding`），不占用根路径 `/`：

```
浏览器 → nginx :80 /kids-coding/ → Node 进程（127.0.0.1:3000） → SQLite
```

代码放在 `/var/www/kids-coding-exam` 只是存放位置，**不会**配成 nginx 的 `root`。`BASE_PATH` 在 `.env`、`next.config.mjs`、`deploy.sh` 与 nginx `location` 中保持一致。

## 首次部署

```bash
# 1. 服务器装依赖（Rocky/Alma 示例）
sudo dnf install -y nginx git
# Node >= 20、Python 3 与 pm2 按机器已有安装
# Python 3 用于发布前的独立题库校验，不可省略
sudo npm i -g pm2

# 2. 拉代码
sudo mkdir -p /var/www && cd /var/www
sudo git clone git@github.com:devfan2021/kids-coding.git kids-coding-exam
cd kids-coding-exam
sudo chown -R $USER:$USER .

# 3. 配置环境变量
cp .env.example .env
vim .env                      # 至少确认 DATABASE_URL 与 BASE_PATH=/kids-coding

# 4. 配置 nginx（加到已有默认站点的 default.d 或已有 server 块）
sudo cp deploy/nginx.conf.example /etc/nginx/default.d/kids-coding.conf
# 如改了 BASE_PATH，同时改这里的 location /xxx 与 X-Forwarded-Prefix
sudo /usr/sbin/nginx -t && sudo systemctl reload nginx

# 5. 首次发布
bash deploy/deploy.sh --nginx
```

首次运行会自动：装依赖 → 建库 → **独立校验正式题库 JSON 与图片** → 导入 `data/papers/*.json` → 拉取 Scratch 编辑器静态产物 → 构建 → pm2 启动 → 健康检查。题库校验失败会阻断 seed 和后续发布。

编辑器产物（`public/scratch`，约 86 MB）不进版本库，由 `npm run scratch:install` 从 npm 拉取 `scratch-gui` 预构建包生成；脚本幂等，已存在则跳过，这一步必须在 `npm run build` 之前完成。

首次部署后设置开机自启：

```bash
pm2 startup systemd -u root --hp /root
pm2 save
```

## 日常发布

```bash
cd /var/www/kids-coding-exam
bash deploy/deploy.sh            # 自动 git reset --hard origin/main
bash deploy/deploy.sh --nginx    # 改了 nginx 配置时加上
```

常用参数：

| 参数 | 作用 |
|---|---|
| `--no-pull` | 已手动 pull 过，跳过拉取 |
| `--no-install` | 依赖没变时跳过 `npm ci` |
| `--no-seed` | 题库 JSON 没变时跳过入库 |
| `--no-scratch` | 跳过 Scratch 编辑器静态产物（此时在线编程页 `/lab` 不可用） |
| `--no-build` | 只重启进程 |
| `--nginx` | 校验并 reload nginx |
| `--dirty` | 允许工作区有改动（调试用） |

## 脚本做了什么

1. 环境检查（Node ≥ 20、Python 3、.env、git 仓库、无并发部署），读取 `BASE_PATH`（默认 `/kids-coding`）
2. `git fetch` + `reset --hard origin/main`（工作区不干净会直接拒绝）
3. `npm ci`
4. 备份 `prisma/dev.db` 与 `.uploads/scratch/`、`.uploads/scratch-submissions/` 到 `backups/`，只保留最近 10 份
5. `prisma generate` + `db push`（非破坏性）
6. `npm run db:seed`：先由 `predb:seed` 执行 `validate:data`，独立重算题量、答案、图片与完整性；通过后才幂等入库
7. 以 `BASE_PATH=$BASE_PATH` 执行 `npm run build`
8. `pm2 startOrReload` 或 `systemctl restart`
9. 探活 `http://127.0.0.1:3000$BASE_PATH/` 最多 30 秒，失败即报错退出
10. 可选 reload nginx

## 访问

- 地址：`http://<服务器IP>/kids-coding`（默认 IP 站点会匹配 `/etc/nginx/default.d/*.conf`）
- 若想让其他应用继续用 `/`，不要新建 `default_server`，只加一个 `location` 即可。

## 回滚

脚本失败时会打印回滚命令，核心是：

```bash
git reset --hard <上一个 commit>
cp backups/dev-<时间>.db prisma/dev.db     # 题库结构变动导致数据异常时才需要
npm ci && npm run db:seed && npm run build
pm2 startOrReload deploy/ecosystem.config.cjs
```

## 注意

- **数据库备份**：SQLite 单文件，脚本已自动备份，但恢复是手动的；正式给多人用之前建议换 Postgres
- **题图**：`data/media/` 随仓库走，80 张约 1.4MB；题图变多后建议迁对象存储
- **端口**：默认 3000，改端口要同时改 `deploy/ecosystem.config.cjs` 和 nginx 配置
- **子路径**：若修改 `BASE_PATH`，需同步修改 `.env`、nginx location、`deploy/ecosystem.config.cjs` 的默认值，并重新构建
- **权限**：用 systemd 时注意 `WorkingDirectory` 与运行用户对 `prisma/dev.db`、`data/` 有读写权限
