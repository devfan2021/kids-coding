# Scratch 编程题关联与可恢复草稿 · 实施方案

> 状态：已实施
> 日期：2026-12-28
> 关联文档：[plan.md](plan.md)、[review.md](review.md)、[exam-import-spec.md](exam-import-spec.md)
> 范围：`/lab` 编程题参考面板 + 按「用户 + 题目」保存可恢复 `.sb3` 草稿

---

## 1. 背景与已确认决策

当前 `/lab` 是独立 Scratch 编辑器 POC：

- 已支持 `/lab?paper=<slug>&no=<no>`，服务端能定位到题目，但题目只用于顶部标题，编辑器内看不到题干与配图。
- `public/scratch-host.html` 以 `canSave: false` 渲染 scratch-gui，没有保存与恢复能力，页面明确写着「作品不会保存」。
- 结果页已提供编程题「在 Scratch 编辑器里试做」链接；答题页编程题只有静态提示，没有入口。

已确认的产品边界：

| 决策项 | 本期结论 |
|---|---|
| 草稿粒度 | **每个用户 + 每道题一份最新草稿**；不关联 attempt，不做提交快照/版本历史 |
| 登录态 | 暂无登录；使用现有默认用户 `CURRENT_USER.id = "local"`（`lib/auth.ts`） |
| 用户扩展 | 数据表、仓储接口、HTTP 接口全部显式带 `userId`，从服务端当前用户取，不接受客户端传入；二期接 Auth.js 只替换 `lib/auth.ts` 的取用户实现 |
| 保存目标 | **只做可恢复草稿**：自动保存 + 手动保存，刷新/重新进入可恢复；不做交卷、人工评分绑定、自动判分 |
| 编辑产物 | 标准 `.sb3`（zip：`project.json` + 全部造型/声音/角色资源），不能只存 JSON |

非目标（本期不做）：

- 历史版本列表、回滚、提交冻结、教师查看、作品广场。
- 自动判分、代码文本解析。
- 离线 IndexedDB 备份、多端冲突合并（二期再评估）。
- 修改 `scratch-gui` 预构建包或往其 DOM 内注入内容。

---

## 2. 总体架构

```text
答题页 / 结果页 编程题
        │  "在 Scratch 编辑器里试做"
        ▼
/lab?paper=<slug>&no=<no>[&attempt=<id>]
        │ 服务端：校验题目为 coding + 读取草稿元数据
        ▼
LabWorkbench（app/lab 外壳，Next 页面）
  ├─ 顶栏：关闭并返回题目 / 标题 / 「看题目」/ 保存状态与手动保存
  ├─ 题目抽屉：复用 Blocks 渲染题干、配图、分值（不含答案/解析）
  └─ ScratchFrame iframe（public/scratch-host.html）
          │ postMessage 桥接：load / export / changed
          ▼
      PUT /api/scratch/drafts/[questionId]  →  ScratchDraftRepository
                                                   ├─ Prisma：ScratchDraft 元数据
                                                   └─ .uploads/scratch/<userId>/<questionId>.sb3
```

关键约束：

1. 页面（`app/`）不直接访问 Prisma、不直接读写上传文件；只通过 `lib/data` 暴露的仓储接口取数/存草稿。
2. 题目视图模型在 `lib/view/adapters.ts` 组装，`exam` 模式下只包含题干、配图、分值、题型，**禁止下发答案、解析、参考程序**。
3. Scratch 编辑器仍通过 iframe 隔离，题目抽屉与保存状态条属于 Next 外壳，不改 18MB 的 `scratch-gui.js`。
4. `.uploads/` 已在 `.gitignore` 中，草稿文件不入库、不放 `public/`，只能经带归属校验的路由读取。

---

## 3. 题目关联设计

### 3.1 路由、进入与返回

**主流程固定为「题目界面 → 编辑器 → 关闭回到原题目」：**

