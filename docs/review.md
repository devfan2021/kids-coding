# 设计评审文档（Design Review）

> 评审范围：`kids-coding-exam` 当前代码与部署方案
> 初评版本：`main @ 934a950`（feat: 支持子路径部署，适配 IP 共享 nginx）；初评日期：2026-12-28
> 状态同步：**2026-12-31**（按当前代码逐项复核；阶段一至三工程加固已完成，每项已补「状态」列）
> 结论口径：账号分配制多用户基础与数据归属校验已上线；公开注册与公网开放仍需另行评估
> 维护约定：缺陷修复、方案调整或重新评估后，必须在同一次改动中同步更新本表状态与第 4–6 节。

---

## 1. 总体结论

当前实现与 `docs/plan.md` 的总体架构设计**方向一致**：四层分层、题库/作答分离、判分收敛到 domain、用户资源隔离边界已落地。可以持续运行。

2026-12-31 复核后的当前结论：

- **已完成的高优先级安全边界**：账号分配制登录、learner/parent/admin 角色、作答归属校验、访客只读预览及 admin 服务端保护（S1）。
- **已完成的架构加固（阶段一至三）**：交卷成绩快照不可变、应用级自动化测试（vitest，18 用例）、`lib/data` 领域仓储拆分、文件写入失败补偿与孤立文件清理/备份校验、Prisma Migrate 版本化迁移（O2）、统一领域错误与 server action / route handler 结构化错误（S3）。
- **已修复的运维与一致性问题**：SQLite 在线热备份、交卷幂等、判分快照统一、倒计时校准、过期提示、收藏幂等、BASE_PATH 收敛均已落地。
- **仍存在的小缺陷**：HTML 渲染器对部分标签未处理（R1 部分完成）、图片 `alt` 语义不足（R2）、错题跨卷聚合未做（D3，低优先）。
- **文档已同步**：`plan.md` §7.1 / §7.3 / §12 已按实际实现更新；后续状态变化按维护约定同步。
- **内容缺口**：2025 小低组初赛真卷待补资料、知识点 `kpCode` 未标注（详见 `feature-backlog.md` 当前剩余事项）；信息素养模拟卷已补录 5 套 2026 小高组挑战题模拟卷。

分项详见第 3 节，按严重度分级，每条给出位置、建议与状态。

---

## 2. 架构亮点（值得保留）

| 项 | 说明 |
|---|---|
| 四层分层 | `data → domain → view → components` 边界清晰，`lib/domain/*` 是纯函数、无 React/IO，可前后端复用 |
| 判分服务端化 | `exam` 模式判分只在 `lib/domain/scoring.ts` 与 server action 里做，客户端拿不到 `isCorrect`/`analysis`，符合「不下发答案」的设计 |
| 数据模型解耦 | `Question` 不持有用户数据；`PaperQuestion` 关联表实现「题-卷」多对多；`Attempt` 从第一天带 `userId`，二期加登录不改表结构 |
| 幂等入库 | 卷主键用 slug、题主键为 `<slug>-q<no>`，`seed.ts` 用 upsert + 选项整体替换 + 清理失效题，重复导入不产生脏数据 |
| 判分规则单一来源 | 多选「全对给分」等规则只写在 `scoring.ts` 一处，口径可配 |
| 子路径部署 | `basePath` / `lib/base-path.ts` / `media` route 的适配整体到位，未破坏同机其它应用；media route 做了 `normalize + startsWith` 路径穿越防护 |
| 完整性标记 | `expectedCount / completeness / completenessNote` 用「标记不阻断」处理缺题卷，符合真题来源不可控的实际情况 |

---

## 3. 问题清单

严重度：🔴 高（建议尽快处理） · 🟡 中（下个迭代处理） · 🟢 低（记录在案，择机处理）

### 3.1 安全与鉴权（二期前必修）

