# 工程加固设计文档（架构评审落地）

> 状态：阶段零至阶段三已全部实现（2026-12-31）；阶段四（R1/R2、D3、OPT-002）按需另排期
> 日期：2026-12-31
> 范围：落实 [architecture-review-2026-12-31.md](architecture-review-2026-12-31.md) 中 P0/P1/P2 风险，覆盖作答资源归属校验、交卷成绩快照不可变、仓储拆分、文件存储一致性、自动化测试、Prisma Migrate 与错误结构统一。
> 关联文档：[architecture-review-2026-12-31.md](architecture-review-2026-12-31.md)、[review.md](review.md)、[plan.md](plan.md)、[feature-backlog.md](feature-backlog.md)、[optimization-backlog.md](optimization-backlog.md)、[deploy/README.md](../deploy/README.md)

---

## 1. 背景与目标

工程架构评审指出，当前一期产品骨架完整（题库、判分、作答、文件存档、部署、备份、校验链路均已落地），但在「开放多用户」与「长期维护」两个方向上有结构性欠账。核心风险不在功能缺失，而在**边界收敛**：

- 作答/草稿/结果读取的资源归属校验不一致，固定本机用户掩盖了越权风险（P0）。
- 交卷成绩读取链路重读「当前题库」，题库纠错后历史成绩展示可能漂移（P1）。
- `lib/data/prisma-repository.ts` 已膨胀到 1429 行，成为超大单例（P1）。
- 数据库与上传文件分两步写，缺少事务边界与补偿（P1）。
- 无应用级自动化测试，构建通过只能证明能编译（P1）。
- 数据库演进仍用 `prisma db push`，无迁移历史（P2）。
- 页面 / server action / route handler 的错误结构不统一（P2）。

本设计文档的目标：

1. 为以上每项给出**方案、数据模型变更、设计决策与验收标准**，作为后续实现的唯一契约。
2. 明确**分阶段实施顺序**，遵守「先文档 → 评审 → 实现」的流程。
3. 保持一期「单用户自用」前提不变，但把归属校验边界建好，使二期接入登录后只需替换认证边界、不改业务方法。

---

## 2. 范围与实施顺序

| 阶段 | 内容 | 优先级 | 依赖 | 状态 |
|---|---|---|---|---|
| 阶段零 | 用户账号与角色模型（见 [user-account-design.md](user-account-design.md)） | 第一优先（前置） | 无 | 已实现 |
| 阶段一 | §3.1 归属校验（P0）、§3.2 成绩快照不可变（P1）、§3.5 测试基建（P1） | 第一优先 | 阶段零 | 已实现 |
| 阶段二 | §3.3 仓储拆分（P1）、§3.4 文件补偿与一致性（P1） | 第二优先 | 测试基建 | 已实现 |
| 阶段三 | §3.6 Prisma Migrate（P2）、§3.7 错误结构统一（P2） | 第二/三优先 | 阶段二 | 已实现 |
| 阶段四（按需） | HTML 标签渲染 + 图片 alt（对应 review R1/R2）、题目本体 ID 拆分（review D3）、Scratch 动态评分（OPT-002） | 第三优先 | 待评估 | 本设计不展开 |

阶段四仅登记在案（沿用 [review.md](review.md) 既有结论与 [optimization-backlog.md](optimization-backlog.md)），本设计聚焦阶段一至三。

---

## 3. 方案设计

### 3.1 作答资源归属校验（P0）

**现状（问题）**

`lib/data/repository.ts` 的 `AttemptRepository` 里，方法签名不统一：

| 方法 | 是否带 userId | 备注 |
|---|---|---|
| `start / saveElapsed / getTiming / scoreCoding / listForUser / paperProgress` | ✅ 已带 | 仓储内部用 `where: { id, userId }` |
| `saveAnswer / submit / get / getDraft / answersOf` | ❌ 不带 | 仓储用 `findUnique({ where: { id } })` 或 `loadGradable(attemptId)`，只按 attemptId 取数 |