```text
答题页 / 结果页（某道编程题）
   │ 点击「在 Scratch 编辑器中完成 / 试做」
   ▼
/lab?paper=<paperId>&no=<questionNo>[&attempt=<attemptId>][&from=practice|result]
   │ 编辑、看题、草稿自动保存
   │ 点击左上角「关闭 / 返回题目」
   ▼
回到进入前的那道题（答题页定位到该题 / 结果页定位到该题）
```

- 题目界面是正常入口；编辑器顶栏的返回按钮语义是「关闭编辑器并回到题目」，不能笼统跳回试卷第一题或列表。
- 浏览器后退也应回到进入前的题目页（用 `router.push` / `Link` 进入，保留历史记录）。

参数沿用现有入口形态：

```text
/lab?paper=<paperId>&no=<questionNo>[&attempt=<attemptId>][&from=practice|result]
```

服务端处理（`app/lab/page.tsx`）：

1. 读取 `paper`、`no`、`attempt`、`from`。
2. `paperRepository.get(paper)` 取试卷（现有逻辑）；按题号找题，并校验 `question.type === "coding"`。
3. 生成 `LabQuestionView`（无选项、无答案、无解析）。
4. 有合法题目时，用 `CURRENT_USER.id` + `question.id` 查草稿元数据 `getMeta()`。
5. 由服务端计算关闭返回地址 `closeHref`（**不接受客户端传入任意 URL，避免开放重定向**）：
   - `from=result` 或带 `attempt`，且 `attemptRepository.get(attempt)` 存在、`attempt.paperId === paper.id`：回 `/result/<attemptId>?q=<questionNo>#q-<questionNo>`；
   - 否则有合法 `paper` 与题目：回 `/practice/<paperId>?q=<questionNo>`；
   - 否则回 `/papers`。
6. 为了让「回到原题目」真正定位到该题：
   - **答题页**：`app/practice/[slug]/page.tsx` 读取 `searchParams.q` 并传给 `PracticeShell`，作为初始题号 `initialIndex`（按题号 `no` 匹配，越界时回退 0）；`PracticeShell` 的 `index` 初始值使用它。
   - **结果页**：每道题 `<article id={`q-${q.no}`}>`；带 `?q=<no>#q-<no>` 进入时浏览器滚动到该题，可加短暂高亮（可选）。
7. 没有 `paper`，或题号不存在，或题目不是 `coding`：编辑器仍可打开，但显示提示「未找到对应编程题，当前不会保存草稿」，不提供看题/保存，关闭返回 `/papers`。

### 3.2 新视图模型

在 `lib/view/adapters.ts` 新增并导出：

```ts
export interface LabQuestionView {
  id: string;
  no: number;
  typeLabel: string;
  score: number;
  blocks: Block[];
}

export function toLabQuestion(paper: Paper, question: Question): LabQuestionView
```

- 复用现有 `htmlToBlocks` 与 `TYPE_LABEL`，`mediaBase = ${BASE_PATH}/media/${paper.id}`。
- 只映射 `stemHtml || stem` 的 blocks、题号、题型、分值；**不映射 options、analysis、isCorrect**。

### 3.3 页面外壳与题目抽屉

把现有 `app/lab/page.tsx` + `ScratchFrame.tsx` 升级为：

- `app/lab/page.tsx`（服务端）：取题、取草稿元数据、渲染 `LabWorkbench`。
- `app/lab/LabWorkbench.tsx`（客户端）：管理 iframe 桥接、保存状态、题目抽屉开关。
- `app/lab/QuestionDrawer.tsx`（客户端）：只负责展示 `LabQuestionView`。

顶栏布局（从左到右）：

