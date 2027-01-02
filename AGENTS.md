# AGENTS.md

给在本仓库工作的 AI agent 与协作者的入口文件。**先读完这一页，再按任务跳转到对应文档。**

项目：少儿编程等级考试（电子学会 Scratch / Python 等）真题练习站。自用优先，现已落地账号分配制多用户基础与角色隔离。

---

## 1. 30 秒了解

| 项 | 内容 |
|---|---|
| 技术栈 | Next.js 15（App Router）+ TypeScript + Tailwind v4 + Prisma 6 + SQLite |
| 辅助脚本 | Python 3.8+ 标准库，负责真题解析与题库校验 |
| 数据链路 | 官方真题 `.doc`（实为 MHTML）→ 结构化 JSON + 独立图片 → 独立校验 → 幂等入库 |
| 部署形态 | nginx 子路径反代 → Node 常驻进程（pm2）→ SQLite |
| 已上线 | 选考试、真题列表、答题（答题卡/计时/续答）、成绩解析、错题本与重练、收藏、练习记录、Scratch/Python 在线编程与代码存档、PWA、信息素养、家长规划、设置（清理记录/备份/试卷基本信息与题目内容维护） |
| 部署与迁移 | [deploy/README.md](deploy/README.md)：定制项清单、首次部署、数据迁移、备份恢复 |

---

## 2. 按任务找文档

| 你要做的事 | 必读 | 不要只读 |
|---|---|---|
| 新增/重做真题解析、题库校验 | [docs/exam-import-spec.md](docs/exam-import-spec.md) | 只读代码会漏掉验收流程 |
| 改页面、交互、答题逻辑 | [docs/plan.md](docs/plan.md) 的 §3、§4、§7；[docs/ui-design.md](docs/ui-design.md) 的 §2、§5、§9 | plan 偏产品规划；UI 交互与卡片布局以 ui-design.md 的准则为准 |
| 处理已知缺陷、排优先级 | [docs/review.md](docs/review.md) | 每项带状态列；修复后同步状态 |
| 做架构加固（归属校验 / 成绩快照 / 仓储拆分 / 迁移 / 测试） | [docs/architecture-hardening-design.md](docs/architecture-hardening-design.md)（评审结论见 [docs/architecture-review-2026-12-31.md](docs/architecture-review-2026-12-31.md)） | 结构级，先评审设计文档再动代码 |
| 调整用户账号与角色 | [docs/user-account-design.md](docs/user-account-design.md) | 账号分配制、暂不注册；登录与角色边界已上线 |
| 排查线上/测试环境性能或稳定性事故 | [docs/incidents.md](docs/incidents.md) | 先看事故防复发规则，避免重演 |
| 发布/迁移到云主机、修改部署或环境定制 | [deploy/README.md](deploy/README.md) 的「定制项清单」「首次部署」「迁移已有数据」 | 只看 deploy.sh 会漏掉线上环境与仓库外配置 |
| 评估后续优化项 | [docs/optimization-backlog.md](docs/optimization-backlog.md) | — |
| 审核待完善功能 | [docs/feature-backlog.md](docs/feature-backlog.md) | 以清单状态为准 |
| 上线/修复功能或调整状态后 | 同步更新对应设计文档、backlog、review、plan 与本文 §6 | 不允许只改代码不改文档 |
| 只想确认现状 | 本文 §6 | — |
| 新增模块 / 改路由结构 / 改数据模型（结构级） | 先写设计文档放 `docs/`，如 [docs/contest-module-design.md](docs/contest-module-design.md)、[docs/settings-module-design.md](docs/settings-module-design.md) | 评审通过后再动代码 |
| 新增赛事视频 / 考纲等资源文件 | [docs/resources.md](docs/resources.md) | 单文件 >300MB 禁止入库，>100MB 需先定 Git LFS 或独立脚本 |

`docs/exam-import-spec.md` 是题库工作的**唯一执行契约**，包含输入边界、JSON 契约、双跑对比、人工校对清单和交付报告模板。改动该文档必须同步校验器与 fixture。

---

## 3. 硬约束

违反其中任何一条，即使功能跑通也算返工。