受影响的调用点：

- `app/practice/[slug]/actions.ts`：`saveAnswerAction(attemptId, …)`、`submitAttemptAction(attemptId, …)`。
- `app/actions.ts`：`saveCodingScoreAction`（已带 userId，但需复核一致性）。
- `app/result/[id]/page.tsx`：`attemptRepository.get(id)`、`attemptRepository.answersOf(id)` 不带 userId（`scratchSubmissionRepository.listForAttempt` 与 `pythonSubmissionRepository.listForAttempt` 已带）。
- `app/api/practice/attempts/[id]/elapsed/route.ts`：已通过 `getTiming/saveElapsed` 带 userId，无需改动签名，仅复核。
- `app/settings/actions.ts`：题库纠错写回 `saveQuestionAction` 等无维护者角色校验，仅靠页面 `DesktopOnlyGate` 隐藏入口。

**方案**

1. **仓储接口强制 `userId + attemptId`**：`saveAnswer` / `submit` / `get` / `getDraft` / `answersOf` 全部改为 `(userId: string, attemptId: string, …)`。
2. **查询统一改用 `findFirst({ where: { id: attemptId, userId } })`**；未命中时返回 `null` / 抛领域错误，**不区分「不存在」与「无权」**，避免通过报错差异枚举他人资源。
3. **`loadGradable`（`submit()` 内部）同样接受 `userId` 并过滤**，保证交卷也走归属校验。
4. **server action / 页面在入口解析当前用户**：`requireLearner()` 从 httpOnly signed cookie 会话解析当前用户，把 userId 传给仓储；不在前端传 userId。
5. **维护者角色校验边界**：在 `lib/auth.ts` 增加 `requireMaintainer()`（校验 `role === "admin"`，见用户角色设计）；`app/settings/actions.ts` 的写操作（清数据 / 备份删除 / 纠错写回 / 反馈处理）开头调用，替代「仅靠 PC 隐藏入口」。

`Attempt`、`Favorite` 继续带 `userId`（硬约束 #8）；账号与登录实现见 [user-account-design.md](user-account-design.md)。

### 3.2 交卷成绩快照不可变（P1）

**现状（问题）**

`app/result/[id]/page.tsx` 的数据流：

```text
attemptRepository.get(id)        → 读 Attempt（存有 score/correctCount/elapsedSec）
paperRepository.get(paperId)     → 重读「当前」题库 Paper
attemptRepository.answersOf(id)  → 读逐题 isCorrect（交卷时已回写）
toResultQuestions(paper, map, …) → 用当前题库的题干/解析/正确答案 与 历史 isCorrect 组合展示
```

交卷时 `submit()` 已经用「交卷那一刻的题库」重算并回写了 `Attempt.score / correctCount / AttemptAnswer.isCorrect`，所以**分数本身不变**；但结果页展示的「正确答案 / 解析 / 选项」来自 `paperRepository.get()` 的**当前**题库。一旦某题经纠错写回 JSON 并重新 seed，历史答卷会出现「判对错用的是旧口径、展示的正确答案/解析却是新口径」的错位。

**方案**

1. **交卷时持久化判分快照**：`submit()` 在事务内把逐题判分结果写入 `Attempt.snapshotJson`（结构见 §4），并把当时的 `Paper.contentHash` 抄入 `Attempt.paperSnapshotKey`。`exam` 与 `practice` 两种模式都写。
2. **结果页优先读快照**：`snapshotJson` 非空时，逐题「是否正确 / 正确答案 / 解析 / 分值」从快照渲染，不再回读当前题库的答案与解析；题干/选项图仍可读当前题库（内容展示不涉及判分）。
3. **版本漂移提示**：`attempt.paperSnapshotKey !== paper.contentHash` 时，结果页顶部显示提示条「题库已在交卷后更新，本卷成绩按交卷时的判定保留，不重算」。不自动重算，保持成绩不可变。
4. **旧数据兼容**：历史 attempt 的 `snapshotJson` 为空，结果页回退到现状行为（重读题库 + 历史 isCorrect），不迁移历史数据。