1. 「关闭」按钮（沿用现有 ← 样式，`aria-label="关闭并返回题目"`，`title` 同义）：点击后回到服务端计算的 `closeHref`（进入前的那道题）；若当前 `dirty`，先触发一次保存再返回，保存失败时提示「草稿尚未保存，仍要返回吗？」由用户确认。
2. 标题区：`在线编程` / 副标题 `试卷标题 · 第 N 题（编程题 · X 分）`。
3. 有合法题目时显示「看题目」按钮（带当前开关状态）。
4. 保存区：状态文本（`未保存` / `保存中…` / `已保存 HH:mm` / `保存失败`）+「保存」按钮。
5. 移除 POC 文案与「作品不会保存」提示；替换为「草稿自动保存到本机；每题保留一份最新草稿」。
6. 编辑器不是独立主入口：页面不提供「另开编辑器」或跳回列表的主按钮，退出统一走「关闭」回到原题目；直接访问 `/lab` 时关闭才回 `/papers`。

题目抽屉行为：

- 桌面/Pad 横屏：右侧滑出覆盖层，宽度 `min(420px, 92vw)`，不挤压/重排 iframe（避免 scratch-gui 布局重算），含关闭按钮与半透明遮罩；抽屉打开不销毁 iframe。
- 手机竖屏：全屏弹层，内容可滚动。
- 内容：`第 N 题 · 编程题 · X 分` + `<Blocks blocks={question.blocks} />`（复用现有题图点击放大与图集左右切换）。
- 支持 `Esc` 关闭；打开时锁 body 滚动，关闭后恢复。
- 绘图层级：iframe 正常层 < 抽屉/遮罩（z-30/40）< `Blocks` 图片全屏层（现有 z-50，确认盖住抽屉即可）。
- 本卷其他编程题的切换已移入 [优化清单](optimization-backlog.md)（OPT-001），本期只展示当前题。

### 3.4 题目入口

1. **结果页**（`app/result/[id]/page.tsx`）：
   - 每道题 `<article id={`q-${q.no}`}>`。
   - 编程题链接改为 `/lab?paper=${paper.id}&no=${q.no}&attempt=${attempt.id}&from=result`；从编辑器点「关闭」回到 `/result/${attempt.id}?q=${q.no}#q-${q.no}`，定位到该题而不是回到页首。
2. **答题页**（`app/practice/[slug]/PracticeShell.tsx`）：把编程题的静态提示段替换为：
   - 提示文案「本题为编程创作题，可在 Scratch 编辑器中完成并保存草稿；交卷后按评分标准自评。」
   - 主按钮「在 Scratch 编辑器中完成」，链接 `/lab?paper=${paper.id}&no=${question.no}&from=practice`。
   - 页面支持 `?q=<no>` 指定初始题号；关闭编辑器后回到 `/practice/${paper.id}?q=${question.no}`，直接停在该编程题上。
3. 直接访问 `/lab` 仍可打开空白编辑器，但不显示看题与保存（没有题目上下文），关闭回 `/papers`。
4. 其他入口（如 `/papers` 列表）本期不加；不提供脱离题目的独立编辑器入口。

---

## 4. 草稿保存设计

### 4.1 保存格式与文件位置

- 产物：标准 `.sb3` 二进制（zip）。
- 位置：`<项目根>/.uploads/scratch/<userId>/<questionId>.sb3`。
- 写入方式：先写同目录临时文件 `.tmp-<pid>-<rand>`，`fs.rename` 原子替换；避免半写文件。
- 安全与校验：
  - 服务端校验 `userId`、`questionId` 符合 `^[a-z0-9-]+$`，且目标路径必须在 `.uploads/scratch/` 根目录下（参照 `app/media/[...path]/route.ts` 的 `normalize + startsWith` 防护）。
  - 单文件上限 `20 MB`（常量放在 `lib/domain/scratch.ts`，客户端导出前提示、服务端强校验），超限返回 413。
  - 校验 zip 魔数 `PK`（前两字节 `0x50 0x4b`），不是则 400；保存时计算 sha256 存入元数据。
  - 只允许 `type === "coding"` 的题目保存草稿；题目不存在/非编程题返回 400/404。
  - 文件名不做用户输入拼接，统一用 `questionId`；userId 来自服务端当前用户。
