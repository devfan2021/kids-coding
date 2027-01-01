# 设置入口设计文档

> 状态：已实现（2026-12-31，一期 + 二期一起上线）
> 日期：2026-12-31
> 范围：首页新增「设置」入口（齿轮 icon），承载三类维护者功能——清理做题记录、数据备份、题目纠错审核与在线入库。
> 关联文档：[plan.md](plan.md)、[feature-backlog.md](feature-backlog.md)、[review.md](review.md)、[deploy/README.md](../deploy/README.md)、[exam-import-spec.md](exam-import-spec.md)、[contest-import-spec.md](contest-import-spec.md)

---

## 1. 背景与目标

一期站点定位单用户自用，同一个真人扮演三个视角：

| 视角 | 定位 | 现有入口 | 操作性质 |
|---|---|---|---|
| 学生 | 刷题、错题、收藏、练习记录 | 首页默认 | 读 + 写（做题） |
| 家长 | 查看备赛规划 | 首页右上角「家长入口」 | 只读 |
| 维护者 | 管理本机数据、修正题库 | **本设计新增「设置」** | 写操作 + 破坏性 |

目标：给「维护者」一个独立、低调、**仅 PC 端可用**的入口，承载三类目前只能靠命令行/脚本完成的操作：

1. **清理做题记录**（全量，二次确认）
2. **数据备份**（在线热备份 + 下载）
3. **题目纠错审核与重新入库**（方案 B：在线编辑 → 校验 → 入库）

不改变学生/家长视角，不引入多用户。

---

## 2. 定位与职责边界（回答「与家长入口是否重叠」）

**不重叠**。家长入口与设置入口分属两个功能层次：

- 家长入口 = **内容消费**：查看规划，只读、高频、无害。
- 设置入口 = **系统维护**：清数据、备份、改题库，写操作、低频、破坏性/高风险。

两者都挤在首页右上角，因此需要视觉与语义隔离：

- 家长入口保留文字链接「家长入口 →」。
- 设置入口用**齿轮 icon**（无文字或仅 `aria-label="设置"`），更低调，避免孩子/家长误触。
- 设置入口**仅 PC 端显示**（见 §3），手机/Pad 竖屏不展示，从入口层就隔离掉移动端误操作。

> 决策 D1：设置入口与家长入口并排放在首页 header 右侧，但用 icon 形态区分；二者不合并、不互相嵌套。家长入口若未来要扩展「查看学习进度」，仍属只读内容，不并入设置。

---

## 3. 方案设计

### 3.1 首页入口

`app/page.tsx` header 右侧，在「家长入口」旁增加齿轮 icon 链接：

```text
<header 右上角>
  [家长入口 →]  [⚙]        // ⚙ 为 lucide Settings 图标，href="/settings"
```

- 仅 `lg:`（≥1024px，Pad 横屏 / PC）渲染；`lg:` 以下隐藏。
- `aria-label="设置"`，`title="设置"`。

### 3.2 路由与页面结构

```text
app/settings/
  page.tsx                    设置总览：数据板块 + 内容板块（PC only 提示）
  actions.ts                  server actions：清理、备份、纠错读写与入库
  review/
    page.tsx                  题库维护首页：tab=papers（分类入口）/ tab=reports（纠错反馈队列）
    [paperSlug]/
      page.tsx                试卷工作台：?tab=basic（基本信息）/ questions（题目内容）/ reports（纠错反馈）
      [no]/
        page.tsx              题目内容编辑表单（PC only，含预览 + 保存入库）
```

`/settings` 为维护者首页，两块卡片：

| 板块 | 内容 | 目标 |
|---|---|---|
| 数据维护 | 清理做题记录、数据备份 | 本机数据安全 |
| 内容维护 | 题目纠错审核与重新入库 | 题库修正（PC only） |

### 3.3 分层与新增模块

维护者功能的落库/文件操作走既有分层：