| 编号 | 严重度 | 位置 | 问题 | 建议 | 状态 |
|---|---|---|---|---|---|
| S1 | 🔴 | `app/practice/[slug]/actions.ts`、`app/actions.ts`、`app/settings/actions.ts` | `saveAnswerAction` / `submitAttemptAction` 不校验资源归属：拿到任意 `attemptId` 即可改答案、交卷；收藏、编程评分与设置清理均使用当前用户，但题库纠错写回无登录态校验（仅靠入口 PC 隐藏） | 一期单用户可接受；二期必须加「attempt.userId === 当前用户」校验与维护者权限校验，server action 内做（不是仅靠前端） | 已处理（2026-12-31：账号会话 + 服务端归属校验 + `requireMaintainer()`，并有仓储集成测试） |
| S2 | 🟡 | `lib/data/prisma-repository.ts` `submit()` | 交卷无幂等保护，重复调用会覆盖 `submittedAt / score / elapsedSec / correctCount`；多标签页同开同一 attempt 时可能双交卷 | `submit()` 内先判断状态，已交卷直接返回原记录；或使用带条件的 update | 已修复（`49cd23b`：状态幂等 + 条件更新） |
| S3 | 🟢 | `app/actions.ts` `toggleFavoriteAction` | 入参 `questionId` 不存在时无友好错误；server action 未统一错误处理 | 校验存在性并返回结构化结果；server action 统一包一层错误处理 | 已修复（`lib/domain/errors.ts` 统一 `AppError` 与 `ActionResult`；仓储只抛 `AppError`；server action / route handler 返回 `{ code, message }`，客户端兼容读取） |

> **S1 状态更新（2026-12-31）**：上表记录的是登录上线前状态；本轮已完成账号态、资源归属校验及 admin 服务端保护，S1 现为「已处理」。

### 3.2 数据一致性

| 编号 | 严重度 | 位置 | 问题 | 建议 | 状态 |
|---|---|---|---|---|---|
| D1 | 🟡 | `lib/data/prisma-repository.ts` | `isCorrect` 双写口径不一致：`saveAnswer` 按「答题时」判分写入 `AttemptAnswer.isCorrect`，`submit` 按「交卷时」重新判分写 `Attempt.correctCount` | 交卷时统一重算并回写逐题 `isCorrect`，使结果页只信交卷快照 | 已修复（`49cd23b`：事务内重算并回写） |
| D2 | 🟢 | `lib/data/prisma-repository.ts` `listWrong()` | 错题本未按 `mode` 过滤 | 按约定只收 `exam` 模式错题 | 已修复（`listWrong` 已过滤 `mode: "exam"`） |
| D3 | 🟢 | `lib/data/prisma-repository.ts` `listWrong()` | 错题合并以 `questionId` 为键，而题 id 含卷 slug（`<slug>-q<no>`）；同一道题被不同卷引用时无法跨卷合并 | 若短期无跨卷复用可不管；否则需引入「题目本体 id」与「卷内序号」分离 | 未处理（低优先） |
| D4 | 🟢 | `lib/data/prisma-repository.ts` `submit()` | `elapsedSec` 未按 `durationMin` 封顶 | 计算时 `min(elapsed, durationMin*60)` | 已修复（提交与计时保存均封顶） |

### 3.3 部署与运维