- 草稿文件不提供公开静态访问；只通过 `GET /api/scratch/drafts/[questionId]/file` 读取。

### 4.2 数据模型

在 `prisma/schema.prisma` 增加：

```prisma
model ScratchDraft {
  id         String   @id @default(cuid())
  userId     String
  questionId String
  storageKey String
  sizeBytes  Int
  sha256     String
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  question   Question @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@unique([userId, questionId])
  @@index([userId, updatedAt])
}
```

同时给 `User` 加 `scratchDrafts ScratchDraft[]`，给 `Question` 加 `scratchDrafts ScratchDraft[]`。

要点：

- `@@unique([userId, questionId])` 保证「每个用户 + 每道题一份」；重复保存走 upsert 覆盖同一行与同一文件。
- 不建版本表；后续若加提交快照，新增 `ScratchDraftVersion` 即可，不影响本期唯一键。
- 表结构由 `npx prisma db push` 同步；部署脚本已有该步骤（`deploy/deploy.sh` §4），无需 seed 数据。

### 4.3 仓储与文件存储

新增 `lib/data/scratch-file-store.ts`（纯文件读写辅助，不访问 DB）：

- `write(userId, questionId, data)`：校验 ID、创建目录、临时文件 + rename。
- `read(userId, questionId)`：读二进制，不存在返回 null。
- `remove(userId, questionId)`（预留清理用）。
- 根目录：`join(process.cwd(), ".uploads", "scratch")`。

在 `lib/data/repository.ts` 增加接口：

```ts
export interface ScratchDraftMeta {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}

export interface ScratchDraftRepository {
  getMeta(userId: string, questionId: string): Promise<ScratchDraftMeta | null>;
  read(
    userId: string,
    questionId: string,
  ): Promise<{ meta: ScratchDraftMeta; data: Uint8Array } | null>;
  save(userId: string, questionId: string, data: Uint8Array): Promise<ScratchDraftMeta>;
}
```

在 `lib/data/prisma-repository.ts` 实现 `scratchDraftRepository`：

- 所有查询都带 `where: { userId, questionId }`；`read` 按 `userId` 隔离。
- `save`：
  1. 查 `prisma.question.findUnique({ where: { id: questionId }, select: { type: true } })`，不存在或 `type !== "coding"` 抛业务错误（由路由映射为 400/404）。
  2. 校验大小与 zip 魔数。
  3. 计算 sha256（`node:crypto`）。
  4. 调用 `scratchFileStore.write` 写文件。
  5. `prisma.scratchDraft.upsert` 写元数据，`storageKey = `${userId}/${questionId}.sb3``。
- `read`：先查元数据，再读文件；任一缺失返回 null。
- `lib/data/index.ts` 导出 `scratchDraftRepository` 与类型。

`lib/auth.ts` 增加唯一取用户入口：

```ts
export function getCurrentUserId(): string {
  return CURRENT_USER.id;
}
```

页面与路由统一调用 `getCurrentUserId()`，二期替换登录态时只改这一处。

### 4.4 HTTP 接口

均放在 `app/api/scratch/drafts/` 下，声明 `export const runtime = "nodejs"`、`export const dynamic = "force-dynamic"`。

#### `PUT /api/scratch/drafts/[questionId]`

- 请求体：原始 `.sb3` 二进制，`Content-Type: application/octet-stream`。
- 处理：
  1. 从 `params` 取 `questionId`；`userId = getCurrentUserId()`。
  2. 先看 `Content-Length`，超过 `MAX_SB3_BYTES` 直接 413；读 `await request.arrayBuffer()` 后再校验实际长度。
  3. 校验非空、大小上限、zip 魔数。
  4. `scratchDraftRepository.save(userId, questionId, new Uint8Array(buf))`。
  5. 返回 JSON：`{ questionId, sizeBytes, sha256, updatedAt: meta.updatedAt.toISOString() }`。
