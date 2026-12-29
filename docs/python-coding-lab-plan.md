# Python 在线编辑器与用户代码存档 · 实施方案

> 状态：已实施
> 日期：2026-12-29
> 关联文档：[plan.md](plan.md)、[scratch-coding-draft-plan.md](scratch-coding-draft-plan.md)、[scratch-auto-grading-plan.md](scratch-auto-grading-plan.md)、[optimization-backlog.md](optimization-backlog.md)
> 范围：`/lab` Python 编程题在线编辑/运行 + 草稿存档 + 提交快照归档 + 人工确认评分

---

## 1. 背景与目标

`cie-python-l1-202606` / `cie-python-l1-202609` 各含 2 道编程题：

- 第 36 题：`input()` / `print()` 计算题（需要键盘输入与文本输出）；
- 第 37 题：`turtle` 绘图题（需要画布渲染）。

现有 `/lab` 只支持 Scratch：`app/lab/page.tsx` 只判断 `type === "coding"`，固定读取 `scratchDraftRepository` 并渲染 `ScratchFrame`。Python 题库已入库，但答题页/结果页的编程题入口仍然打开 Scratch 编辑器。

本期目标：

1. 在 `/lab` 按 `paper.subjectCode` 分流：Scratch 保持现状，Python 进入 Python 工作台，其他未支持科目给出明确提示。
2. Python 代码在浏览器端执行，服务器不运行用户代码，不引入服务端沙箱。
3. 提供与 Scratch **同等级别的用户代码存档**：
   - 草稿：每个「用户 + 题目」一份最新代码，自动保存、刷新可恢复；
   - 提交：每次「提交评分」生成一份不可变代码快照，按 `attemptId + questionId` 归档；
   - 两种存档都带 `userId`、可下载、纳入部署备份。
4. 评分复用现有 `AttemptAnswer.manualScore` + `saveCodingScoreAction`：Python 一期不做自动判分，提交后人工对照评分标准确认分数。

非目标（本期不做）：

- 服务端 Python 执行、Docker/nsjail 沙箱、第三方判题 API；
- 完整 `tkinter` / 第三方 pip 包；
- 交互式逐行终端（一期采用「运行输入」多行输入框）；
- 多文件项目、版本历史列表、回滚、教师查看、云端同步冲突合并；
- 自动判分与 turtle 图形自动比对。

---

## 2. 总体架构

```text
答题页 / 结果页 编程题
        │  根据 paper.subjectCode 选择入口文案：Scratch / Python
        ▼
/lab?paper=<slug>&no=<no>[&attempt=<id>][&from=practice|result]
        │  服务端按 paper.subjectCode 分流
        ├─ scratch → LabWorkbench + ScratchFrame（现状不变）
        └─ python  → PythonWorkbench
                        ├─ 顶栏：关闭返回 / 看题目 / 保存状态 / 手工保存
                        ├─ CodeMirror 6 编辑器
                        ├─ Web Worker：Pyodide + turtle 适配层
                        ├─ 运行面板：stdout / stderr / 运行输入
                        ├─ TurtleCanvas：回放绘图指令
                        └─ 草稿/提交/评分交互
        ▼
API（仅 Next Route Handler，服务端 userId 取 getCurrentUserId）
  PUT  /api/python/drafts/[questionId]             保存草稿（JSON: code + stdin）
  GET  /api/python/drafts/[questionId]             读取草稿（调试/扩展用）
  POST /api/python/submissions/[questionId]?attemptId=...  保存提交快照
  GET  /api/python/submission-files/[id]           下载自己提交的 .py 文件
        ▼
lib/data 仓储 → Prisma SQLite + .uploads/python* 文件
```

分层约束（沿用 AGENTS.md）：

1. `app/` 页面和路由只编排取数与渲染，不直接出现 `prisma.` 或用户目录文件读写。
2. 所有数据访问经 `lib/data/repository.ts` 接口与 `prisma-repository.ts` 实现。
3. `lib/domain/python.ts` 放纯逻辑常量/校验（大小上限、错误码、安全 ID），可前后端共用。
4. 运行时代码在 `/lab` 客户端按需加载，不进入答题页/结果页主包。

---

## 3. 用户代码存档设计（与 Scratch 对齐）

### 3.1 存档模型总览

