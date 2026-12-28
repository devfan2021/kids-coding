# 设计评审文档（Design Review）

> 评审范围：`kids-coding-exam` 当前代码与部署方案
> 评审版本：`main @ 934a950`（feat: 支持子路径部署，适配 IP 共享 nginx）
> 评审日期：2026-12-28
> 结论口径：一期 = 单账号自用 + IP 子路径部署；二期 = 多用户注册登录、数据隔离、公网部署

---

## 1. 总体结论

当前实现与 `docs/plan.md` 的总体架构设计**方向一致**：四层分层、题库/作答分离、判分收敛到 domain、userId 预留二期，这些都落地得比较干净。可以作为一期持续运行。

但存在几类需要关注的问题：

- **一期可接受、二期前必修**：server actions 没有任何归属校验（谁拿到 `attemptId` 就能改答案/交卷/切收藏）。
- **运维可靠性**：SQLite 在进程运行中直接 `cp` 热备份，可能备份到半写状态。
- **实现与文档脱节**：`plan.md` §7.3 的 REST API 并不存在（实际是 server actions + SSR），§12 验收清单与真实完成度不一致。
- **若干小缺陷**：HTML 渲染器只支持 `<p>/<img>`、`revalidatePath` 传了 basePath 前缀、倒计时纯客户端、题库存在文字重复的脏数据等。

分项详见第 3 节，按严重度分级，每条给出位置与建议。

---

## 2. 架构亮点（值得保留）

| 项 | 说明 |
|---|---|
| 四层分层 | `data → domain → view → components` 边界清晰，`lib/domain/*` 是纯函数、无 React/IO，可前后端复用 |
| 判分服务端化 | `exam` 模式判分只在 `lib/domain/scoring.ts` 与 server action 里做，客户端拿不到 `isCorrect`/`analysis`，符合「不下发答案」的设计 |
| 数据模型解耦 | `Question` 不持有用户数据；`PaperQuestion` 关联表实现「题-卷」多对多；`Attempt` 从第一天带 `userId`，二期加登录不改表结构 |
| 幂等入库 | 卷主键用 slug、题主键用 `<slug>-q<no>`，`seed.ts` 用 upsert + 选项整体替换 + 清理失效题，重复导入不产生脏数据 |
| 判分规则单一来源 | 多选「全对给分」等规则只写在 `scoring.ts` 一处，口径可配 |
| 子路径部署 | `basePath` / `lib/base-path.ts` / `media` route 的适配整体到位，未破坏同机其它应用；media route 做了 `normalize + startsWith` 路径穿越防护 |
| 完整性标记 | `expectedCount / completeness / completenessNote` 用「标记不阻断」处理缺题卷，符合真题来源不可控的实际情况 |

---

## 3. 问题清单

严重度：🔴 高（建议尽快处理） · 🟡 中（下个迭代处理） · 🟢 低（记录在案，择机处理）

### 3.1 安全与鉴权（二期前必修）

| 编号 | 严重度 | 位置 | 问题 | 建议 |
|---|---|---|---|---|
| S1 | 🔴 | `app/practice/[slug]/actions.ts`、`app/actions.ts` | `saveAnswerAction` / `submitAttemptAction` / `toggleFavoriteAction` / `removeFavoriteAction` 均不校验资源归属：拿到任意 `attemptId` 即可改答案、交卷、改收藏 | 一期单用户可接受；二期必须加「attempt.userId === 当前用户」校验，server action 内做（不是仅靠前端） |
| S2 | 🟡 | `lib/data/prisma-repository.ts` `submit()` | 交卷无幂等保护：不检查 `status !== "submitted"`，重复调用会覆盖 `submittedAt / score / elapsedSec / correctCount`；多标签页同开同一 attempt 时可能双交卷 | `submit()` 内先判断状态，已交卷直接返回原记录；或使用带条件的 update |
| S3 | 🟢 | `app/actions.ts` `toggleFavoriteAction` | 入参 `questionId` 无校验，收藏不存在的题会触发外键约束抛 500，无友好错误 | 校验存在性并返回结构化结果；server action 统一包一层错误处理 |

### 3.2 数据一致性