| 编号 | 严重度 | 位置 | 问题 | 建议 | 状态 |
|---|---|---|---|---|---|
| O1 | 🟡 | `deploy/deploy.sh` §4 | SQLite 在旧进程仍在运行时直接 `cp prisma/dev.db` 备份，可能拷到写一半的库 | 用 SQLite 在线 Backup API 或 `.backup`，并保留多份轮转 | 已修复（`scripts/backup_sqlite.py` 在线备份 + 完整性校验；deploy 前备份 + `backup-db.sh` + systemd timer） |
| O2 | 🟡 | `deploy/deploy.sh` §4 | `prisma db push` 在应用运行期间执行，且无迁移版本历史（相比 `prisma migrate` 不可回滚、不可审计） | 一期可接受；数据量上来前切 `prisma migrate`，并把 db 变更纳入版本管理 | 已修复（`prisma/migrations/0001_init` + `0002_user_accounts_snapshot`；deploy 先热备份并校验 `.uploads`，旧库自动 resolve baseline 后 `prisma migrate deploy`；本地保留 `db push`） |
| O3 | 🟡 | 多处 | `BASE_PATH` 散落 `.env`、`next.config.mjs`、`lib/base-path.ts`、`deploy.sh`、`ecosystem.config.cjs`，改一处漏一处就 404 | 收敛为单一事实源：只从 `.env` 读，构建期注入；nginx location 与 `.env` 保持一致并写入文档 | 已修复（代码侧统一从环境变量读取；nginx 为外部配置，已在 deploy/README 说明） |
| O4 | 🟢 | `deploy/deploy.sh` §2 | `git reset --hard origin/main` 会丢弃服务器上任何未提交改动（含手工修正的 `data/papers/*.json`） | 在 README 显式强调「题库修正必须走 git 提交」 | 已处理（deploy/README 已说明不要手改服务器 JSON/数据库） |

### 3.4 前端与交互

| 编号 | 严重度 | 位置 | 问题 | 建议 | 状态 |
|---|---|---|---|---|---|
| F1 | 🟡 | `app/practice/[slug]/PracticeShell.tsx` | 倒计时纯客户端 `setInterval`：后台标签页会被浏览器节流、存在漂移；同一 attempt 多标签页各自倒计时 | 剩余时间以服务端为唯一事实源（刷新即校准），客户端倒计时只做展示；交卷幂等兜底 | 已修复（elapsed API + 服务端已用时长 + `visibilitychange` 校准） |
| F2 | 🟡 | `app/practice/[slug]/PracticeShell.tsx` | 过期 attempt 打开即自动交卷，用户无法查看已答内容、也无缓冲 | 过期态先提示「已超时」，给用户主动交卷或仅查看的入口 | 已修复（超时提示条 + 用户主动交卷） |
| F3 | 🟢 | `app/actions.ts` | `revalidatePath(withBasePath("/favorites"))` 传了带 basePath 前缀的路径，调用可能不生效 | 去掉 `withBasePath` 包裹 | 已修复（统一传不带 basePath 的路径） |
| F4 | 🟢 | `app/actions.ts` `removeFavoriteAction` | 「取消收藏」实际调用 `toggleFavorite`：若收藏已被删，再次触发会反向新增 | 拆成明确的 `add` / `remove` 两个方法 | 已修复（`addFavorite` / `removeFavorite`，移除接口幂等） |

### 3.5 渲染与内容

| 编号 | 严重度 | 位置 | 问题 | 建议 | 状态 |
|---|---|---|---|---|---|
| R1 | 🟡 | `lib/view/adapters.ts` `htmlToBlocks` | 支持 `<p>` / `<pre>` / `<img>` 与常见实体，但 `<br>/<strong>/<b>/<table>/<span>` 等仍会作为字面文本泄露到界面；当前题库未触发 | 导入器输出侧做白名单清洗，或渲染侧补全标签处理；并加单元测试防止回归 | 部分处理（已补 `<pre>` 代码块；其余标签待处理） |
| R2 | 🟢 | `components/Blocks.tsx` | 图片 `alt=""`，题干图/选项图对读屏用户不可达 | 题干图给描述性 alt，选项图给 `alt="选项 A"` 之类语义 | 未处理 |
| R3 | 🟢 | `scripts/import_exam.py` `parse_options()`、202609 q03/判断题 | 解析器把提取后的正文再次追加，造成 `Castle 2 Castle 2`、`正确 正确` 等重复 | 正文只写一次，并用 fixture 锁定 | 已修复（解析器 1.2） |

### 3.6 文档一致性

