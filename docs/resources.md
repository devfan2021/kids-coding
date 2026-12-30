# 资源目录与大小限制规范

> 状态：规划中（未动代码）
> 状态说明（2026-12-31）：`resources/` 目录尚未启用；当前赛事视频与资料实际存放在 `data/contest/videos/`、`data/contest/materials/`（见 contest-module-design.md §12），本规范继续保留，待资源量增大后再决定是否启用独立 `resources/` 目录。
> 日期：2026-12-30
> 目的：给「赛事视频、考纲、介绍资料」等**内容类资源**一个统一存放目录，明确大小上限与发布链路，避免大文件把 git 仓库撑爆、把 Node 进程拖慢。
> 关联文档：[contest-module-design.md](contest-module-design.md)、[deploy/README.md](../deploy/README.md)、[AGENTS.md](../AGENTS.md)

---

## 1. 边界：三类目录各司其职

| 目录 | 职责 | 内容 | 是否入 git | 由谁 serve |
|---|---|---|---|---|
| `data/` | 题库唯一事实来源 | `papers/*.json`、`media/<slug>/` 题图 | 是 | Node route（`/media`） |
| `public/` | 前端静态资源 | icons、offline.html、scratch/pyodide（后两者 gitignore，由 install 脚本生成） | 部分（大件 gitignore） | Next 自动 serve |
| **`resources/`**（新增） | 内容类资源 | 赛事视频、考纲、介绍文档 | 视大小分层（见 §3） | 见 §5 |

关键区分：`resources/` 放的是「给人看/给人下载的内容」，不是题库、不是前端构建输入，与 `data/`、`public/` 互不重叠。

---

## 2. 目录结构

按模块 code 分目录，与 `moduleCode` 对齐（`exam` / `contest`），未来加模块直接加子目录：

```text
resources/
├── README.md              # 本目录使用说明（简短版，规范以 docs/resources.md 为准）
├── contest/               # 信息素养大赛
│   ├── videos/            # 赛事介绍视频、真题讲解视频
│   ├── docs/              # 考纲、大纲、介绍资料（PDF / Markdown）
│   ├── images/            # 封面图、介绍配图（可选）
│   └── videos.json        # 视频元数据清单（标题/路径/分类/时长）
├── exam/                  # 考级（预留，暂无资源）
└── common/                # 跨模块公共资源（预留，如统一 logo、通用说明）
```

### 2.1 视频元数据清单 `videos.json`

视频文件本身放 `videos/`，列表页渲染所需的元数据单独存一份 JSON，便于前端按分类/标题展示：

```json
[
  {
    "id": "contest-algo-intro-2025",
    "title": "算法应用主题赛 赛事介绍",
    "category": "intro",               // intro | lecture | walkthrough
    "file": "videos/algo-intro-2025.mp4",
    "cover": "images/algo-intro-2025.jpg",
    "durationSec": 184,
    "description": "赛制、分组与评分标准概述"
  }
]
```

- `category` 沿用设计文档 §3.2 的约定：`intro`（介绍）/ `lecture`（讲解）/ `walkthrough`（真题解析）。
- `file` / `cover` 为相对 `resources/contest/` 的路径，前端据此拼访问 URL。

---

## 3. 大小限制

### 3.1 硬规则

> **单文件超过 300MB 一律不允许进入仓库。**

这是「存储上限」，落地为「提交前拦截 + 发布前拦截」两道关（见 §4）。规则不区分文件类型，视频、压缩包、PDF 一视同仁。

### 3.2 与 GitHub 的实际冲突（必须注意）

GitHub 对普通仓库单文件有 **100MB 硬限制**：超过 100MB 的文件 `git push` 会被拒绝（除非启用 Git LFS）。因此单文件上限实际分三档：

| 文件大小 | 能否直接入 git | 处理方式 |
|---|---|---|
| ≤ 10MB | 能 | 直接放 `resources/` 入 git，无压力 |
| 10MB ~ 100MB | 能（逼近上限） | 入 git 但尽量压缩；避免频繁更新大文件，否则仓库体积膨胀 |
| 100MB ~ 300MB | **不能直接入 GitHub** | 二选一：① 启用 Git LFS；② 仿照 `public/scratch` 的做法 gitignore + 独立下载/拷贝脚本 |
| > 300MB | 一律禁止 | 提交前与发布前双重拦截，直接报错 |