| 编号 | 严重度 | 位置 | 问题 | 建议 |
|---|---|---|---|---|
| D1 | 🟡 | `lib/data/prisma-repository.ts` | `isCorrect` 双写口径不一致：`saveAnswer` 按「答题时」的题库判分写入 `AttemptAnswer.isCorrect`，`submit` 按「交卷时」的题库重新判分写 `Attempt.correctCount`。若两次之间题库被修正（重跑 seed），结果页逐题状态（读旧 `isCorrect`）与总分（新算）会不一致 | 交卷时统一重算并回写逐题 `isCorrect`，使结果页只信交卷快照；或明确「逐题状态只作参考、以总分口径为准」 |
| D2 | 🟢 | `lib/data/prisma-repository.ts` `listWrong()` | 错题本未按 `mode` 过滤；plan.md 约定「一期只收 exam 模式错题（可配置）」。当前 practice 模式 UI 未开放，暂无影响 | 二期开放 practice 时补 `attempt.mode` 过滤，口径做成配置 |
| D3 | 🟢 | `lib/data/prisma-repository.ts` `listWrong()` | 错题合并以 `questionId` 为键，而题 id 含卷 slug（`<slug>-q<no>`）；同一道真题被不同卷引用时（plan.md 强调的可复用性）无法跨卷合并 | 若短期无跨卷复用可不管；否则需引入「题目本体 id」与「卷内序号」分离，错题按本体 id 聚合 |
| D4 | 🟢 | `lib/data/prisma-repository.ts` `submit()` | `elapsedSec` 未按 `durationMin` 封顶：若倒计时失效（标签页后台节流、JS 异常），用时可能远超卷面时长 | 计算时 `min(elapsed, durationMin*60)` |

### 3.3 部署与运维

| 编号 | 严重度 | 位置 | 问题 | 建议 |
|---|---|---|---|---|
| O1 | 🟡 | `deploy/deploy.sh` §4 | SQLite 在旧进程仍在运行时直接 `cp prisma/dev.db` 备份，可能拷到写一半的库（未开 WAL 时风险更高） | 用 `sqlite3 dev.db ".backup <dest>"`，或先停/重启进程再备份，或开启 `PRAGMA journal_mode=WAL` |
| O2 | 🟡 | `deploy/deploy.sh` §4 | `prisma db push` 在应用运行期间执行，且无迁移版本历史（相比 `prisma migrate` 不可回滚、不可审计） | 一期可接受；数据量上来前切 `prisma migrate`，并把 db 变更纳入版本管理 |
| O3 | 🟡 | 多处 | `BASE_PATH` 散落 5 处：`.env`、`next.config.mjs`、`lib/base-path.ts`、`deploy.sh` 默认值、`deploy/ecosystem.config.cjs` 默认值，外加 nginx `location`，改一处漏一处就 404 | 收敛为单一事实源：只从 `.env` 读，构建期注入；`next.config.mjs`/`lib/base-path.ts` 统一从环境变量取，去掉硬编码默认值 |
| O4 | 🟢 | `deploy/deploy.sh` §2 | `git reset --hard origin/main` 会丢弃服务器上任何未提交改动（含手工修正的 `data/papers/*.json`） | 属有意为之，但需在 README 显式强调「题库修正必须走 git 提交」，避免误以为改服务器 JSON 就生效 |

### 3.4 前端与交互

| 编号 | 严重度 | 位置 | 问题 | 建议 |
|---|---|---|---|---|
| F1 | 🟡 | `app/practice/[slug]/PracticeShell.tsx` | 倒计时纯客户端 `setInterval`：后台标签页会被浏览器节流、存在漂移；同一 attempt 多标签页各自倒计时 | 剩余时间以服务端 `startedAt` 为唯一事实源（刷新即校准），客户端倒计时只做展示；跨标签页用 `BroadcastChannel` 或交卷幂等兜底 |
| F2 | 🟡 | `app/practice/[slug]/PracticeShell.tsx` | 过期 attempt 打开即自动交卷：`remaining` 初始为 0 时挂载就触发 `handleSubmit(true)`，用户无法查看已答内容、也无缓冲 | 过期态先提示「已超时」，给用户主动交卷或仅查看的入口 |
| F3 | 🟢 | `app/actions.ts` | `revalidatePath(withBasePath("/favorites"))` 传了带 basePath 前缀的路径；Next 的 `revalidatePath` 期望不带 basePath 的路径，此调用很可能不生效。因页面均为 `force-dynamic`，实际被强制动态刷新掩盖了 | 核实后去掉 `withBasePath` 包裹（改为 `/favorites`），或直接移除无用调用 |
| F4 | 🟢 | `app/actions.ts` `removeFavoriteAction` | 「取消收藏」实际调用的是 `toggleFavorite`：若收藏已被删，再次触发会反向新增 | 拆成明确的 `add` / `remove` 两个方法，语义对齐 |