| 类型 | 粒度 | 可变性 | 存放位置 | 用途 |
|---|---|---|---|---|
| 草稿 `PythonDraft` | 每用户 + 每题目唯一一行 | 覆盖更新 | `.uploads/python/<userId>/<questionId>.py` + DB 元数据 | 编辑过程自动保存/恢复 |
| 提交 `PythonSubmission` | 每次提交一行，`attemptId + questionId` 下可多份 | 不可变追加 | `.uploads/python-submissions/<userId>/<attemptId>/<questionId>-<submissionId>.py` + DB 元数据/运行快照 | 结果页回看、下载、评分依据 |

对齐 Scratch 的决策：

- 草稿按 `userId + questionId` 唯一，不关联 `attemptId`；同一道题反复练习复用同一份草稿。
- 提交按 `attemptId + questionId` 保存每次快照；结果页展示最近一次，历史记录保留在库与磁盘中。
- `userId` 一律由服务端 `getCurrentUserId()` 取，接口不接受客户端传入；二期接 Auth.js 时只替换取用户实现。
- 草稿/提交文件都不进 `public/`，不提供静态直链，只能经带归属校验的 API 读取。
- 文件写入采用「同目录临时文件 + rename」原子替换，避免半写文件。

### 3.2 Prisma 数据模型

在 `prisma/schema.prisma` 新增（保留 Scratch 既有模型不动）：

```prisma
model PythonDraft {
  id         String   @id @default(cuid())
  userId     String
  questionId String
  storageKey String
  sizeBytes  Int
  sha256     String
  stdin      String   @default("")
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  question   Question @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@unique([userId, questionId])
  @@index([userId, updatedAt])
}

model PythonSubmission {
  id         String   @id @default(cuid())
  userId     String
  attemptId  String
  questionId String
  storageKey String
  sizeBytes  Int
  sha256     String
  stdin      String   @default("")
  stdout     String   @default("")
  stderr     String   @default("")
  maxScore   Int
  createdAt  DateTime @default(now())
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  attempt    Attempt  @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  question   Question @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@index([userId, attemptId, questionId, createdAt])
  @@index([userId, questionId])
}
```

同时在 `User`、`Question`、`Attempt` 增加反向关系字段。表结构由 `npx prisma db push` 同步，幂等，不动既有数据。

说明：

- 源码作为 `.py` 文件落盘，DB 只存元数据、`stdin` 与最近一次运行输出快照，保持行小、便于归档下载。
- 运行输出只作为提交时的参考快照；更新代码后可再次提交生成新快照。
- `maxScore` 记录提交时题目分值，避免日后题库改分影响历史快照展示。

### 3.3 文件存储与大小限制

新增 `lib/data/python-file-store.ts`（与 `scratch-file-store.ts` 同构）：

- 根目录：`.uploads/python`（草稿）与 `.uploads/python-submissions`（提交）。
- 路径：`resolveDraftPath(userId, questionId)`、`resolveSubmissionPath(userId, storageKey)`，校验安全字符与 `startsWith` 防路径穿越。
- 操作：`write`（临时文件 + rename）、`read`、`remove`（预留清理）。
- 文件以 UTF-8 写入纯 Python 源码，不存 JSON 包装；`stdin` 单独存 DB。

限制常量放在 `lib/domain/python.ts`：

| 常量 | 值 | 说明 |
|---|---|---|
| `MAX_PYTHON_CODE_BYTES` | `100 * 1024` | 100KB UTF-8 源码上限 |
| `MAX_PYTHON_STDIN_BYTES` | `10 * 1024` | 10KB 运行输入上限 |
| `MAX_PYTHON_OUTPUT_BYTES` | `20 * 1024` | 单个 stdout/stderr 快照上限 |
| `PYTHON_ID_PATTERN` | `/^[A-Za-z0-9_-]{1,100}$/` | userId/questionId/attemptId 安全字符 |

超出限制返回 413；空代码允许保存草稿（但提交要求非空）；错误码与 Scratch 类似：`INVALID_INPUT | INVALID_FORMAT | TOO_LARGE | NOT_FOUND | NOT_CODING`。

### 3.4 仓储接口（`lib/data/repository.ts`）