```text
app/settings/**           取数编排 + server actions（不直接碰 Prisma / 文件）
lib/view/                 题库 JSON → 编辑视图模型、diff 视图
lib/data/
  question-bank.ts        【新增】题库 JSON 读写层（唯一事实来源 data/*.json）
  maintenance.ts          【新增】清理用户数据、触发备份/校验/入库的编排
  repository.ts           【扩展】AttemptRepository 增 clearUserData
lib/domain/               题型/判分/题目结构校验（纯函数）
```

硬约束 1 与 3 的落地：

- 页面不直接读写 `data/*.json`，统一经 `lib/data/question-bank.ts`。
- 判分仍只在 `lib/domain/scoring.ts`；纠错只改题库 JSON，不改判分逻辑。
- 题库唯一事实来源仍是 `data/papers/*.json` 与 `data/contest/**/*.json`；纠错**不得直接改数据库**，只能写 JSON → 校验 → seed 入库。

---

## 4. 功能详细设计

### 4.1 清理做题记录（全量，二次确认）

#### 4.1.1 范围（决策 D2：只做全量，不做按卷/按模式分级）

一个「清空全部做题数据」操作，清除当前用户（`CURRENT_USER.id`，即 `local`）的：

| 数据 | 存储位置 | 处理 |
|---|---|---|
| `Attempt`（级联删 `AttemptAnswer`） | SQLite | `deleteMany`（Prisma 级联） |
| `ScratchSubmission` / `PythonSubmission` | SQLite | 随 Attempt 级联删除 |
| `ScratchDraft` / `PythonDraft` | SQLite | 按 `userId` `deleteMany` |
| `.uploads/scratch/`、`.uploads/scratch-submissions/` | 磁盘 | 删除 `local` 目录下文件 |
| `.uploads/python/`、`.uploads/python-submissions/` | 磁盘 | 删除 `local` 目录下文件 |
| `Favorite`（收藏） | SQLite | **默认保留**（见下） |

- **错题本**：`listWrong` 由 Attempt 派生，清 Attempt 即自动清空错题本，无需单独处理。
- **收藏**：收藏是独立于做题的学习数据（用户主动收藏），且不占作答空间；首期默认**保留**，不在「清空做题数据」范围内。后续如需清收藏再加独立入口（保持「全量」语义，不做细粒度勾选）。
- 清空后 `/me`、`/wrong`、`/papers` 个人进度、`/lab` 草稿均回到空状态。

#### 4.1.2 交互

1. `/settings` 数据板块 →「清理做题记录」卡片。
2. 点击后展示**影响范围**：先统计当前用户的 Attempt 数、草稿数、提交数（`count`）。
3. 二次确认：弹层要求输入「清空」二字（或勾选确认），按钮为破坏性样式（红色）。
4. 确认后调 server action `clearUserDataAction`，事务删除 DB 记录 + 删除磁盘文件，返回成功/失败与删除数量。
5. 失败时（磁盘删除失败等）已删的 DB 记录回滚（事务），返回明确错误。

#### 4.1.3 接口

```ts
// lib/data/repository.ts（AttemptRepository 扩展）
clearUserData(userId: string): Promise<{ attempts: number; drafts: number; submissions: number }>;
```

实现要点：DB 删除用 Prisma 事务；磁盘文件删除在事务提交前收集路径、提交后执行（文件系统无事务，先删 DB 再删文件；文件删除失败不阻断，返回 warning）。

### 4.2 数据备份

复用既有基础设施，UI 只做薄封装：

- `scripts/backup_sqlite.py`：SQLite 在线 Backup API + `integrity_check` + 原子替换。
- `deploy/backup-db.sh`：包装脚本 + 保留最近 `KEEP_BACKUPS`（默认 10）份。

#### 4.2.1 功能

| 操作 | 实现 |
|---|---|
| 立即备份 | server action `backupAction` 用 `child_process.spawn` 执行 `bash deploy/backup-db.sh`，返回备份文件名 |
| 备份列表 | 扫描 `backups/dev-*.db`，按时间倒序展示（文件名、大小、时间） |
| 下载备份 | Route Handler `GET /settings/backup/[name]` 校验文件名后流式返回 `.db`（防路径穿越，复用 media route 的 `normalize + startsWith` 手法） |
| 删除备份 | 列表每项提供「删除」按钮，点击后行内二次确认（确认删除 / 取消），确认后 server action 校验文件名并删除 `backups/` 下对应 `.db`，删除后刷新列表 |