> 结论倾向：**视频等二进制大文件优先走「gitignore + 独立脚本」模式**（项目里 `public/scratch`、`public/python/pyodide` 已有成熟先例），文档/图片/元数据 JSON 直接入 git。具体选型见 §8 待确认。

---

## 4. 大小限制的落地

不依赖人工自觉，用脚本兜底：

### 4.1 检查脚本（新增 `scripts/check_resources.py`）

- 只依赖 Python 标准库，扫描 `resources/` 递归所有文件；
- 单文件 > 300MB 记为「阻断错误」，退出码 1 并打印文件清单与大小；
- 单文件 > 100MB 记 warning（提示无法直接入 GitHub）；
- 输出统计：文件数、总大小、Top N 大文件。

### 4.2 接入点

1. **提交前**：提供 git pre-commit hook 模板（`deploy/hooks/pre-commit` 或写入 `docs` 说明），检测暂存区新增/变更文件里有没有 > 300MB 的，有则拒绝提交。
2. **发布前**：`deploy/deploy.sh` 在构建前调用 `python3 scripts/check_resources.py`，发现 > 300MB 直接 `die` 终止发布。
3. **CI/验收**：`npm run build` 前可选跑一次，纳入「发布门禁」。

> 说明：`public/scratch`、`public/python/pyodide` 是构建时由 install 脚本生成的运行时产物，**不属于 `resources/` 检查范围**，维持现状。

---

## 5. serve 方式

视频 / 大文件不应让 Node 常驻进程背内存和带宽，推荐由 nginx 直接 serve：

- **推荐**：在 nginx 增加一个 location（如 `/kids-coding-resources` 或 `/resources`）直接指向项目 `resources/` 目录，`sendfile on`，浏览器流式播放；Node 不参与。
- **首版简化**：若不想加 nginx 定制，可先用 Node route（`app/resources/[...path]/route.ts`）流式返回；但需在 route 里加 Content-Type、Range 支持，大文件性能一般。

无论哪种，`videos.json` 里的 `file`/`cover` 路径只与「访问前缀」拼接，资源实际磁盘位置（`resources/`）保持不变，切换 serve 方式不改数据。

> 此决策会新增部署定制（nginx location 或新 route），实现时必须同步更新 [deploy/README.md](../deploy/README.md) 的「定制项清单」。

---

## 6. 命名规范

- 目录与文件名：小写英文 + 连字符，**不用空格、不用中文**（避免 URL 编码与跨平台问题），中文标题一律放 `videos.json` 的 `title` 字段。
- 视频：`.mp4`（优先）/ `.webm`；封面：`.jpg`/`.png`；文档：`.pdf`/`.md`。
- 同名资源换版本：文件名带版本号或日期，如 `algo-intro-2025-v2.mp4`，覆盖旧文件前先确认无历史引用。

---

## 7. 发布链路

资源目录**整体纳入 git**（除 §3.2 决定走独立脚本的大文件外），因此 `deploy.sh` 的 `git reset --hard origin/main` 天然带上。需要补两件事：

1. `deploy.sh` 构建前跑 `check_resources.py`（300MB 门禁）。
2. 若采用 nginx 直接 serve，`deploy/nginx.conf.example` 与 `deploy/README.md` 增加对应 location 与定制项说明。

---

## 8. 待确认事项

1. 视频大文件（>100MB）的承载方式：**Git LFS** 还是 **gitignore + 独立脚本**？（建议后者，复用 `public/scratch` 先例）
2. serve 方式：**nginx 直接 serve**（推荐）还是 Node route（首版简化）？
3. 是否需要现在就建 `resources/` 目录骨架与 `check_resources.py`，还是仅先落规范文档、实现时再建。
4. 视频访问是否需要鉴权 / 防外链，还是一期公开可访问。
