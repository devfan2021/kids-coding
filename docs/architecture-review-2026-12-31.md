# 工程架构评审（2026-12-31）

> 评审范围：当前工作区的 Next.js 应用、仓储与领域模型、题库校验、在线编程、SQLite 部署及文档
> 评审结论：一期可用，二期接入公共用户前需先补资源归属校验、迁移治理和自动化测试

## 1. 总体结论

当前工程与一期定位一致：单账号自用、服务端判分、SQLite 持久化、题库 JSON 为唯一事实来源、浏览器内运行 Python/Scratch。分层方向和主要风险控制基本成立，但随着模块扩展，仓储层和安全边界需要收敛。

**核心结论：**

- 一期运行与持续维护可接受。
- 不建议在缺少身份与归属校验的情况下开放公网多用户访问。
- 建议优先处理作答资源归属、仓储模块拆分、历史成绩快照和数据库迁移。
- 新增安全边界后应补充并建立自动化测试。

> **实现状态更新（2026-12-31）**：本评审完成后，已按用户账号设计上线账号分配制认证、learner/parent/admin 角色、作答归属校验、访客只读预览和设置端 admin 校验，原 P0 归属风险已处理。随后按 `architecture-hardening-design.md` 完成阶段一至三：交卷成绩快照不可变、vitest 自动化测试（18 用例）、`lib/data` 领域仓储拆分、文件补偿 + 孤儿清理/备份校验、Prisma Migrate（baseline + 0002）、统一 `AppError` 与结构化错误。当前仅余阶段四按需项（HTML 标签/图片 alt R1/R2、题目本体 ID D3、Scratch 运行态动态评分 OPT-002）。

## 2. 架构亮点

### 2.1 分层边界基本成立

工程遵循 `app -> lib/data -> lib/domain/view -> components` 的主要方向：

- 页面与服务端操作只通过 `lib/data` 仓储接口取数。
- 页面未直接引用 `@prisma/client` 或执行 Prisma 查询。
- `lib/domain/scoring.ts` 集中客观题判分规则。
- `lib/view/adapters.ts` 和 `lib/view/*` 负责领域对象到页面视图模型的转换。

这使题库实现、数据库替换和前端渲染能够在一定程度上独立演进。

### 2.2 判分与答案下发约束清晰

客观题判分由服务端的纯函数完成，并在作答与交卷时统一回写判分快照。`exam` 模式的数据视图不应下发 `isCorrect` 或标准解析，符合防提前看到答案的业务约束。

交卷逻辑还包含：

- 已交卷记录直接幂等返回。
- 条件更新抢占交卷权。
- 并发交卷只允许首次提交写入最终结果。
- 交卷时按当前卷重算客观题、人工评分和逐题判分快照。

### 2.3 数据链路与校验门禁完整

- 考级题库由 `data/papers/*.json` 统一管理。
- 解析器、独立校验器和 fixture 分离。
- `npm run db:seed` 前会执行题库全量校验。
- 部署脚本会进行 SQLite 在线热备份。
- SQLite 与 `.uploads/` 分别保存元数据和文件存档，迁移时已有成对备份说明。

这套链路能有效降低题库脏数据直接进入正式数据的风险。

### 2.4 部署形态与运行时边界明确

子路径、nginx、Node、pm2/systemd、SQLite 和静态编辑器资源的职责明确。Python 与 Scratch 用户代码在浏览器中运行，服务器不执行学生代码，降低了服务端沙箱与任意代码执行风险。

## 3. 主要架构风险

### P0：作答资源缺少归属校验

关键位置：

- `app/practice/[slug]/actions.ts`
- `app/actions.ts`
- `app/api/practice/attempts/[id]/elapsed/route.ts`
- `app/result/[id]/page.tsx`
- `lib/data/prisma-repository.ts`

固定本机用户掩盖了以下问题：

- 只持有任意 `attemptId` 就可能读取草稿、修改答案或交卷。
- 结果页按作答记录 ID 直接取数，未校验作答归属。
- 计时接口按用户和作答 ID 查询，仓储方法存在部分校验，但交卷与答案保存尚未统一。
- 编程提交会校验作答所属用户，但其余入口不够一致。

**建议：**

1. 仓储接口强制接收 `userId + attemptId`。
2. 所有作答读写方法统一校验 `attempt.userId === userId`。
3. 设置维护者角色校验，不只依赖设置页入口隐藏。
4. 在接入认证前可先由一个集中认证边界完成校验，再逐步替换固定 `local` 用户。

### P1：仓储模块已形成超大单例

`lib/data/prisma-repository.ts` 约 1429 行，集中负责卷、作答、收藏、纠错、Scratch、Python 和文件存储。该模块同时承担接口适配、业务规则、数据库查询和磁盘一致性，后续修改影响面较大。

**建议拆分为：**

- `paper-repository.ts`
- `attempt-repository.ts`
- `study-repository.ts`
- `question-report-repository.ts`
- `scratch-repository.ts`
- `python-repository.ts`

仍由 `lib/data/index.ts` 和 `lib/data/repository.ts` 统一暴露接口，页面不直接依赖具体实现。

### P1：数据库与上传文件缺少统一事务边界

Scratch/Python 草稿和提交快照先写文件，再写 Prisma 元数据。部分失败可能形成孤立文件；清理作答时数据库删除和磁盘清理分离，也可能形成不一致状态。

**建议：**