#### 4.2.2 边界

- 备份文件在 `backups/`（已 gitignore），与 deploy 的定时备份、发布前备份共用同一目录，不冲突。
- 下载接口仅维护者入口可达；一期单用户，仍按 `userId` 校验留好二期扩展位。
- `.uploads/` 存档与 DB 一一对应，文档强调：恢复时需成对恢复 DB 与 `.uploads` 备份（与 deploy/README 一致）。

### 4.3 题目纠错审核与重新入库（方案 B，PC only）

#### 4.3.1 目标

维护者在 PC 端浏览任意卷的题目，发现题干/选项/答案/解析/分值有误时，直接在页面上修正并**写回题库 JSON → 校验 → seed 入库**，全程不手改数据库。

#### 4.3.2 交互流程

```text
/settings/review              按 moduleCode / paperKind 列出卷（含 completeness 标记）
  → /settings/review/[slug]   该卷题目列表：题号、题型、题干摘要、答案/解析是否有异常标记
    → /settings/review/[slug]/[no]  单题编辑表单 + 实时预览 + 保存入库
```

单题编辑表单可改字段（仅 PC 端，`lg:` 以下显示「请在电脑上操作」提示页）：

- `type`（single / multiple / judge / coding）、`score`、`difficulty`、`kpCode`
- `stem` / `stemHtml`（文本 + HTML 源码 textarea，用现有 Blocks 渲染器做预览）
- `options[]`：label / content / image / isCorrect（结构化列表增删改，单选/多选按 type 约束 isCorrect 数量）
- `analysis` / `analysisHtml`、`images[]`（图片引用列表）
- **锁定项**：`no`（题号）、`paper.slug` 只读不可改（见决策 D3）；考级卷的 `type` / `score` 也被校验器约束为与小节一致，界面只读，避免改单题导致整卷小节校验失败；信息素养卷可改 `type` / `score`。
- **图片清单自动维护**：保存时按「题干 HTML → 选项图片 → 解析 HTML」顺序重新提取并去重 `images`；选项标号自动重排为 A–H，`answer` 由勾选的正确答案自动同步，保证与 `validate_exam.py` / `validate_contest.py` 一致。

保存入库分三步，任一步失败即回滚：

```text
1. 写回 JSON    原子写（临时文件 + rename），写前复制 .bak 备份
2. 校验         对应模块校验脚本：validate_exam.py / validate_contest.py（spawn）
3. 入库         npm run db:seed（seed 前自动跑 validate:data，全量幂等重导）
```

校验失败 → 恢复 `.bak`，向前端返回校验器错误信息（不落库）。入库成功 → 自动 `git add data/... && git commit` 到本地 main，提示维护者 push（见决策 D5）。

#### 4.3.3 学生纠错反馈整合（2026-12-31 增补）

结果页与答题页新增「纠错」入口，用户提交的反馈进入 `QuestionReport` 表；维护者在 `/settings/review` 汇总队列、试卷页与单题页查看并处理。处理方式复用本节既有编辑/写回/校验/seed 链路：保存成功同时将该题待处理反馈标为 `resolved`，或选择「标记无需修改」归档为 `dismissed` 并记录说明，可重新打开。详见 [question-correction-design.md](question-correction-design.md)。

#### 4.3.6 题库维护首页分区与分类入口（2027-01-01 增补）

`/settings/review` 首页不再平铺全部试卷，也不再混合反馈队列与题目维护：

- 顶部分区 tab：`试卷维护`（默认）与 `纠错反馈`（带待处理数量角标），通过 `?tab=papers|reports` 切换。
- `试卷维护` 默认展示分类入口卡（等级考试 · 真题 / 信息素养 · 真题 / 刷题集 / 模拟卷），每类显示套数、待处理反馈数、缺题套数；点击进入 `?category=<module>:<kind>` 后只列出该分类试卷（含分类切换 pills 与返回全部分类），再点击进入具体试卷工作台。
- `纠错反馈` 只展示待处理反馈，并按试卷归组（组头可跳到该卷工作台 `?tab=reports` 查看全部反馈）；已处理反馈仍在试卷工作台纠错反馈分区查看。