| 编号 | 严重度 | 位置 | 问题 | 建议 | 状态 |
|---|---|---|---|---|---|
| C1 | 🟢 | `docs/plan.md` §7.3 | 原描述的 REST API（`/api/papers`、`/api/attempts`…）与实现不符，实际是 server actions + SSR | 更新 §7.3 为实际交互与 route handlers 清单 | 已修复（2026-12-31 同步） |
| C2 | 🟢 | `docs/plan.md` §12 | 验收清单全部未勾选，与真实完成度脱节 | 按实际勾选，未完成项注明阻塞原因 | 已修复（2026-12-31 同步） |
| C3 | 🟢 | `docs/plan.md` §6/§7 | 文档写图片产物为 webp，实际 `data/media` 为 png | 统一口径：webp 为后续优化目标，当前 PNG 可接受 | 已修复（2026-12-31 同步） |

---

## 4. 与计划的核心偏差

| 维度 | plan.md 设想 | 当前实现 |
|---|---|---|
| 接口形态 | REST API（§7.3） | 页面数据走 SSR，写操作走 server actions；仅计时、在线编程文件交换、题图与 SW 使用 Route Handler；§7.3 已按实际更新 |
| 答题模式 | `exam` / `practice` 两种，practice 即时判分 | 两种均已上线；`practice` 用于顺序练习、错题重练与信息素养刷题集 |
| 图片格式 | webp | 当前为 png；plan 已标注 webp 为后续压缩目标 |
| 已实现页面 | 选考试 / 列表 / 答题 / 结果 / 错题本 / 收藏 / 练习记录 / PWA | 均已实现；另已上线在线编程 `/lab`、信息素养模块 `/contest`、家长规划 `/parent`；仅 `/admin/import` 可视化校对页未实现 |
| PWA | 一期必做（§8、§12） | manifest、图标、Service Worker、离线页、注册组件已实现；真实 Pad 主屏走查仍需人工确认 |

---

## 5. 二期（多用户）前必须处理

按当前状态排序：

1. **S1 已处理**：用户会话、作答归属与维护者角色已在服务端校验；已有 vitest 仓储集成测试覆盖跨用户拒绝等边界，后续持续补齐。
2. **O2 已处理**：已切 `prisma migrate` 管理 schema 演进；发布脚本执行备份 + `migrate deploy`，本地开发保留 `db push`。
3. **S3 已处理**：统一 `AppError` 与 server action / route handler 错误结构，不暴露内部异常。
4. **D3 低优先**：若做跨卷复用/错题聚合，再拆分题目本体 id 与卷内序号。
5. 原列出的 S2、D1、D2、D4、F1、F2 等均已在 `49cd23b` 中处理，无需重复排期。

---

## 6. 当前后续动作（2026-12-31）

- **后续优先**：工程加固阶段一至三已完成（交卷快照、自动化测试、仓储拆分、文件补偿、Prisma Migrate、错误结构统一）；后续保持测试与迁移门禁。
- **体验小项**：R1（HTML 标签白名单/渲染）、R2（图片 alt）、D3（按需）。
- **阶段四按需**：HTML 标签渲染、图片 alt、题目本体 ID 拆分与 Scratch 运行态动态评分见 [architecture-hardening-design.md](architecture-hardening-design.md) §7 与 [optimization-backlog.md](optimization-backlog.md)。
- **内容与数据**：2025 小低组初赛真卷补资料、题库知识点 `kpCode` 标注后再做薄弱知识点统计；信息素养模拟卷已补录 5 套。
- **优化评估**：Scratch 运行态动态评分（OPT-002）继续按触发条件评估。
- **文档同步**：任何功能上线、缺陷修复、状态调整，必须在同一次改动中同步 `feature-backlog.md`、`optimization-backlog.md`、本文件与 `plan.md` 对应状态。

---

## 7. 本轮解析与发布门禁处理记录

一期仍按**单用户、自用优先**处理，不提前引入登录、权限后台或 Postgres。本轮优先解决“错误题库可能进入正式数据”的风险。

