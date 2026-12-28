# 云端发布

## 为什么不能把产物直接放进 nginx 的 root

这个站点用了 server actions 和 Prisma，答题、判分、交卷都在服务端跑，`next build` 产出的是可被 Node 执行的产物，不是一堆静态 HTML。所以：

```
浏览器 → nginx（反向代理 80/443） → Node 进程（127.0.0.1:3000，常驻） → SQLite
```

代码放在 `/var/www/kids-coding-exam` 只是存放位置，**不会**配成 nginx 的 `root`。

## 首次部署

```bash
# 1. 服务器装依赖（Ubuntu 示例）
sudo apt update && sudo apt install -y nginx git
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm i -g pm2

# 2. 拉代码
sudo mkdir -p /var/www && cd /var/www
sudo git clone <你的仓库地址> kids-coding-exam
cd kids-coding-exam
sudo chown -R $USER:$USER .

# 3. 配置环境变量
cp .env.example .env
vim .env                      # 至少确认 DATABASE_URL

# 4. 配置 nginx
sudo cp deploy/nginx.conf.example /etc/nginx/conf.d/kids-exam.conf
sudo vim /etc/nginx/conf.d/kids-exam.conf   # 改 server_name
sudo nginx -t && sudo systemctl reload nginx

# 5. 首次发布
bash deploy/deploy.sh --nginx
```

首次运行会自动：装依赖 → 建库 → 导入 `data/papers/*.json` → 构建 → pm2 启动 → 健康检查。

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
| `--no-build` | 只重启进程 |
| `--nginx` | 校验并 reload nginx |
| `--dirty` | 允许工作区有改动（调试用） |

## 脚本做了什么

1. 环境检查（Node ≥ 20、.env、git 仓库、无并发部署）
2. `git fetch` + `reset --hard origin/<branch>`（工作区不干净会直接拒绝）
3. `npm ci`
4. 备份 `prisma/dev.db` 到 `backups/`，只保留最近 10 份
5. `prisma generate` + `db push`（非破坏性）+ `npm run db:seed`（幂等，题库 JSON 是唯一来源）
6. `npm run build`
7. `pm2 startOrReload` 或 `systemctl restart`
8. 探活最多 30 秒，失败即报错退出
9. 可选 reload nginx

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
- **权限**：用 systemd 时注意 `WorkingDirectory` 与运行用户对 `prisma/dev.db`、`data/` 有读写权限