#### 4.3.4 与 `/admin/import` 的关系

- `/admin/import`（可视化导入新卷的校对页）仍暂不纳入一期。
- 本设计的纠错审核是「**修正已入库卷的已有题**」，与「导入新卷」是两条路径；二者后续可合并到同一「内容维护」板块，但本次只做纠错，不做导入。

#### 4.3.5 试卷工作台与基本信息编辑（2027-01-01 增补）

为区分简单元数据与复杂题目内容，`/settings/review/[slug]` 重构为三 tab 试卷工作台（详见 [paper-editor-design.md](paper-editor-design.md)）：

- `?tab=basic`（默认）**基本信息**：只读展示试卷状态（slug、模块/类型、题目/分值、完整性、路径）；结构化表单编辑白名单字段——标题、标签（考级与信息素养卷 chips 编辑器）、年份、月份、组别、赛程、套数、时长。标签下方按 `lib/view/paper-tags.ts` 与卡片共用的隐藏规则实时预览最终可见标签。保存走 `savePaperBasicAction`：备份 → `updatePaperBasic` 原子写 JSON → 校验 → seed → `commitPaperChange`，失败自动恢复；`slug`、`moduleCode`、`paperKind`、`completeness`、`status`、`totalScore` 等只读。
- `?tab=questions` **题目内容**：题目列表（全部 / 待处理反馈筛选），点击进入既有 `/settings/review/[slug]/[no]` 单题编辑器；题干/选项/答案/解析等复杂编辑仍只在单题页完成。
- `?tab=reports` **纠错反馈**：本卷全部反馈（待处理优先）与处理说明，点击进入对应题目编辑器。

---

## 5. 关键设计决策

| 编号 | 决策 | 结论 | 理由 |
|---|---|---|---|
| D1 | 入口结构 | 设置 icon 与家长入口并排，独立不合并 | 职责层次不同：家长=只读规划，设置=破坏性维护 |
| D2 | 清理粒度 | 只做全量，不做按卷/按模式；收藏默认保留 | 单用户自用，细粒度收益低；收藏非做题数据 |
| D3 | 题目变更适配 | 题目 ID 恒为 `<slug>-q<no>`；纠错**锁定 `no` 不可改**，只改内容字段；考级卷的题型/分值受原卷小节约束也设为只读 | 见 §5.1 与 §4.3.2 |
| D4 | 纠错入库形态 | 方案 B：在线编辑 JSON → 校验 → seed，不手改库 | 用户指定；符合硬约束 3「题库唯一事实来源是 JSON」 |
| D5 | 落盘与 git | 纠错入库后自动本地 commit，push 由维护者决定 | deploy `git reset --hard origin/main` 会丢弃未提交改动；自动 commit 保证不丢，push 需凭据留人工 |
| D6 | 维护者终端 | 仅 PC（≥1024px）展示设置入口与纠错编辑 | 用户指定；移动端从入口层隔离破坏性操作 |

### 5.1 「题目变了，客户端如何适配」的完整结论

客户端**无需为题目内容变化做适配**，前提是保证题目 ID 稳定。具体机制：

1. **ID 稳定**：seed.ts 已用 `<slug>-q<no>` 作题目主键并 `upsert`。纠错只改内容字段、不改 `no`，则题目 ID 不变，收藏、错题、Scratch/Python 草稿、提交快照的 `questionId` 引用全部继续有效。
2. **历史判分不变**：已交卷的 `AttemptAnswer.isCorrect` 是交卷时回写的**快照**（review D1），seed 不重算。改答案只影响之后的新作答，历史成绩不被追溯改写。
3. **进行中 attempt**：交卷时 `submit()` 按最新题库重算并回写逐题 `isCorrect`（review D1 已实现），所以中途题库变更会在交卷时统一收敛到新答案，无需额外处理。
4. **题型变更（单选↔多选）**：`AttemptAnswer.answer` 都是 JSON 字符串数组，结构兼容；判分在交卷时按新 `type` 走 `scoring.ts`，历史 answer 数组仍可读。
5. **编程题题干/分值变更**：草稿按 `questionId` 关联，题干变更后旧草稿仍保留（是用户自己的代码）；新提交按新题干/新标准人工评分。`PaperQuestion.score` 变更只影响之后的新 attempt，历史 attempt 总分不变。
6. **图片替换**：题图存 `data/media/<slug>/`，纠错替换 = 更新 `images` 字段 + 上传新文件；孤儿旧图清理列为低优先（后续脚本统一扫）。