```ts
export interface PythonDraftMeta {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}
export interface PythonDraftRecord {
  meta: PythonDraftMeta;
  code: string;
  stdin: string;
}
export interface PythonDraftRepository {
  getMeta(userId: string, questionId: string): Promise<PythonDraftMeta | null>;
  read(userId: string, questionId: string): Promise<PythonDraftRecord | null>;
  save(
    userId: string,
    questionId: string,
    code: string,
    stdin: string,
  ): Promise<PythonDraftMeta>;
}

export interface PythonSubmissionMeta {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  stdin: string;
  stdout: string;
  stderr: string;
  maxScore: number;
  createdAt: Date;
}
export interface PythonSubmissionRecord {
  meta: PythonSubmissionMeta;
  code: string;
}
export interface PythonSubmissionRepository {
  submit(
    userId: string,
    attemptId: string,
    questionId: string,
    input: { code: string; stdin: string; stdout: string; stderr: string },
  ): Promise<PythonSubmissionMeta>;
  getLatest(userId: string, attemptId: string, questionId: string): Promise<PythonSubmissionMeta | null>;
  listForAttempt(userId: string, attemptId: string): Promise<PythonSubmissionMeta[]>;
  readFile(userId: string, submissionId: string): Promise<PythonSubmissionRecord | null>;
}
```

`save` 校验：

1. `userId`/`questionId` 合法；
2. `code` UTF-8 字节数 ≤ 100KB，`stdin` ≤ 10KB；
3. 题目存在且 `type === "coding"`，并且题目所属试卷 `subjectCode === "python"`（通过 `PaperQuestion → Paper` 校验，错误返回 `NOT_CODING`）；
4. 写 `.py` 文件并计算 `sha256`，upsert `PythonDraft`（保存 `stdin`、`sizeBytes`、`sha256`、`storageKey`）。

`submit` 额外校验：

1. `attemptId` 存在且属于当前 `userId`；
2. 该题目属于该 attempt 的试卷且为 `coding`；
3. 截断输出到上限（服务端强校验长度，超限截断并提示或返回 400；实现采用按 UTF-8 字节截断并加省略标记，保证不拒绝过长输出导致提交失败）；
4. 保存不可变快照文件与 `PythonSubmission` 行，`maxScore` 取 `PaperQuestion.score`。

### 3.5 HTTP 接口

#### `PUT /api/python/drafts/[questionId]`

- 请求：`Content-Type: application/json`，body `{ code: string, stdin?: string }`。
- 响应：`{ questionId, sizeBytes, sha256, updatedAt }`。
- 错误：400（参数/格式/非 Python 编程题）、404（题目不存在）、413（超限）、500。
- 所有响应 `Cache-Control: no-store`。

#### `GET /api/python/drafts/[questionId]`

- 返回 `{ questionId, code, stdin, sizeBytes, sha256, updatedAt }`；无草稿 404。
- 页面渲染时服务端直接读仓储并作为初始 props 下发，此接口用于后续扩展/调试与一致契约。

#### `POST /api/python/submissions/[questionId]?attemptId=...`

- 请求 JSON：`{ code, stdin, stdout, stderr }`；代码与输入做与草稿相同上限校验。
- 响应：`{ id, attemptId, questionId, sizeBytes, sha256, stdin, stdout, stderr, maxScore, createdAt }`。
- 错误：400/404/413/500，归属校验失败统一 404，不泄露他人记录。

#### `GET /api/python/submission-files/[id]`

- 校验归属后返回 `.py` 文本：`Content-Type: text/x-python; charset=utf-8`、`Content-Disposition: attachment; filename="<questionId>-<id>.py"`、`Cache-Control: no-store`。

---

## 4. 编辑器与运行环境

### 4.1 选型

| 组件 | 选型 | 说明 |
|---|---|---|
| 编辑器 | CodeMirror 6（`@codemirror/lang-python` 等） | 体积小、移动端可用、支持行号/高亮/缩进；仅 `/lab` 动态加载 |
| 运行时 | Pyodide（CPython → WebAssembly） | 在 Web Worker 执行，完整 Python 3 语义，浏览器沙箱内运行 |
| 隔离 | `public/python/python-worker.js` | 独立 Worker，超时可 `terminate()`；避免 Next 打包 worker 的不确定性 |
| turtle | 自绘适配层 `public/python/turtle.py` + Canvas 回放 | 覆盖一级考纲常用命令；不依赖 tkinter |
| 静态资源 | `public/python/pyodide/` + `public/python/*.py/js` | 自托管、无外网 CDN 依赖，仅 Python 工作台按需加载 |