### 3.5 渲染与内容

| 编号 | 严重度 | 位置 | 问题 | 建议 |
|---|---|---|---|---|
| R1 | 🟡 | `lib/view/adapters.ts` `htmlToBlocks` | 只支持 `<p>` + `<img>` 与 5 个实体（`&amp; &lt; &gt; &quot; &#39; &nbsp;`）；遇到 `<br>/<strong>/<b>/<table>/<span>` 等会作为字面文本泄露到界面。当前题库只用了 p/img 故未暴露 | 导入器输出侧做白名单清洗（只保留 p/img），或渲染侧补全标签处理；并加单元测试防止回归 |
| R2 | 🟢 | `components/Blocks.tsx` | 所有图片 `alt=""`，题干图/选项图对读屏用户不可达；选项图是「图像即答案」，无障碍语义缺失 | 题干图给描述性 alt，选项图给 `alt="选项 A"` 之类语义 |
| R3 | 🟢 | `scripts/import_exam.py` `parse_options()`、202609 q03/判断题 | 已定位为解析器把提取后的正文再次追加，造成 `Castle 2 Castle 2`、`正确 正确` 等重复，并非源文档要求 | **已随解析器 1.2 修复**：正文只写一次；202609/202606 fixture 锁定文字选项，避免用模糊去重改写原文 |

### 3.6 文档一致性

| 编号 | 严重度 | 位置 | 问题 | 建议 |
|---|---|---|---|---|
| C1 | 🟢 | `docs/plan.md` §7.3 | 描述的 REST API（`/api/papers`、`/api/attempts`…）与实现不符，实际是 server actions + 服务端渲染，无这些 API 路由 | 更新 §7.3 为「server actions 交互清单」，或明确标注该节为备选方案 |
| C2 | 🟢 | `docs/plan.md` §12 | 验收清单全部未勾选，与真实完成度（选考试/列表/答题/结果/错题/收藏已上线）脱节；PWA、`/me`、`/admin/import` 未实现 | 按实际勾选或补充「一期已完成 / 未完成」两栏，避免文档误导 |
| C3 | 🟢 | `docs/plan.md` §6/§7 | 文档写图片产物为 webp，实际 `data/media` 为 png（80 张 ≈ 1.4MB） | 统一口径（webp 为优化目标，当前 png 可接受） |

---

## 4. 与计划的核心偏差

| 维度 | plan.md 设想 | 当前实现 |
|---|---|---|
| 接口形态 | REST API（§7.3） | server actions + SSR，无独立 API 路由 |
| 答题模式 | `exam` / `practice` 两种，practice 即时判分 | 仅 `exam` 上线；`practice` 字段与 `mode` 已就绪但 UI 未开放 |
| 图片格式 | webp | png |
| 已实现页面 | 选考试 / 列表 / 答题 / 结果 / 错题本 / 收藏（§7.1） | 与实现一致；`/me` 练习记录、`/admin/import` 校对页未实现 |
| PWA | 一期必做（§8、§12） | 未实现 |

---

## 5. 二期（多用户）前必须处理

按优先级排序：

1. **S1**：所有 server actions 加归属校验（`attempt.userId`、收藏归属），这是开放多用户的前提。
2. **S2**：交卷幂等，防止双交卷/重复覆盖。
3. **D1**：统一判分快照口径（交卷时重算逐题 `isCorrect` 并回写），消除「逐题状态 vs 总分」不一致。
4. **D2/D3**：错题本按 `mode` 过滤 + 按题目本体聚合（若要做跨卷复用）。
5. **O2**：切 `prisma migrate` 管理 schema 演进，替代 `db push`。

---

## 6. 建议的后续动作

- **短期（一期运行）**：处理 O1（安全热备份）、F2（过期自动交卷体验）；R3 已随解析器 1.2 修复并加入回归基线。
- **下个迭代**：S1/S2/D1/D2 + F1 倒计时收敛 + O3 收敛 BASE_PATH 单一事实源。
- **文档同步**：把 C1/C2/C3 在 `plan.md` 里修正，让计划文档重新对齐现实，避免后续返工或误判完成度。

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