> 结论：答题页每次服务端渲染都下发最新题目内容，天然拿到修正后的题；唯一要守住的硬约束是「纠错不得改题号 `no`」。这条写进纠错表单的校验与后端写回逻辑。

---

## 6. 数据模型与接口变更

### 6.1 Prisma schema

题库纠错本身仍直接写 `data/*.json`（唯一事实来源），审计靠 git 提交历史；2026-12-31 增补学生纠错反馈后新增 `QuestionReport` 表记录来源页面、类型、描述、状态（`pending` / `resolved` / `dismissed`）、处理说明与时间，并关联 `User` / `Paper` / `Question`（`attemptId` 仅作上下文字符串，不设外键）。详见 [question-correction-design.md](question-correction-design.md)。清理/备份逻辑不删除反馈。

### 6.2 仓储接口扩展

```ts
// AttemptRepository（repository.ts + prisma-repository.ts）
userDataStats(userId: string): Promise<{ attempts: number; drafts: number; submissions: number }>;
clearUserData(userId: string): Promise<{ attempts: number; drafts: number; submissions: number }>;
```

- 清理范围：`Attempt`（级联 `AttemptAnswer` / `ScratchSubmission` / `PythonSubmission`）、`ScratchDraft`、`PythonDraft`，以及 `.uploads/{scratch,scratch-submissions,python,python-submissions}/<userId>/` 磁盘目录；`Favorite` 保留。
- 磁盘清理方法：`scratchFileStore` / `scratchSubmissionStore` / `pythonDraftFileStore` / `pythonSubmissionFileStore` 各自新增 `removeAllForUser(userId)`，带路径前缀校验。

### 6.3 新增数据层模块

```ts
// lib/data/question-bank.ts（题库 JSON 读写，不碰 Prisma）
listPapers(filter): Promise<PaperJsonMeta[]>          // 扫描 data/papers + data/contest/{papers,drill,mock}
getPaper(slug): Promise<PaperJson>                    // 读单卷 JSON
updateQuestion(slug, no, patch): Promise<void>        // 原子写回单题字段（校验 no 未变）
validatePaper(slug, moduleCode): Promise<Report>      // spawn 对应 validate 脚本
reseed(): Promise<void>                               // spawn npm run db:seed
```

### 6.4 server actions

```ts
// app/settings/actions.ts
clearUserDataAction(): Promise<{ ok: boolean; deleted: {...} }>
backupAction(): Promise<{ ok: boolean; file: string }>
listBackupsAction(): Promise<BackupMeta[]>
saveQuestionAction(slug, no, patch): Promise<{ ok: boolean; report?: string }>
```

全部带 `CURRENT_USER.id`（二期预留归属校验位，见 review S1）。

---

## 7. 风险与缓解

| 风险 | 等级 | 缓解 |
|---|---|---|
| 纠错写回 JSON 覆盖错误/半写 | 高 | 原子写（临时文件 + rename）+ 写前 `.bak` 备份 + 校验失败恢复 |
| seed 全量重导影响在线答题 | 中 | 题量小、seed 幂等、upsert；deploy 已在线跑 seed，风险已被接受 |
| 纠错改动未 push，下次 deploy 被 `reset --hard` 丢弃 | 高 | 入库后自动本地 commit；文档与 UI 明确提示「需 push」；后续可评估自动 push |
| server action 无归属校验 | 中 | 单用户可接受；接口按 `userId` 传参，二期补 S1 校验 |
| 清理误删 | 高 | 二次确认（输入「清空」）+ 展示删除数量 + 事务回滚 |
| 备份下载路径穿越 | 中 | 复用 media route 的 `normalize + startsWith` 文件名校验 |
| 编程题/HTML 题编辑复杂 | 中 | v1 用文本 + HTML 源码 textarea + Blocks 预览；不做富文本所见即所得 |