- 错误：400（非法题目/格式）、404（题目不存在）、413（过大）、500（IO）；统一 `{ error: string }`。
- 响应头 `Cache-Control: no-store`。

#### `GET /api/scratch/drafts/[questionId]/file`

- `userId = getCurrentUserId()`，`scratchDraftRepository.read(userId, questionId)`。
- 不存在返回 404 `{ error: "no draft" }`。
- 存在返回二进制：`Content-Type: application/octet-stream`、`Cache-Control: no-store`、`Content-Length`、`Content-Disposition: attachment; filename="<questionId>.sb3"`。

> Next 的 `basePath` 已配置，客户端请求地址必须带 `${BASE_PATH}/api/scratch/drafts/...`（`BASE_PATH` 从 `lib/base-path.ts` 读取），不要写死根路径。

### 4.5 iframe 桥接协议

`public/scratch-host.html` 在现有 `scratch-ready` 基础上增加桥接能力。

**获取 VM 实例**

- scratch-gui 的 `AppStateHOC` 渲染后，`vm` 实例位于 React fiber 节点的 `memoizedProps.vm`（当前 5.2.16 已验证）。
- 宿主页在 `ReactDOM.render` 后轮询查找 `vm`（最长 5s，找到且 `vm.runtime` 存在即继续）；找不到则 `scratch-error`。
- 保存到宿主闭包变量，**在桥接初始化完成后再发送 `scratch-ready`**，消息中带 `bridgeVersion: 1`。
- scratch-gui 版本由 `scripts/install-scratch.mjs` 锁定为 `5.2.16`；升级版本时必须回归验证该查找逻辑（见 §7 风险）。

**消息方向与格式**

父页面 → iframe：

| type | 字段 | 说明 |
|---|---|---|
| `scratch-load` | `requestId`, `url` | iframe 内 `fetch(url, { credentials: "same-origin", cache: "no-store" })` → `arrayBuffer` → `await vm.loadProject(buf)`；期间抑制 dirty 事件 |
| `scratch-export` | `requestId` | `await vm.saveProjectSb3()` 得到 Blob/ArrayBuffer，转为 `ArrayBuffer` 后以 transferable 回传 |

iframe → 父页面：

| type | 字段 | 说明 |
|---|---|---|
| `scratch-ready` | `bridgeVersion: 1` | 编辑器与 bridge 均就绪 |
| `scratch-error` | `message` | 初始化/加载失败 |
| `scratch-changed` | 无 | 监听 `vm.on("PROJECT_CHANGED")`，排除加载草稿期间，通知父页面标脏 |
| `scratch-load-result` | `requestId`, `ok`, `error?` | 草稿加载结果 |
| `scratch-export-result` | `requestId`, `ok`, `buffer?`, `error?` | 导出结果；成功时 buffer 作为 transferable 传递 |

约束：

- 宿主页只接受 `e.origin === window.location.origin && e.source === window.parent` 的消息；父页面只接受 `e.origin === window.location.origin && e.source === iframeRef.current.contentWindow` 的消息。
- 宿主页对 `vm.loadProject` / `vm.saveProjectSb3` 包 try/catch，失败回传 `error`，不抛未捕获异常。
- 父页面为每个请求生成递增 `requestId`；导出请求设置超时（如 20s），超时按失败处理并允许重试。
- 加载草稿成功后父页面把状态置为「已恢复 HH:mm」，不触发自动保存；直到用户产生新改动才标脏。

### 4.6 自动保存与状态机

父页面（`LabWorkbench`）维护：

- `dirty`：上次保存后是否有改动（配合 `changeSeq` 计数，避免保存过程中新改动被误清）。
- `saving`：是否正在导出+上传（同一时间只允许一个保存请求）。
- `status`：`idle` / `saving` / `saved` / `error`。
- `lastSavedAt`：最近一次保存成功时间。