版本锁定在 `scripts/install-python-runtime.mjs`（固定 pyodide@0.28.2，下载后拷贝必要运行时文件到 `public/python/pyodide/`，约 11.7MB），部署脚本在构建前幂等执行。静态资源不计入 git（忽略 `public/python/pyodide`）。

### 4.2 Worker 执行协议

主线程 `PythonWorkbench` ↔ Worker 消息：

- 主线程 → Worker：`init`（带 `basePath`）、`run`（`{ id, code, stdin }`）、`stop`（由主线程 `terminate()` 实现）。
- Worker → 主线程：
  - `ready`：Pyodide 与适配脚本加载完成；
  - `init-error`：运行时加载失败（缺资源/网络错误）；
  - `result`：`{ id, ok, stdout, stderr, turtle, durationMs }`；
  - `fatal`：运行过程中不可恢复错误。

执行流程：

1. Worker 启动后按 `basePath` 引入 `${basePath}/python/pyodide/pyodide.js`，`loadPyodide({ indexURL })`。
2. 拉取 `${basePath}/python/turtle.py` 与 `${basePath}/python/runner.py` 写入 Pyodide 虚拟文件系统；`runner.py` 定义运行入口、重定向 `stdout/stderr`、覆盖 `builtins.input` 从 stdin 行读取并回显 prompt。
3. 用户代码通过 `compile(code, "<user_code>", "exec")` 在独立全局命名空间执行，`__name__ = "__main__"`；异常写入 stderr（含 traceback），`SystemExit` 不当作错误。
4. `turtle` 模块用纯 Python 记录绘图指令（line / dot / fill / clear 等）；执行结束后随 `result` 回传，由主线程 `<canvas>` 按固定坐标系回放。
5. 主线程对每次运行设置 10 秒超时；超时或用户点「停止」直接 `terminate()` Worker，显示「运行超时/已停止」，下次运行前自动重建 Worker。
6. stdout / stderr / turtle 指令数量在 Worker 侧截断上限（输出 20KB，指令 20000 条），避免死循环日志拖垮页面。

### 4.3 turtle 适配层范围

实现 `turtle` 模块常用 API（模块级函数与 `Turtle` 类基础别名）：

- 移动/转向：`forward/fd`、`backward/bk/back`、`left/lt`、`right/rt`、`goto/setpos/setposition`、`setx`、`sety`、`setheading/seth`、`home`；
- 画笔：`penup/pu/up`、`pendown/pd/down`、`pensize/width`、`pencolor`、`fillcolor`、`color`、`begin_fill`、`end_fill`、`dot`、`circle`；
- 状态/清理：`clear`、`reset`、`hideturtle/ht`、`showturtle/st`、`speed`（忽略）、`xcor`、`ycor`、`position/pos`、`heading`、`isdown`；
- 兼容：`done/mainloop` 空实现，`Pen` 不保证（原卷已注明考试平台不支持）。

Canvas 回放：逻辑坐标系 `480 × 400`，原点在画布中心，y 轴向上转换为 canvas y 向下；按设备像素比缩放；支持折线段、圆/圆弧离散折线、实心圆点、填充多边形、颜色与线宽。默认背景白色，绘图指令按顺序重放。

### 4.4 输入输出交互

- 输出面板：分 stdout / stderr 显示，保留最近一次运行结果；错误用红色区分。
- 「运行输入」输入框：多行文本，每行对应一次 `input()`；`input(prompt)` 把 prompt 输出到 stdout 并消费下一行；无输入时抛 `EOFError` 并在 stderr 给出「输入不足，请在运行输入中补充（每行一条）」提示。
- 运行按钮 / 停止按钮：运行时禁用编辑并显示计时；结果完成后展示 canvas（若有 turtle 指令）与输出。

---

## 5. 页面与交互

### 5.1 `/lab` 分流

- `app/lab/page.tsx`：读取 `paper.subjectCode` 并传入；按 `subjectCode` 选择：
  - `scratch` → 现有 `LabWorkbench`；
  - `python` → `PythonWorkbench`；
  - 其他科目 `coding` 题 → 提示「该科目在线编辑器暂未接入」+ 关闭返回；
- Python 草稿在服务端读取完整内容作为初始 props（`initialDraft`），避免刷新闪烁；`hasDraft` 由 `initialDraft != null` 得出。
- 顶栏复用现有样式：关闭返回、标题/副标题、看题目、保存状态/保存；`closeHref` 计算逻辑复用现有规则（结果页回 `#q-<no>`，答题页回 `?q=<no>`）。
- 题目抽屉复用现有 `QuestionDrawer` + `Blocks`，不显示答案/解析/参考程序。