### 3.3 仓储拆分（P1）

**现状（问题）**：`lib/data/prisma-repository.ts` 1429 行，一个类同时承担卷、作答、收藏、纠错、Scratch、Python 与文件存储的接口适配、业务规则、DB 查询与磁盘一致性。

**方案**

按领域拆为领域实现文件（含阶段零新增的 user-repository），接口契约（`lib/data/repository.ts`）不变：

```text
lib/data/
  prisma-repository.ts        → 已删除（拆分后）
  paper-repository.ts         → PaperRepository
  attempt-repository.ts       → AttemptRepository
  study-repository.ts         → StudyRepository（收藏/错题）
  question-report-repository.ts → QuestionReportRepository
  scratch-repository.ts       → ScratchDraftRepository + ScratchSubmissionRepository
  python-repository.ts        → PythonDraftRepository + PythonSubmissionRepository
  user-repository.ts          → UserRepository（阶段零）
  shared.ts                   → PrismaClient 实例、映射助手、文件存储单例等公共部分
  index.ts                    → 唯一出口，导出各 repository 单例（页面不直接依赖实现）
```

**约束**：纯重构、零行为变更；在 §3.5 的测试基建落地后再执行，用测试守护不回归。

### 3.4 文件存储补偿与一致性（P1）

**现状（问题）**：Scratch/Python 草稿与提交快照「先写文件 → 再写 Prisma 元数据」。若元数据写失败，留下孤立文件；`clearUserData` 里 DB 删除与磁盘清理分离，中途失败可能不一致。

**方案**

1. **补偿顺序**：先写文件，再写元数据；元数据写失败时回滚删除刚写入的文件（best-effort 补偿，失败仅记日志不抛错覆盖主错误）。
2. **提交快照只在 DB 提交成功后对外可见**：`submit()` 保持「写文件 → 写 Prisma 行」顺序，但 Prisma 行创建成功后才返回 meta；文件写入失败直接抛错、不写元数据。
3. **孤立文件周期清理**：新增 `scripts/cleanup_orphans.py`，扫描 `.uploads/`，删除未被任何 Prisma 行引用的文件；默认 `--dry-run`，加 `--apply` 才真删。
4. **备份/恢复校验对应关系**：`scripts/backup_sqlite.py` 扩展 `--uploads`，同时校验 SQLite 元数据与 `.uploads/` 文件的一一对应（缺失文件 / 多余文件 / 大小 sha 不符均告警）；发布脚本备份数据库时自动传入。
5. **实现落点**：`scratch-repository.ts` / `python-repository.ts` 在 Prisma 写入失败时 best-effort 删除刚写入文件；`scratch-submission-store.ts` / `python-file-store.ts` 补按 `storageKey` 删除单文件的 `remove()`；`scripts/cleanup_orphans.py` 支持 `--db`、`--uploads`、`--apply`（默认 dry-run，并报告缺失文件）。

### 3.5 自动化测试（P1）

**现状（问题）**：`package.json` 无 `test` script，无 vitest/jest；构建通过只能证明编译与静态生成。

**方案**

1. 引入 **vitest**（对 TS 友好、快、契合 Next.js 生态），新增脚本 `"test": "vitest run"`。
2. 测试分层：
   - **纯函数层（无 IO）**：`lib/domain/scoring.ts`（单选/多选/判断/编程、全对给分、分值口径）、`lib/view/adapters.ts`（`htmlToBlocks` 标签渲染回归）。
   - **仓储层（SQLite 临时库）**：用独立 `DATABASE_URL=file:./test.db` 跑 Prisma，覆盖并发交卷幂等、跨用户读写拒绝、判分快照重算一致性、文件-元数据关联。
   - **校验回归**：题库 fixture 与 `validate:data` 已在 Python 侧覆盖，TS 侧补 scoring/adapters fixture 快照测试。