自动保存参数：

- `AUTOSAVE_DEBOUNCE_MS = 3000`：第一次 `scratch-changed` 后 3s 无新改动则保存。
- `AUTOSAVE_MAX_INTERVAL_MS = 20000`：持续编辑时，距上次保存超过 20s 且仍 dirty，立即保存，避免长时间不落盘。
- 手动点击「保存」：立即触发保存（不受 debounce 限制）。
- 保存流程：
  1. 若 `!questionId`、`!ready` 或正在保存，直接返回/排队。
  2. 记录当前 `changeSeq`；请求 `scratch-export`。
  3. 拿到 buffer，校验不超过上限；`PUT` 到草稿接口。
  4. 成功：`lastSavedAt = now`；仅当当前 `changeSeq` 仍等于导出前记录值时清 dirty；否则保持 dirty 并按 3s 重新调度。状态更新为已保存。
  5. 失败：状态变为 `保存失败`，保留 dirty；显示「重试」按钮，下一次改动或手动点击继续尝试。
- 初次进入：
  - 有草稿元数据：ready 后发送 `scratch-load`（URL = `${BASE_PATH}/api/scratch/drafts/${questionId}/file`），成功显示「已恢复 HH:mm」；失败显示加载失败提示但保留默认项目可继续编辑。
  - 无草稿：保持默认项目，**不自动创建草稿**，直到第一次改动或手动保存。
- 离开保护：`dirty || saving` 时挂 `beforeunload`，提示「草稿尚未保存」。
- 组件卸载清理定时器与事件监听。
- 直接访问 `/lab` 无合法题目时：不显示保存/看题；不发起草稿接口。

状态文案：

| 状态 | 顶栏显示 |
|---|---|
| 无改动、无草稿 | `未保存`（保存按钮可用） |
| 有改动未落盘 | `未保存`，保存按钮高亮 |
| 导出/上传中 | `保存中…` |
| 成功 | `已保存 HH:mm` |
| 失败 | `保存失败` + `重试` 按钮 |

---

## 5. 文件改动清单与实施顺序

按以下顺序实施，每步可独立自测：