### 5.2 PythonWorkbench 布局

- 桌面/Pad 横屏：左编辑区（CodeMirror 自适应高度）+ 右运行面板（上：Turtle Canvas，下：输出）；下方输入条与操作按钮。
- 手机竖屏：纵向滚动，编辑器高度固定约 45dvh，输出/画布依次折叠排列；顶栏按钮保持可点。
- 状态与草稿保存：
  - `code` 或 `stdin` 变化 → 标脏并安排 3s 防抖自动保存，持续编辑最长 20s 兜底保存；
  - 手动保存立即保存；关闭前若 dirty 先保存，失败弹确认；
  - `beforeunload` 在 dirty/saving 时提示；
  - 首次进入若有草稿：填充代码/输入并显示「已恢复 HH:mm」；无草稿不自动创建。
- 提交评分：
  - 需要 `attemptId`；点击后先确保草稿已保存，再 `POST /api/python/submissions/[questionId]?attemptId=...`；
  - 提交成功弹出评分面板：展示快照保存时间、运行输出摘要、可调分数滑块与「确认分数」（复用 `saveCodingScoreAction`），并显示「下载提交代码」链接；
  - 提交失败保留当前代码并提示。

### 5.3 答题页与结果页

- 答题页 `PracticeShell`：编程题按钮/提示文案按 `paper.subjectCode` 显示：
  - `scratch`：在 Scratch 编辑器中完成；
  - `python`：在 Python 编辑器中完成；
  - 其他：保持通用「在线编程」文案。
- 结果页 `app/result/[id]/page.tsx`：
  - 编程题入口文案按科目切换（在 Python 编辑器中试做）；
  - Python 题的最近一次提交展示：提交时间、stdout/stderr 摘要、`下载提交的 .py` 链接；
  - 评分表单沿用 `CodingScoreForm`，Python 不预填自动建议分（`suggestedScore = null`），用户按评分标准自评；`manualScore` 逻辑不变，保存后总分联动。

---

## 6. 文件改动清单与实施顺序

| 阶段 | 文件 | 内容 |
|---|---|---|
| 1 设计 | `docs/python-coding-lab-plan.md` | 本文档 |
| 2 数据层 | `prisma/schema.prisma` | 新增 `PythonDraft` / `PythonSubmission` 及反向关系；`npx prisma db push` |
| 3 领域 | `lib/domain/python.ts` | 上限常量、ID 校验、错误码/错误类、输出截断工具 |
| 4 文件存储 | `lib/data/python-file-store.ts` | 草稿/提交文件原子读写与路径校验 |
| 5 仓储 | `lib/data/repository.ts`、`prisma-repository.ts`、`index.ts` | 接口类型与 Prisma 实现、导出 |
| 6 API | `app/api/python/drafts/[questionId]/route.ts`、`app/api/python/submissions/[questionId]/route.ts`、`app/api/python/submission-files/[id]/route.ts` | GET/PUT 草稿、POST 提交、下载 .py |
| 7 运行时 | `public/python/python-worker.js`、`public/python/runner.py`、`public/python/turtle.py` | Pyodide Worker、输入输出、turtle 适配 |
| 8 安装脚本 | `scripts/install-python-runtime.mjs`、`package.json` | 自托管 Pyodide 到 `public/python/pyodide`；新增 `python:install` |
| 9 前端工作台 | `app/lab/PythonWorkbench.tsx`、`PythonEditor.tsx`、`RunPanel.tsx`、`TurtleCanvas.tsx`、`PythonScorePanel.tsx` | 编辑器、运行、画布、保存/提交/评分 |
| 10 页面接入 | `app/lab/page.tsx`、`app/practice/[slug]/PracticeShell.tsx`、`app/result/[id]/page.tsx`、`lib/view/adapters.ts` | 按科目分流、入口文案、结果页 Python 提交展示 |
| 11 部署 | `deploy/deploy.sh`、`.gitignore`、`deploy/README.md` | 构建前安装 Pyodide；备份 `.uploads/python` 与 `.uploads/python-submissions`；部署/迁移定制项见 `deploy/README.md` |
| 12 验收 | 本地构建 + 浏览器实测 | 见第 7 节 |