3. 串行约束：遵守 [incidents.md](incidents.md) 与 [AGENTS.md](../AGENTS.md) §6——本机 2 核 4GB，测试必须串行，与构建/浏览器自动化不并行。
4. CI 纳入（阶段二）：`npm ci → validate:data → test → build` 顺序。

### 3.6 Prisma Migrate（P2）

**现状（问题）**：`prisma db push` 无迁移历史、不可回滚、不可审计。

**方案**

1. 从当前 schema 生成 baseline 迁移：`prisma/migrations/0001_init/migration.sql` 对应初始 schema；本轮账号与快照变更单独生成 `0002_user_accounts_snapshot/migration.sql`。现有旧库在 deploy 时由脚本检测无 `_prisma_migrations` 且已有 `User` 表后执行 `prisma migrate resolve --applied 0001_init`，再由 `migrate deploy` 应用 0002+。
2. `package.json` 增加 `"db:migrate": "prisma migrate deploy"`；`db:push` 保留给本地开发。
3. `deploy/deploy.sh` 用 `prisma migrate deploy` 替代 `db push`，执行前先热备份（并带 `--uploads .uploads` 校验）。
4. 已同步 [deploy/README.md](../deploy/README.md) 定制项清单、首次部署、恢复与常见问题说明（硬约束 #9）。
5. 已在临时空库与模拟旧库（含历史 `User`/`Attempt` 数据）演练：空库应用 0001+0002，旧库自动标记 0001 后应用 0002，数据保留。

### 3.7 错误结构统一（P2）

**现状（问题）**：部分仓储抛异常、部分 server action 返回 `{ ok: false }`、部分 route handler 自行生成错误响应。

**方案**

1. `lib/domain/errors.ts` 定义领域错误：`AppError(code, message, httpStatus?)`，code ∈ `NOT_FOUND / FORBIDDEN / CONFLICT / VALIDATION / INTERNAL`；`toAppError` 把未知异常归一为 `INTERNAL` 且不回显原始异常信息；`ScratchDraftError` / `PythonCodeError` 继承 `AppError`（保留 `legacyCode` 与 413 语义）。
2. 仓储层只抛 `AppError`；user-repository 将 Prisma `P2002` 映射为 `CONFLICT`；不向页面暴露 Prisma / 文件系统原始错误。
3. server action 统一返回结构化结果 `{ ok: true, data } | { ok: false, error: { code, message } }`（`ActionResult<T>`）；已有按阶段返回的保存/反馈结果也补 `error` 字段兼容现有 UI；route handler 统一返回 `{ error: { code, message } }` + 对应 HTTP 状态码，客户端用 `readApiErrorMessage` 兼容读取新旧格式。

---

## 4. 数据模型变更

仅阶段一涉及 schema 变更（均为新增字段，向后兼容，不需要改旧数据）：

```prisma
model Paper {
  // …现有字段…
  contentHash String @default("") // seed 时对题目/答案/分值/解析计算稳定哈希
}

model Attempt {
  // …现有字段…
  snapshotJson     String @default("{}") // 交卷时逐题判分快照
  paperSnapshotKey String @default("")   // 交卷时 Paper.contentHash 的拷贝
}
```

`snapshotJson` 结构（按 questionId 为键）：

```jsonc
{
  "cie-scratch-l1-202603-q01": {
    "type": "single",          // single | multiple | judge | coding
    "score": 2,                // 该题分值
    "answer": ["C"],           // 用户答案
    "isCorrect": true,         // 判分结果
    "correctOptions": ["C"],   // 正确选项（客观题）
    "analysis": "解析文本"      // 交卷时该题解析
  }
}
```

`Paper.contentHash` 计算口径：对每题的 `id + stem + 选项(label, content, image, isCorrect) + score + analysis` 稳定排序后做 SHA-256；由 `prisma/seed.ts` 在 upsert 后写入。

---

## 5. 设计决策