| 步骤 | 文件 | 改动 |
|---|---|---|
| 1 | `prisma/schema.prisma` | 新增 `ScratchDraft` 模型；`User`、`Question` 增加反向关系；执行 `npx prisma db push` 生成客户端并建表 |
| 2 | `lib/auth.ts` | 新增 `getCurrentUserId()`（返回 `CURRENT_USER.id`） |
| 3 | `lib/domain/scratch.ts`（新建） | 导出 `MAX_SB3_BYTES = 20 * 1024 * 1024`、`isSb3Buffer(bytes)`（校验 zip 魔数 PK） |
| 4 | `lib/data/scratch-file-store.ts`（新建） | `.uploads/scratch` 文件读写：路径校验、创建目录、原子写、读、删除 |
| 5 | `lib/data/repository.ts` | 新增 `ScratchDraftMeta` 类型与 `ScratchDraftRepository` 接口 |
| 6 | `lib/data/prisma-repository.ts` | 实现 `scratchDraftRepository`：校验题目为 coding、计算 sha256、调用文件存储、upsert/查询元数据 |
| 7 | `lib/data/index.ts` | 导出 `scratchDraftRepository` 与相关类型 |
| 8 | `app/api/scratch/drafts/[questionId]/route.ts`（新建） | `PUT` 保存草稿：大小/格式校验、调用仓储、错误映射、no-store |
| 9 | `app/api/scratch/drafts/[questionId]/file/route.ts`（新建） | `GET` 读取草稿：归属校验、404/二进制响应、no-store |
| 10 | `lib/view/adapters.ts` | 导出 `LabQuestionView` 与 `toLabQuestion(paper, question)`（只包含题干 blocks/分值等） |
| 11 | `public/scratch-host.html` | 初始化 VM 桥接、`scratch-ready` 带 `bridgeVersion`、实现 load/export/changed 消息与 origin/source 校验 |
| 12 | `app/lab/page.tsx` | 读取 `paper/no/attempt/from`、校验编程题、查草稿元数据、组装 `LabQuestionView`、按 §3.1 计算服务端 `closeHref`、传 props 给 `LabWorkbench` |
| 13 | `app/lab/LabWorkbench.tsx`（新建） | 顶栏含「关闭并返回题目」、抽屉开关、iframe postMessage 请求/响应、自动保存与状态机、关闭前补存、beforeunload |
| 14 | `app/lab/QuestionDrawer.tsx`（新建） | 题目抽屉/移动弹层，复用 `Blocks` |
| 15 | `app/lab/ScratchFrame.tsx` | 改为受控组件（接收 ref/ready/消息回调，或合并进 `LabWorkbench` 内部 iframe）；保留加载/错误遮罩与基础样式 |
| 16 | `app/result/[id]/page.tsx` | 题目 `<article>` 补 `id="q-<no>"`；编程题链接补 `attempt=${attempt.id}&from=result` |
| 17 | `app/practice/[slug]/page.tsx` | 读取 `searchParams.q`，计算初始题号并传给 `PracticeShell` |
| 18 | `app/practice/[slug]/PracticeShell.tsx` | 支持按初始题号定位题目；编程题卡片加「在 Scratch 编辑器中完成」链接（`from=practice`）；更新提示文案 |
| 19 | `deploy/deploy.sh`（可选增强） | 在备份数据库处增加 `.uploads/scratch` 的 tar 备份（目录存在时），保留最近 N 份；不影响已有部署流程 |

说明：

- 不修改 `scripts/install-scratch.mjs`（除非后续升级 scratch-gui 需要重新适配 VM 获取方式）。
- 不修改 `scratch-gui.js` 产物；`public/scratch-host.html` 在 `public/scratch/` 之外，重装产物不会覆盖。
- 题目抽屉复用 `components/Blocks.tsx`，不新建第二套题干渲染器。

---

## 6. 验收清单

### 6.1 功能验收（浏览器手动走查）

1. **入口与关闭返回**：结果页编程题点击链接进入 `/lab?paper=...&no=...&attempt=...&from=result`；答题页编程题点击按钮进入 `/lab?paper=...&no=...&from=practice`；页头标题显示试卷与题号。点击编辑器左上角「关闭」返回进入前的题目界面并定位到该编程题：结果页停在对应题目（`#q-<no>`），答题页直接停在对应题号（`?q=<no>`），而不是回到页首或列表。
2. **关闭前保存**：编辑后直接点「关闭」，有未保存改动时先触发保存再返回；若保存失败，出现确认提示且内容不丢。
3. **看题**：点击「看题目」打开抽屉，显示题干、配图、题号、题型、分值；配图点击可放大/左右切换；`Esc` 或遮罩可关闭；打开/关闭过程中 iframe 不重新加载、已编辑内容不丢。
4. **不含答案**：抽屉与页面 HTML/接口响应中不出现该题 `analysis`、`answer`、参考程序。
5. **保存**：在编辑器里新增角色或修改积木，状态变「未保存」；点击「保存」后变「已保存 HH:mm」；`.uploads/scratch/local/<questionId>.sb3` 生成且可被 `unzip -l` 识别。
6. **自动保存**：不点保存，等待约 3s（或持续编辑 20s）后自动保存成功，状态更新。
7. **恢复**：刷新页面或重新从入口进入，编辑器自动加载上次草稿，角色/积木/造型与保存前一致，状态显示「已恢复 HH:mm」。
8. **题目隔离**：同一用户切换另一道编程题，看到空白默认项目/该题独立草稿；切回原题恢复原草稿。
9. **无草稿**：首次进入某题时不产生草稿文件；首次编辑或手动保存后才创建。
10. **无题目上下文**：直接打开 `/lab`（不带参数）或题号非法/非编程题：编辑器可打开，但无「看题目」、无保存入口，并给出提示，关闭回 `/papers`。
11. **失败处理**：模拟接口失败（断网/停服务后点保存）：显示「保存失败」+ 重试；恢复后点重试保存成功；编辑器内容不丢。
12. **离开提示**：有未保存改动时刷新/关闭页面出现浏览器离开确认。