| 问题 | 处理结果 |
|---|---|
| Word 解析规则只存在于代码和对话，其他模型无法稳定复现 | **已处理**：以 [exam-import-spec.md](exam-import-spec.md) 作为唯一执行契约，包含输入边界、算法语义、人工校对和跨模型任务包 |
| 解析器自报成功，缺少独立验收 | **已处理**：`scripts/validate_exam.py` 独立重算题量、答案、HTML、图片与完整性 |
| 首份真题缺题、重复导出，后续修改容易回归 | **已处理**：固定原文 SHA-256 与 `tests/fixtures/cie-scratch-l1-202609.expected.json` |
| 解析结果缺少来源追溯 | **已处理**：记录原文 SHA-256、解析器版本、原文题序、附件/引用/导出统计 |
| 失败解析仍可能留下可入库 JSON | **已处理**：阻断错误时只写 `.rejected`，不生成正式 `.json` |
| 正式数据未经机器校验就能 `db:seed` / 云端发布 | **已处理**：`predb:seed` 强制执行 `validate:data`，发布脚本检查 Python 环境 |
| 机器通过被误认为语义正确 | **流程约束**：warning 必须人工复核；其他模型不得直接发布，详见导入规范第 9–10 节 |

纳入一期后续的导入改进：

1. 使用完整归一化题干与选项/图片证据联合去重；没有位置证据时不推断缺失区间。
2. 答案区/解析区图片已在 202606 样本中落地；单选项多图不能只取第一张后继续发布。
3. 将 reviewer、reviewedAt、sourceSha256 和接受的 warning 持久化；当前以 Git 中正式 `data/` 为人工接受边界。
4. 一套卷的数据库写操作加入事务，避免中途失败留下半套数据。
5. 每次修改导入契约，同步规范、校验器、fixture 和解析器版本，并重跑双次一致性验证。

本节只记录本轮已落地的门禁，不改变第 3–6 节对安全、判分、运维和交互问题的原有优先级。

---

## 8. 状态同步记录

| 日期 | 版本 / 依据 | 同步内容 |
|---|---|---|
| 2026-12-28 | `934a950` | 初评，记录 S/D/O/F/R/C 各类问题 |
| 2026-12-31 | `49cd23b` + 当前代码 | S2/S3(部分)/D1/D2/D4/O1/O3/O4/F1-F4/R3/C1-C3 已同步；剩余 S1、S3、D3、O2、R1(部分)、R2；plan §7.1/§7.3/§11/§12 与 feature/optimization backlog 一并更新 |
| 2026-12-31 | 设置模块上线 | 新增 `/settings`（仅 PC）：清理记录、备份、题目纠错写回 JSON → 校验 → seed → 本地 commit；S1 位置补充 settings actions；未改变一期单用户前提 |
| 2026-12-31 | 架构评审 + 加固设计 | 新增独立工程架构评审 [architecture-review-2026-12-31.md](architecture-review-2026-12-31.md) 与落地设计 [architecture-hardening-design.md](architecture-hardening-design.md)（待评审）。新增 P1 风险：仓储超大单例、DB 与上传文件无事务边界、交卷成绩随题库纠错漂移、无应用级自动化测试。既有 S1/O2/S3/R1/R2/D3/OPT-002 归并为阶段化方案（阶段一至四），详见加固设计文档 |
| 2026-12-31 | 用户态上线 | 用户登录、learner/parent/admin 权限、作答资源归属、访客预览与 admin 写操作保护已实现；S1 关闭。O2、成绩快照、测试基建等仍待完成 |
| 2026-12-31 | 工程加固阶段一至三 | 交卷成绩快照不可变、vitest 测试基建（4 文件 18 用例）、`lib/data` 领域仓储拆分、文件补偿与孤立文件清理/备份校验、Prisma Migrate（baseline + 0002）、统一错误结构完成；O2 与 S3 关闭；剩余 R1/R2/D3/OPT-002 |