| 编号 | 决策 | 结论 | 理由 |
|---|---|---|---|
| H1 | 归属校验的「未命中」语义 | `findFirst({ id, userId })`，不区分不存在与无权，统一返回 null/拒绝 | 避免通过报错差异枚举他人资源 |
| H2 | userId 由谁传入 | server action / 页面用 `getCurrentUserId()` 从会话解析，前端不传 | 唯一认证边界；会话与角色模型见 [user-account-design.md](user-account-design.md) |
| H3 | 交卷成绩是否可被纠错回溯 | 不可变，交卷持久化快照，只提示不重算 | 成绩是「某时点的判定」，纠错应向前生效 |
| H4 | 快照是否迁移历史数据 | 否，空快照回退现状行为 | 历史卷无需重算，避免误导 |
| H5 | 仓储拆分是否改行为 | 纯重构零行为变更，先建测试再拆 | 降低回归风险 |
| H6 | 测试框架 | vitest | TS 友好、快、契合 Next.js |
| H7 | 迁移策略 | baseline migration + `migrate deploy`，保留 `db push` 给本地 | 获得审计与回滚能力 |
| H8 | 文件补偿语义 | 写文件失败不写元数据；元数据失败删除文件（best-effort） | 不引入分布式事务，代价可接受 |

---

## 6. 验收标准

**阶段一**

- [x] 任意不属于当前用户的 `attemptId` 调用 `saveAnswer / submit / get / getDraft / answersOf / elapsed` 均被拒绝（返回 null 或 FORBIDDEN），且不泄露资源是否存在。
- [x] 结果页 / 答题页 / 计时 / 编程评分 / 纠错反馈全链路通过 userId 校验后可用，正常作答闭环不回归。
- [x] 交卷后 `Attempt.snapshotJson` 非空且与 `Attempt.score / correctCount` 一致；题库纠错并重新 seed 后，已交卷结果页展示不变，仅出现「题库已更新」提示条。
- [x] `vitest run` 通过，覆盖并发交卷幂等、跨用户拒绝、判分快照一致性、`htmlToBlocks` 渲染、scoring 规则。
- [x] `npx prisma db push`、`npx tsc --noEmit`、`npm run build`、`npm run validate:data` 通过。

**阶段二**

- [x] `lib/data/` 拆为 6 个领域仓储 + shared，`index.ts` 唯一出口，页面无直接依赖具体实现；测试与构建不回归。
- [x] 草稿/提交写文件失败不产生可被查询的元数据；孤立文件清理脚本 `--dry-run` 可列出、`--apply` 可删除；备份校验 SQLite 与 `.uploads/` 对应关系。

**阶段三**

- [x] `prisma/migrations/` 存在 baseline；`prisma migrate deploy` 在空库与现有库均可执行；deploy.sh 改为迁移前备份 + `migrate deploy`。
- [x] 仓储抛 `AppError`，server action 与 route handler 返回统一结构化错误，不暴露内部异常。

**验证记录（2026-12-31）**

- `npx tsc --noEmit` 通过；`npm run validate:data` 通过（考级 0 错误 19 条已知人工复核提示、信息素养 23 套、家长规划 2 份）；`npm run build` 通过。
- `npx vitest run`：4 个测试文件、18 个用例全通过（`scoring` / `adapters` / `errors` / 临时 SQLite 仓储集成测试：跨用户拒绝、并发交卷幂等、题库漂移后快照不变、编程评分回写快照、收藏幂等）。
- `prisma migrate deploy` 在临时空库与模拟旧库上通过；`deploy/deploy.sh` 通过 `bash -n`；`cleanup_orphans.py` 与 `backup_sqlite.py --uploads` 通过 `py_compile` 与本地演练。

---

## 7. 非目标（本期不做）

- 公开注册、找回密码、Postgres 与完整 RBAC 权限后台（不在本阶段范围内）。
- 题库知识点 `kpCode` 标注与按知识点聚合（依赖题库补标，另排期）。
- Scratch 运行态动态评分（OPT-002，触发条件评估见 [optimization-backlog.md](optimization-backlog.md)）。
- HTML 标签渲染与图片 alt 的完整实现（R1/R2，阶段四按需）。