### 6.2 数据与接口验收

1. `PUT /api/scratch/drafts/<questionId>` 返回 200 与 `sizeBytes/sha256/updatedAt`；数据库 `ScratchDraft` 有且仅有一行 `(userId="local", questionId)`，重复保存更新同一行。
2. `GET /api/scratch/drafts/<questionId>/file` 返回二进制，内容与上传的 `.sb3` sha256 一致；无草稿返回 404。
3. 超过 20MB 的请求返回 413；非 zip 内容返回 400；不存在的 questionId 返回 404；非 coding 题返回 400。
4. 伪造 `questionId` 含 `..`/`/` 或越界路径被拒绝；`.uploads/` 不在 `public/`，直接访问 `/uploads/...` 不可达。
5. 文件路由与仓储的查询始终带服务端 `getCurrentUserId()`；客户端无法通过参数指定其他 userId。
6. 现有题库校验与 seed 不受影响：`npm run validate:data` 通过，`npm run db:seed` 正常；`npx prisma db push` 无破坏性变更提示。

### 6.3 回归与构建

1. `npm run build` 通过。
2. `/lab` 既有 Scratch 能力回归：默认角色「角色1」、角色库 339/339、背景库 85/85、声音库可选；无外网请求、无 404。
3. 结果页与答题页原有流程不受影响（客观题判分、编程题自评、收藏、错题）。
4. 部署到 `/var/www/kids-coding-exam` 后，`.uploads/scratch` 目录保留且可写；重启前后草稿可恢复。
5. 手机竖屏与 Pad 横屏各走一遍：看题抽屉打开/关闭、编辑、保存、刷新恢复。

---

## 7. 风险与后续扩展

| 风险/事项 | 应对 |
|---|---|
| 通过 React fiber 获取 VM 依赖 scratch-gui 内部结构 | 版本锁定 5.2.16；桥接未就绪时不发 `scratch-ready`；升级 scratch-gui 时把「ready 且 bridgeVersion=1、能导出 sb3」列入回归项 |
| 大项目导出耗时/卡顿 | 上限 20MB；自动保存节流（3s debounce + 20s 最长间隔）；导出期间显示「保存中…」；后续可移到 Web Worker |
| 后台标签页定时器被节流 | 保存由改动事件触发而非纯轮询；配合 `beforeunload` 提示；后续加 IndexedDB 兜底 |
| 文件与 DB 元数据不一致 | 先写临时文件再 rename，成功后再 upsert DB；失败保留旧草稿并提示重试；后续加孤儿文件清理脚本 |
| 多标签页同时编辑同一题 | 本期最后写入覆盖（可接受）；二期可加 `updatedAt` 版本校验与冲突提示 |
| 服务器磁盘/备份 | `.uploads/` 已 gitignore；部署脚本不删除该目录；建议按 §5 第 18 步把 `.uploads/scratch` 纳入 tar 备份 |
| 二期多用户 | 只需替换 `getCurrentUserId()` 为 Auth.js session 实现，并为题目/接口补充当前用户归属断言；表结构已含 `userId`，无需改表 |
| 后续提交快照/人工评分 | 在现有 `ScratchDraft` 基础上新增不可变版本表与 `AttemptAnswer` 关联；本期草稿接口与文件格式可直接复用 |