依赖新增（仅 `app/lab` 使用）：`@codemirror/state`、`@codemirror/view`、`@codemirror/lang-python`、`@codemirror/commands`、`@codemirror/language`。Pyodide 通过安装脚本自托管，不放进 `package.json` 运行时依赖（或仅用 `npm pack` 临时下载，避免 14MB 进入 `node_modules`）。

---

## 7. 验收清单

### 7.1 编辑器与运行

1. `/lab?paper=cie-python-l1-202606&no=36&from=practice` 打开 Python 工作台；Scratch 卷仍打开 Scratch 编辑器。
2. 第 36 题代码（`input()` + 取整/取余）+ 输入 `36`，输出包含 `每组有5个同学，剩余候补有1人。`；第 37 题 turtle 代码能画出对应花朵/古钱币图形，颜色、粗细、位置正确。
3. 无输入内容时运行 `input()` 抛出明确提示，页面不崩溃。
4. 死循环代码运行 10 秒后自动停止并提示；手动点停止立即终止，随后可继续运行新代码。
5. 语法错误/运行异常在 stderr 显示 traceback；`turtle.done()` 不阻塞执行。

### 7.2 代码存档

1. 首次进入无草稿；修改代码 3 秒后自动保存，手动保存立即生效；刷新/重新进入恢复代码与 stdin。
2. 草稿文件位于 `.uploads/python/local/<questionId>.py`，内容与编辑器一致；`PythonDraft` 表有且仅有一行 `(userId,questionId)`。
3. 关闭编辑器时自动补存；断网保存失败显示「保存失败」并可重试。
4. 从答题页/结果页点击「提交评分」：生成 `PythonSubmission` 行与 `.uploads/python-submissions/local/<attemptId>/<questionId>-<id>.py`；重复提交生成新快照，不覆盖旧快照。
5. 结果页每次显示最近一次提交的代码下载链接；`GET /api/python/submission-files/[id]` 返回内容与提交代码一致；伪造/越权 id 返回 404。
6. 非 Python 题目/不存在题目调用草稿/提交接口返回 400/404；超过 100KB 代码返回 413；路径穿越 ID 被拒绝。
7. 部署脚本执行后 `.uploads/python` 与 `.uploads/python-submissions` 纳入 tar 备份，且不删除既有 Scratch 数据。

### 7.3 评分与回归

1. Python 题提交后在评分面板确认分数，结果页显示「已评 X/15 分」，总分正确联动；与 Scratch 题评分互不影响。
2. Scratch `/lab`、草稿、提交、自动检查、结果页原有流程回归通过。
3. `npm run build` 通过；`npx prisma db push` 无破坏性变更；`npm run validate:data` 不受影响；部署脚本健康检查通过。
4. 390px 手机竖屏与 768/1280 横屏各走一遍编辑、运行、保存、恢复、提交、下载闭环。

---

## 8. 风险与后续扩展

| 风险/事项 | 应对 |
|---|---|
| Pyodide 首次加载 10–20MB | 只在 Python 工作台按需加载；静态自托管走同源；后续可加 Service Worker 预缓存或 Nginx 长期缓存头 |
| 低配平板内存/性能 | Worker 内执行，结束后可回收；如遇兼容问题可保留 UI/存档/API 不变，替换为 Skulpt 运行时适配器 |
| 交互式 `input()` 体验 | 一期用「运行输入」多行框；后续如需要真正逐行交互，改用 SharedArrayBuffer/COOP-COEP 或 WebSocket 服务端运行方案再评估 |
| turtle 兼容子集 | 以一级考纲与现有两卷题目为基线，命令不覆盖时给出明确未实现提示；不承诺完整 tkinter |
| 草稿/提交文件与 DB 不一致 | 与 Scratch 相同：先原子写文件再 upsert DB；读取缺失返回 null 并提示；后续可加孤儿清理脚本 |
| 多标签页同时编辑 | 本期最后写入覆盖；后续加 `updatedAt` 版本冲突提示 |
| 存档增长 | 单用户每题一份草稿 + 每次提交一份快照（约 1–10KB/份），容量压力极小；保留 `.uploads` 备份即可 |
| 二期多用户 | 数据模型与接口已带 `userId` 归属校验，替换 `getCurrentUserId()` 并加登录态即可，无需改表 |
| 未来自动判分 | Python 纯输出题可增加隐藏测试用例在服务端或 Worker 中运行比对；turtle 题仍以人工确认图形为主 |