1. **分层单向**：`app/` → `lib/view/` → `lib/domain/`。页面不得直接引用 Prisma；只有 `lib/data/` 领域仓储（`paper/attempt/study/question-report/scratch/python/user-repository.ts` + `shared.ts`）访问数据库，且对外只暴露 [lib/data/repository.ts](lib/data/repository.ts) 与 [lib/data/index.ts](lib/data/index.ts) 的接口。
2. **判分只有一处**：[lib/domain/scoring.ts](lib/domain/scoring.ts) 是纯函数。`exam` 模式下不得把 `isCorrect`、`analysis` 下发到客户端。
3. **题库唯一事实来源是 `data/papers/*.json`**。不得手改数据库、不得在页面里补数据；改题库只能改 JSON 并重跑 seed。
4. **解析产物必须先过独立校验**，再提升到 `data/`。校验器报错时，优先级高于“构建能跑”。
5. **不得编造内容**：原卷没有的题目、答案、解析不补；`incomplete` 不得改成 `complete`；不得删除 `dropped`、`warnings` 来制造通过结果。
6. **不得为让校验通过而修改 fixture 或原文哈希**。fixture 只在人工确认内容后更新。
7. **配置收敛**：主办方、科目、等级的取值集中在 [config/exams.ts](config/exams.ts)，不要散落在页面里。
8. **多用户基础按「账号分配制」落地**：一期引入登录与角色（learner / parent / admin，见 [docs/user-account-design.md](docs/user-account-design.md)），暂不支持注册、不接 Postgres、不做完整权限后台 UI；游客未登录只读。`Attempt`、`Favorite` 继续带 `userId`，不要为省事去掉。
9. **部署定制必须入文档**：新增或修改部署相关的路径、端口、外网依赖、静态产物、环境变量、存档目录或运行时版本时，同步更新 [deploy/README.md](deploy/README.md) 的「定制项清单」与操作步骤，确保只拿源码在新服务器按文档就能运行。
10. **结构级改动先设计后实现**：新增模块、新增分类维度、改路由结构、改数据模型这类「结构级」改动，必须先写设计文档（含背景、方案、数据模型、决策记录、验收标准）放到 `docs/` 目录，评审通过后再动代码。小改动（样式、文案、bug 修复）不受此限。
11. **信息素养解析前先核对来源**：每次解析前必须运行 `python3 scripts/check_contest_source.py "<原始文件>" ...`（`import_contest.py` 已内置）；出现重复来源、改名/年份/组别/赛程冲突、元数据缺失等告警时，先反馈人工核对，确认后再加 `--allow-review` 入库，不得跳过核对。
12. **文档状态实时同步**：功能上线、缺陷修复、范围调整、数据变化或内容入库后，必须在同一次改动中同步相关文档与清单状态：`docs/feature-backlog.md`、`docs/optimization-backlog.md`、`docs/review.md`、`docs/plan.md`、本文件 §6，以及涉及模块的设计/导入规范。不得留下过期的「未实现」「待处理」或旧数量口径；已完成项保留记录并标 `已完成`，部分完成写清剩余项。
13. **UI 交互与布局遵循统一准则**：改页面、卡片、操作入口时必须遵守 [docs/ui-design.md](docs/ui-design.md) §9——一张卡片一个主操作、禁止与整行同目标的重复按钮、空白操作行不渲染、内部信息仅管理员可见、个人进度仅本人可见、同类列表必须共用组件并同时检查考级与信息素养等所有模块。验收前逐项过 §9.3 清单。

---

## 4. 常用命令

```bash
# 开发与构建
npm run dev
npm run build

# 自动化测试（串行，勿与 build 并行）
npm test

# 题库：解析 → 独立校验 → 入库
python3 scripts/import_exam.py "<真题文件>" --out .import/run1
python3 scripts/validate_exam.py --data .import/run1 --paper <slug> \
  --expect tests/fixtures/<slug>.expected.json
python3 scripts/check_contest_source.py "<真题文件>"   # 信息素养解析前来源核对（强制）
python3 scripts/validate_exam.py --data data          # 全量校验（db:seed 前置门禁）
npm run db:seed                                      # 会先自动跑 validate:data

# 数据库
npx prisma db push          # 本地开发
npm run db:migrate          # 生产/版本化迁移：prisma migrate deploy

# 存档一致性
python3 scripts/cleanup_orphans.py --db prisma/dev.db --uploads .uploads [--apply]
python3 scripts/backup_sqlite.py --source prisma/dev.db --dest backups/dev-xxx.db --uploads .uploads
```