- 为文件写入和元数据写入增加补偿逻辑。
- 数据库提交成功后再暴露提交快照。
- 周期性清理孤立的草稿与提交文件。
- 备份与恢复时同时校验 SQLite 与 `.uploads/` 对应关系。

### P1：交卷判分可能随题库纠错而变化

交卷时读取当前题库重算客观题和人工评分快照。题库纠错、重新导入或重新 seed 后，历史作答的展示成绩可能随题库改动变化。

**建议：**

- 明确已交卷成绩的不可变语义。
- 保存交卷时的题目版本、分值和判分快照。
- 若允许题库纠错影响旧成绩，需要记录版本差异并给用户明确提示。

### P1：缺少应用级自动化测试

当前没有可执行的 test script，也未发现完整的 TypeScript/React 测试体系。构建通过只能证明编译和静态生成，不能覆盖并发交卷、归属校验、计时、判分快照和文件一致性。

**建议优先覆盖：**

- 并发交卷幂等。
- 跨用户作答读写拒绝。
- 提交后重算成绩的一致性。
- 文件与数据库关联一致性。
- HTML 标签渲染。
- 题库 fixture 和校验回归。

### P2：数据库演进仍依赖 `prisma db push`

一期无迁移历史、回滚和审计。当前数据量较小可接受，但新增字段、修复数据或接入多用户后会增加部署风险。

**建议：**

- 在多用户版本或首次持久化破坏性变更前切换到 Prisma Migrate。
- 发布脚本执行迁移前先备份。
- 将迁移纳入版本库并在生产发布日志中记录。

### P2：页面与服务端操作的错误结构不统一

部分仓储错误抛出异常，部分页面动作返回结构化结果，部分 route handler 自己生成错误响应，行为不完全一致。

**建议：**

- 为应用操作定义统一的领域错误或结构化错误结果。
- 保持 HTTP route、server action 和仓储层各自职责。
- 避免在页面上暴露 Prisma 或文件系统内部错误。

## 4. 本轮验证

本轮执行了以下验证：

- `npm run build`：通过，Next.js 生产构建和 TypeScript 检查通过。
- `npm run validate:data`：考级题库、信息素养题库和家长规划校验通过。
- 考级校验：0 个错误，保留已知人工复核提示。
- 信息素养校验：23 套通过。
- 家长规划校验：2 份通过。
- SQLite 在线备份：使用临时数据库完成备份和 `integrity_check`，通过。
- 当前服务器已将通用 `python3` 升级为 Python 3.9.6；Python 3.6 保留用于兼容。

构建前本机最初缺少 `node_modules`，执行 `npm ci` 后恢复。初始数据校验失败是本机环境仍使用 Python 3.6，升级后已消除。

## 5. 推荐实施顺序

### 第一优先级

1. 增加作答、草稿、提交和结果读取的统一归属校验。
2. 为所有与用户资源相关的接口增加测试用例。
3. 明确交卷成绩快照和题库纠错之间的语义。

### 第二优先级

1. 拆分 `prisma-repository.ts` 为领域仓储模块。
2. 切换到 Prisma Migrate。
3. 补充文件存储补偿与一致性检查。
4. 将数据校验、构建和关键仓储测试纳入 CI。

### 第三优先级

1. 补全 HTML 标签渲染和图片可访问性。
2. 按需拆分题目本体 ID 与卷内题号。
3. 评估 Scratch 动态运行态评分与渲染器升级回归。

## 6. 最终结论

这个工程已经具备完整的一期产品骨架，并不是简单的单页项目：题库、判分、作答、文件存档、部署、备份和校验链路都已落地。

主要不是“能否继续开发”，而是“什么时候开放多用户”和“是否需要拆分仓储”。在公开多用户前，应至少完成 P0 归属校验；在正式长期维护前，应完成仓储拆分、迁移治理和关键测试。


---

## 7. 落地状态（2026-12-31）

| 评审风险 | 落地结果 | 状态 |
|---|---|---|
| P0 作答资源归属 | 账号分配制会话 + 仓储强制 `userId` 校验；跨用户统一拒绝不泄露存在性 | 已解决 |
| P1 仓储超大单例 | 拆分为 paper / attempt / study / question-report / scratch / python / user 领域仓储 + `shared.ts`，`prisma-repository.ts` 删除 | 已解决 |
| P1 交卷判分随题库漂移 | `Attempt.snapshotJson` + `Paper.contentHash` 持久化；结果页按快照展示，题库更新只提示不重算；历史空快照回退 | 已解决 |
| P1 文件与元数据无事务边界 | 写文件失败不写元数据、元数据失败 best-effort 删除文件；`cleanup_orphans.py` 清理；`backup_sqlite.py --uploads` 校验 | 已解决 |
| P1 缺少自动化测试 | vitest 4 文件 18 用例：scoring / adapters / errors / 临时 SQLite 仓储集成（归属、幂等、快照、评分、收藏） | 已解决（持续补齐） |
| P2 Schema 无迁移历史 | `prisma/migrations/0001_init` + `0002_user_accounts_snapshot`；`npm run db:migrate`；deploy 备份后 `migrate deploy` 并兼容旧库 baseline | 已解决 |
| P2 错误结构不统一 | `lib/domain/errors.ts`（`AppError` / `ActionResult` / `errorResponse`）；仓储只抛 `AppError`；action 与 route handler 统一 `{ code, message }` | 已解决 |

验收记录与设计决策见 [architecture-hardening-design.md](architecture-hardening-design.md) §6。