---

## 8. 验收标准

### 8.1 清理做题记录

- [x] `/settings` 数据板块可统计并展示当前用户的 Attempt / 草稿 / 提交数量。
- [x] 点击清理需二次确认（输入「清空」），破坏性按钮样式。
- [x] 确认后 Attempt、AttemptAnswer、Scratch/Python 草稿与提交、对应 `.uploads` 文件全部清除；`/me`、`/wrong`、`/papers` 进度、`/lab` 草稿回到空态。
- [x] 收藏保留；清空后可正常开始新作答。

### 8.2 数据备份

- [x] 「立即备份」产出 `backups/dev-<时间>.db`，列表显示最近 N 份。
- [x] 备份文件可下载，且 `integrity_check` 通过（备份脚本已保证）。
- [x] 非法文件名请求返回 404/400，无路径穿越。
- [x] 备份列表支持逐项删除，删除前需二次确认，确认后文件从 `backups/` 移除并刷新列表。

### 8.3 题目纠错审核与入库

- [x] `/settings/review` 按模块/类型列出卷；`/settings/review/[slug]` 列出题目。
- [x] 单题编辑可改题干/选项/答案/解析/分值/类型，`no` 只读锁定。
- [x] 保存后写回 `data/*.json`，跑对应校验；校验失败回滚并显示错误，不落库。
- [x] 校验通过后 seed 入库，页面与答题页读到修正后的题，旧答案引用不破。
- [x] 入库后产生本地 git commit；移动端（<1024px）显示「请在电脑上操作」，编辑与危险操作区块在 PC 断点以下隐藏。
- [x] `npm run build` 通过；`validate:data` 通过；现有 9 套考级卷、9 套信息素养真题、9 套刷题集不受影响。
- [x] 结果页/答题页可提交纠错反馈，后台汇总队列可查看，保存修正后自动标记反馈已修正，也可归档为无需修改并重新打开（详见 [question-correction-design.md](question-correction-design.md)）。

---

## 9. 分期实施

| 阶段 | 内容 | 状态 |
|---|---|---|
| 一期 | 设置入口 icon + `/settings` 骨架 + 清理做题记录 + 数据备份 | 已完成 |
| 二期 | 题目纠错审核与在线入库（方案 B，PC only） | 已完成（与一期同批上线） |

### 实现记录（2026-12-31）

- 入口：`app/page.tsx` 右上角新增齿轮 icon（`lg:` 起显示，`aria-label="设置"`），与「家长入口」并排。
- 页面：`app/settings/page.tsx`（数据维护 + 内容维护）、`app/settings/review/page.tsx`、`app/settings/review/[slug]/page.tsx`、`app/settings/review/[slug]/[no]/page.tsx`；小屏统一由 `components/DesktopOnlyGate` 显示「请在电脑上操作」。
- 数据层：`lib/data/maintenance.ts`（备份列表/执行/下载路径校验）、`lib/data/question-bank.ts`（题库 JSON 扫描、原子写回、校验/seed/git commit 编排）、`lib/data/run-command.ts`（子进程封装与超时）。
- 组件：`ClearDataCard`（统计 + 输入「清空」二次确认）、`BackupCard`（立即备份 + 列表下载）、`QuestionEditor`（字段编辑 + 选项增删改 + 自动题号/答案同步）。
- 路由：`app/settings/backup/[name]/route.ts` 仅允许 `dev-YYYYMMDD-HHMMSS.db` 下载。
- 验证：`npx tsc --noEmit`、`npm run build` 通过；设置入口、三个设置页与备份下载 200；清理记录在临时数据库上验证会清空 Attempt 与草稿文件且保留收藏；题库同内容保存校验通过且不产生空提交，故意破坏校验失败会自动恢复原 JSON。