本地缺少 `.env` 时，命令前显式补 `DATABASE_URL="file:./dev.db"`。

发布到服务器见 [deploy/deploy.sh](deploy/deploy.sh)，不要手改服务器上的 JSON 或数据库。

---

## 5. 完成定义

| 改动类型 | 必须完成 |
|---|---|
| 题库 / 解析器 / 校验器 | 连续解析两次 → `--compare` 一致 → 基线校验通过 → 人工校对清单逐项确认 |
| 页面 / 交互 | `npm run build` 通过 → 手机与 Pad 横竖屏各走一遍答题闭环（答案、题号、倒计时不丢） |
| 部署脚本 | `bash -n deploy/deploy.sh` 通过，并在本机以跳过项演练一次 |
| 数据结构 | schema 变更生成迁移，本地 `prisma db push` / `npm run db:migrate` 与 `db:seed` 通过，旧卷答案与图片不变，`npm test` 通过 |
| 文档同步 | 涉及功能/缺陷/范围/数据状态变化时，同步更新 backlog、review、plan、AGENTS §6 与对应设计/导入规范，禁止过期状态 |

只跑通构建，不算完成。

---

## 6. 当前状态

- **题库九卷**（Scratch 7 卷、Python 1 级 2 卷）：
  - `cie-scratch-l1-202603`：37 题 / 100 分 / `complete`
  - `cie-scratch-l1-202606`：37 题 / 100 分 / `complete`
  - `cie-scratch-l1-202609`：35 题 / 96 分 / `incomplete`（原始导出缺 2 道判断题，属已知缺陷，不补写）
  - `cie-scratch-l3-202603` / `cie-scratch-l3-202609`：各 31 题 / 有效 101 分 / `complete`（原卷小节分值合计 101，卷面写 100，属原卷矛盾，保留原文）
  - `cie-scratch-l3-202606`：31 题 / 有效 101 分 / `complete`，但原卷小节分值全为 0（按同系列补 2/2/15）且 3 道问答无参考程序，两项均需人工确认
  - `cie-scratch-l4-202609`：24 题 / 100 分 / `complete`（10 单选 + 10 判断 + 4 问答，题量结构与 1/3 级不同）
  - `cie-python-l1-202606` / `cie-python-l1-202609`：各 37 题 / 100 分 / `complete`（25 单选 + 10 判断 + 2 编程，代码以 `<pre>` 保留换行）
- **解析器版本** 1.6，支持 MHTML 模板、答案区/解析区图片、选项标号「A、」与「A：」两种写法、按标题识别科目（Scratch/Python/C++/机器人）、`<pre>` 代码块保留换行、被源文档压平的 Python 代码按语句还原为逐行 `<pre>`；考级卷支持可选 `paper.tags`（`--tags` 写入，后台基本信息可编辑，卡片按共用隐藏规则展示）
- **在线编程**：Scratch（自托管 scratch-gui）与 Python（浏览器内 Pyodide 0.28.2 + Web Worker + Canvas turtle，服务端不执行用户代码）已接入 `/lab`；草稿自动保存、提交快照、结果页下载与人工确认评分均已上线
- **信息素养练习入口**：分为「刷题」组（真题练习 / 刷题 / 模拟题）与「赛事资料」组（赛事说明 / 规则解读视频 / 官方文件）；`paperKind` 区分 real / drill / mock，`Paper.tags` 持久化整套标签；`data/contest/papers` 现有 9 套真题，`drill/` 现有 9 套 2024 复赛集训刷题集，`mock/` 现有 5 套 2026 小高组挑战题模拟卷；2025 小低组初赛真卷待补资料（`data/contest/pending.json`），导入契约见 `docs/contest-practice-design.md`、`docs/contest-import-spec.md`
- **家长规划**：首页右上角「家长入口」进入 `/parent` 总览与 `/parent/plans/[slug]`；首期只读展示 2027 信息素养备赛规划（`contest-2027.json`）与 2027 年 3 月电子学会 Scratch 一级规划（`exam-cie-scratch-l1-2027-03.json`），含每周节奏与双线重叠安排，由 `scripts/validate_parent_plans.py` 校验；契约见 `docs/parent-module-design.md`
- **硬件自学（首期只读）**：首页入口 `/hardware` 为课程目录（器材两栏 + 六条开工约定 + 3 个阶段的阶段成果/能力标签 + 12 张摘要卡 + 家长参考：家长怎么陪与 7 条折叠家长常问），单周教学在 `/hardware/[no]`（先想一个问题、本周能做出、能力标签、目标、接线、示意图、积木动画、分步教学、回家还能怎么改、验收、易错、复盘问题、家长参考 + 上周/下周导航）；数据为 `data/hardware/course.json` v3（需补买 L298N + TT 电机 + 底盘 + 电池盒，合计约 43 元）；**全程 Mixly / Mind+ 拖积木不写代码**（二年级只学完 Scratch 第一阶段，文本代码等于家长代写）；第 1–5 周为详细教学试点：第 1 周实物俯视接线图（面包板 + 灯珠 + 电流流动），第 2–4 周模块式接线图（按键 / 光敏 / 超声波 + 平行线，超声波带「喊出去」声波弧线），第 5 周改为亮度对照图（0/128/255 三档 + 刻度轴）；均配积木运行动画（`components/hardware/`：闪烁可暂停并切 500/100 毫秒、按键需按住、光敏可切遮挡、超声波可拖 5–60 厘米并试听蜂鸣器、呼吸灯 0–255 往返且可手调；第 1–3 课另配音效 + 猫头鹰小搭档 + 星星奖励，纯 Web Audio / SVG / CSS，无外部素材）；12 周均补齐生活问题 `problem`、作品 `output`、能力标签 `concepts`、家庭延伸 `home`、复盘问题（答案折叠、默认收起）与 `parentNotes`；阶段有 `outcome` / `concepts`，课程级有 `parentTips` / `parentFaq`，运行时校验必填；另提供 `/hardware/guide` 作品引导图（以第 4 周测距提醒器为例的 6 步「孩子做 / 家长问 / 本步产出」图解，目录与第 4 周详情可进入）；契约见 `docs/hardware-self-study-design.md`
- **UI 视觉改版（P0–P2 完成）**：引入 `lucide-react` 图标体系（统一出口 `components/Icon.tsx`，stroke 1.8 与旧齿轮 SVG 一致）；模块色 / 科目色 / 图标沉淀进 `config/modules.ts`、`config/exams.ts`（对齐硬约束 #7）；`lib/view/theme.ts` 的 `accentTheme()` 按模块/科目色覆盖主题变量，信息素养统一青色、考级按科目色（Scratch 橙 / Python 蓝 / C++ 靛 / 机器人绿）、错题 rose、收藏 amber；首页、`/exam`、信息素养、答题、结果、记录/错题/收藏、设置、家长规划与在线编程均已图标化 + 色彩语义化；设计契约见 `docs/ui-design.md`
- **已完成补齐**：练习记录 `/me`、PWA（manifest / 图标 / Service Worker / 离线页 / 注册）、结果页题型统计与打印/导出 PDF、错题重练、`practice` 模式、同卷编程题切换、SQLite 在线热备份与定时备份模板、`BASE_PATH` 单一配置源、设置入口 `/settings`（仅 PC：全量清理做题记录、数据备份与下载、题库维护）均已上线；学生题目纠错反馈（结果页/答题页提交，`QuestionReport` 表，`/settings/review/**` 汇总处理并复用 `saveQuestionAction` 写回/校验/seed 链路）已上线，设计见 `docs/question-correction-design.md`；`/settings/review` 首页拆为「试卷维护（分类入口 → 分类试卷列表）」与「纠错反馈（按卷归组）」两区；`/settings/review/[slug]` 已重构为三 tab 试卷工作台（基本信息 / 题目内容 / 纠错反馈），支持标题、标签、年份/组别/赛程/套数/时长等试卷级字段在线写回 JSON（校验/seed/本地 commit，失败回滚），设计见 `docs/paper-editor-design.md`、`docs/settings-module-design.md`
- **用户态与权限基础（已实现）**：账号分配制登录（learner / parent / admin）、signed httpOnly cookie、密码修改、管理者账号分配/停用/角色与家长关联；访客只读预览；答题、结果、草稿、提交与编程评分均校验当前 learner 归属。历史 `local` 数据由 `user:bootstrap` 保留并提升为初始 admin
- **工程加固阶段一至三（已实现，见 [docs/architecture-hardening-design.md](docs/architecture-hardening-design.md)）**：交卷成绩快照不可变（`Attempt.snapshotJson` + `Paper.contentHash`，结果页按交卷时判定展示并提示题库更新，历史空快照回退当前题库）；vitest 测试基建（`npm test`，4 文件 18 用例覆盖 scoring/adapters/errors/临时 SQLite 仓储）；`lib/data` 拆为领域仓储 + `shared.ts`（`prisma-repository.ts` 已删除）；草稿/提交写文件失败补偿、`scripts/cleanup_orphans.py` 孤立文件清理、`backup_sqlite.py --uploads` 一致性校验；Prisma Migrate（`prisma/migrations/0001_init` + `0002_user_accounts_snapshot`，deploy 自动处理旧库 baseline 并 `migrate deploy`）；统一 `lib/domain/errors.ts` 的 `AppError` / `ActionResult` / 结构化 HTTP 错误
- **未实现 / 待补**：可视化导入新卷校对页 `/admin/import`（设置页已支持已入库题目的纠错写回与重新入库）；按知识点聚合的薄弱项（题库 `kpCode` 未标注，当前仅题型统计）；2025 小低组初赛真卷（扫描件缺文本与答案）；C++ 等其他科目在线编程；真实 Pad 主屏/双指缩放人工验收
- **已知风险**（详见 review.md、incidents.md、architecture-hardening-design.md §7）：HTML 渲染器标签与图片 `alt` 待完善（R1/R2，阶段四按需）；错题跨卷聚合未做（D3，低优先）；Scratch 仅静态检查 `project.json`，无运行态动态评分（OPT-002）；历史空快照作答与题库更新后结果页题干/选项仍读当前题库（不涉及判分，已有提示条）；本机 2 核 4GB，浏览器自动化测试与 `npm test` 必须串行执行，禁止与构建/多实例并行（见 `docs/incidents.md` INC-2026-12-29）

---

## 7. 目录职责

```text
app/            页面与 server actions（只做取数编排与渲染）
  practice/     答题页与客户端交互
  result/  wrong/  favorites/  me/  复盘与记录
  settings/     设置（仅 PC）：清理/备份/试卷基本信息编辑、题目内容修正与纠错反馈处理
  lab/          在线编程（Scratch / Python）
  contest/      信息素养（真题 / 刷题 / 模拟题 / 资料 / 视频）
  parent/       家长规划
lib/
  data/         仓储层：领域仓储（paper/attempt/study/question-report/scratch/python/user）+ shared，唯一访问数据库的位置
  domain/       纯逻辑：判分、题型、格式化、统一错误（errors.ts），无 IO、无 React
  view/         Prisma 行 → 视图模型，HTML → 结构化块
components/     渲染组件，唯一 HTML 转块的出口
config/         考试分类与等级配置
data/
  papers/       考级题库 JSON（唯一事实来源）
  contest/      信息素养题库与内容（papers / drill / mock / videos / materials）
  parent/       家长规划 JSON
  media/        题图，按 slug 分目录
  validation/   机器校验报告
resources/      内容类资源目录（规划中，见 docs/resources.md；当前赛事视频/资料实际放 data/contest/videos、materials）
scripts/        import_exam.py / import_contest.py（解析）、validate_*.py（独立校验）、backup_sqlite.py（热备份 + uploads 校验）、cleanup_orphans.py（孤立文件清理）
tests/          vitest 测试（scoring / adapters / errors / 临时 SQLite 仓储集成）
prisma/migrations/ 版本化迁移（0001_init、0002_user_accounts_snapshot）
tests/fixtures/ 回归基线
deploy/         发布脚本、nginx、pm2、systemd 模板
docs/           规划、评审、解析规范
```
