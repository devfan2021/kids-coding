# 试卷基本信息编辑与内容维护界面重构设计

> 状态：已实现（2027-01-01）
> 日期：2027-01-01
> 范围：维护者后台「内容维护」信息架构重构；新增试卷基本信息（标题、标签等）的在线编辑与入库；区分简单元数据编辑与复杂题目内容修正。
> 关联文档：[settings-module-design.md](settings-module-design.md)、[question-correction-design.md](question-correction-design.md)、[ui-design.md](ui-design.md)、[contest-import-spec.md](contest-import-spec.md)

---

## 1. 背景与问题

当前维护者编辑题库只有一条路径：`/settings/review`（题目纠错审核）→ 选卷 → 选题目 → 单题编辑表单。存在两个问题：

1. **能改的只有题目内容，改不了试卷级信息**：标题、标签（如「挑战题 / 小学高年级组 / 来源不详」）、年份、组别、赛程、时长等写在题库 JSON 的 `paper` 字段里，后台没有入口，只能手工改 `data/` 下 JSON 再 `npm run db:seed`，或重跑导入脚本。
2. **信息架构把「简单信息」和「复杂题目」混在一条入口里**：进入试卷后直接看到题目列表，管理员容易以为所有编辑都在题目编辑器里完成；一旦补上试卷信息编辑，如果平铺在同一个页面，会让低风险的表单字段与高风险、需要预览和校验的题干/选项/答案/图片/代码编辑混在一起，认知负担大、误操作风险高。

目标：

- 给维护者提供试卷基本信息的在线编辑能力，走既有「写 JSON → 校验 → seed → 本地 commit」链路，不手改数据库。
- 重构试卷工作台为清晰分层的界面：**简单信息（结构化表单）**、**题目内容（列表 + 独立的复杂题目编辑器）**、**纠错反馈** 三者分区，而不是把所有内容平铺在一个页面。
- 不改变学生端/家长端/游客端可见逻辑与答题逻辑；不新增数据库表。

---

## 2. 设计原则（对齐 docs/ui-design.md §9）

1. **按复杂度分层，而不是按字段堆叠**：低风险元数据用结构化控件（输入框、标签 chips、下拉选择）；高风险题目内容仍进入专门编辑器，带实时预览与完整校验。
2. **工作台只做导航与概览，不做大表单**：试卷页负责展示状态（题数、缺题、待处理反馈）和入口；编辑动作按 tab 收敛，不让所有字段同时出现。
3. **一张卡片一个主操作、危险操作有边界**：保存基本信息只提交变更字段；写回前自动备份，校验失败回滚。

---

## 3. 信息架构与路由

沿用现有路由，避免破坏已有链接与纠错反馈的 `paperId/questionNo` 深链；只重设计页面结构与标签：

```text
/settings                         设置总览
  内容维护
    └─ 题库维护（原「题目纠错审核」）   /settings/review
         └─ 试卷工作台                 /settings/review/[slug]
              ├─ ?tab=basic（默认）    基本信息：结构化表单 + 卡片展示预览
              ├─ ?tab=questions        题目内容：题目列表 + 进入复杂题目编辑器
              └─ ?tab=reports          纠错反馈：该卷全部反馈与处理状态
                   └─ 单题编辑         /settings/review/[slug]/[no]（保持独立页面，定位为「题目内容编辑」）
```

- `/settings` 的入口卡文案从「题目纠错审核」调整为「题库维护」，副标题说明包含「试卷信息 / 题目内容 / 纠错反馈」。
- `/settings/review` 是题库总览：按原分组列出全部卷，展示题数、缺题、待处理反馈数，进入试卷工作台。
- `/settings/review/[slug]` 工作台顶部展示试卷只读摘要：标题、slug、类型、题数、完整性与缺题说明、待处理反馈数；下面用三个 tab 分区，沿用 PC only 的 `DesktopOnlyGate`。
- tab 通过 query 参数 `?tab=basic|questions|reports` 切换（服务端渲染即可，无需 client 状态库），默认 `basic`；待处理反馈数 > 0 时在「纠错反馈」tab 显示数量角标。
- 保留现有 `/settings/review/[slug]/[no]` 单题编辑页路由，标题/面包屑明确为「编辑题目内容」，返回链接回到对应试卷工作台的 `questions` tab。

---

## 4. 功能设计

### 4.1 基本信息 tab（新增，简单内容）

编辑对象为题库 JSON 的 `paper` 字段，按模块给出白名单：

| 字段 | 是否可编辑 | 控件 | 说明 |
|---|---|---|---|
| `title` | 是 | 单行输入（必填、去首尾空白） | 试卷标题，用于卡片、结果页、记录页 |
| `tags` | 是（考级与信息素养卷） | 标签 chips 编辑器：输入回车/逗号添加、点 × 删除、去重、保序 | 考级与信息素养卷均可编辑自定义标签；信息素养刷题/模拟卷至少保留 1 个标签；考级卷实现见 [exam-paper-tags-design.md](exam-paper-tags-design.md) |
| `year` / `month` | 是 | 数字输入 / 月份选择 | 年份正整数；月份 1–12 或 0（信息素养） |
| `groupCode` | 是（信息素养卷） | 下拉选择（来自 `config/modules.ts` 现有分组） | 真题/模拟卷必填 |
| `roundCode` | 是（信息素养真题） | 下拉选择（初赛/复赛等现有取值） | 刷题/模拟卷不展示 |
| `setCode` | 是（信息素养模拟卷） | 单行输入 | 模拟卷第几套 |
| `durationMin` | 是 | 数字输入（正整数） | 考试时长 |
| `slug`、`moduleCode`、`paperKind`、`level`、`subjectCode`、`status`、`source`、`originalTitle`、`completeness`、`totalScore` | 否 | 只读展示 | 涉及路由/分类/完整性/判分口径，不在本表单修改 |
| 考级卷 `tags`、`groupCode`、`roundCode`、`setCode` | — | 不展示 | 考级模块无这些字段语义；只保留标题、年份、月份、时长 |

交互：

1. 表单初始值为当前 JSON 值，底部固定操作条只保留 **保存基本信息**（主操作）+ **重置为当前值**（次操作）；无变更时保存按钮禁用。
2. **标签展示预览**：表单下方实时展示「列表卡片实际展示标签」预览，按 `PaperCard` 与编辑器共用的隐藏规则（隐藏年份、考级月份、组别精确匹配项、模拟卷字样）计算可见标签，并展示被自动隐藏的原始标签，让维护者清楚修改 `tags` 后用户端会看到的最终结果。
3. 保存后调用 server action，复用既有链路：备份 JSON → 原子写回 → 校验（考级 `validate_exam.py --paper`，信息素养 `validate_contest.py`）→ `prisma/seed.ts` 重新入库 → 本地 git commit；成功后 `revalidatePath` 列表/详情/记录相关页面并刷新当前页。
4. 任何一步失败都恢复备份，页面展示校验器原始错误信息；无变更时不产生空提交。
5. 标签编辑在客户端即做基础规范化（去空白、去重、忽略空项），服务端作为边界再次校验；校验器仍为最终门禁（`tags` 不能为空数组/重复/空字符串，`drill`/`mock` 必须非空）。

### 4.2 题目内容 tab（承接现有题目列表，复杂内容）

- 展示本卷题目列表：题号、题型、分值、题干摘要、答案/解析状态、该题待处理反馈数（沿用现有列表信息并按 `no` 升序）。
- 支持简单筛选：全部 / 仅看待处理反馈的题目（客户端或服务端过滤均可，优先服务端 query 参数以保证可分享）。
- 每行主操作进入 `/settings/review/[slug]/[no]` 题目内容编辑器。
- **不再**在试卷页内展开或平铺题干/选项/答案/解析/图片表单；这些复杂内容只在单题编辑器里修改，保留现有预览、答案勾选、图片清单维护与校验回滚能力。
- 单题编辑器就绪后返回链接回到 `/settings/review/[slug]?tab=questions`。

### 4.3 纠错反馈 tab

- 展示该卷全部反馈（待处理优先、其余按时间倒序），包含用户、题号、类型、描述、状态、处理说明；点击进入对应题号编辑器处理，行为不变。
- 原试卷页顶部的大段待处理反馈区块收敛到该 tab，工作台顶部仅保留数量摘要，避免穿透到基本信息编辑。

---

## 5. 数据层与接口设计

不新增 Prisma 表/字段：`Paper` 表已有 `tags`（JSON 字符串）及标题、年份、时长等列；改动集中在文件层与视图层，保持 JSON 为唯一事实来源。

### 5.1 `lib/data/question-bank.ts` 扩展

- `BankPaperMeta` 增补：`tags: string[]`、`durationMin: number`、`groupCode/roundCode/setCode`（已有，确认读全）等，供工作台与表单回填。
- 新增 `PaperBasicPatchInput` 类型（白名单字段，全部可选；仅提交实际修改项）。
- 新增 `updatePaperBasic(slug, patch)`：
  1. 校验 slug；读取 JSON；
  2. 只允许白名单字段写入 `doc.paper`，空标题、非法年份/月份、非法 groupCode/roundCode、空/重复标签、过长标签、非法时长直接抛 `QuestionBankError`；
  3. 写前备份（复用 `backups/question-json/<slug>-<时间戳>.json` 机制，建议文件名加 `paper-` 前缀区分）；
  4. 原子写回（复用 `atomicWriteJson`）；
  5. 返回 `{ meta, doc, backupPath, relPath }`，供 action 继续校验/入库/回滚。
- 新增 `commitPaperChange(relPath, slug)`（复用 `commitQuestionChange` 的 git add/commit 逻辑，commit message 为 `fix(paper): 更新 <slug> 基本信息`）。

### 5.2 server action（`app/settings/actions.ts`）

```ts
export interface SavePaperBasicResult {
  ok: boolean;
  stage?: "update" | "validate" | "seed";
  message: string;
  warning?: string;
  error?: ErrorPayload;
}

savePaperBasicAction(slug: string, patch: PaperBasicPatchInput): Promise<SavePaperBasicResult>
```

流程与 `saveQuestionAction` 对齐：`requireMaintainer` → `updatePaperBasic` → `validateBankPaper` → 失败恢复备份 → `reseedDatabase` → 失败恢复备份 → `commitPaperChange` → `revalidatePath`（`/`、`/papers`、`/exam`、`/contest`、`/settings/review` 及本卷相关路径）。

### 5.3 视图层

- `lib/view/adapters.ts` 或新增 `lib/view/paper-editor.ts`：为基本信息表单提供可编辑视图模型（当前值、可选 group/round 列表、可见标签预览计算）；纯函数，无 IO。
- 分组/赛程/科目等取值来自 `config/modules.ts` / `config/exams.ts`，遵守硬约束 #7。

---

## 6. 关键设计决策

| 编号 | 决策 | 结论 | 理由 |
|---|---|---|---|
| D1 | 编辑粒度 | 基本信息（试卷级）与题目内容（题目级）分区；题目内容仍走独立单题编辑器 | 复杂度、风险、校验成本不同；避免平铺导致误操作与界面拥挤 |
| D2 | 路由策略 | 保留 `/settings/review/**` 路径，试卷页用 query tab 切换；只调整页面文案与信息架构 | 不破坏现有纠错反馈链接、书签与文档引用；改动收敛 |
| D3 | 试卷字段白名单 | 只开放 title/tags/year/month/groupCode/roundCode/setCode/durationMin；slug/module/kind/level/completeness/status/source/totalScore 只读 | 后几项关联路由、分类、判分与完整性机器状态，不允许人工翻转（硬约束 #5） |
| D4 | 落库链路 | 继续走 JSON 原子写 + 校验 + seed，不直接改 DB；写前备份、失败回滚 | 遵守硬约束 #3、#4；与题目纠错链路一致，便于审计与回退 |
| D5 | 标签预览 | 基本信息页按卡片实际隐藏规则预览「最终用户可见标签」 | 维护者改 tags 时能预判卡片效果，避免再出现重复标签/内部标记直接暴露 |
| D6 | 单题编辑器定位 | 保持既有 `/settings/review/[slug]/[no]`，强化其为「题目内容编辑」并有返回工作台入口 | 复用已验证的复杂编辑、预览、校验与反馈处理闭环 |
| D7 | 角色与终端 | 所有新增编辑能力保持仅 admin + PC（`DesktopOnlyGate`） | 沿用 settings 模块既有边界 |

---

## 7. 风险与缓解

- **改标题/标签破坏现有链接或统计？** 仅改 JSON 内容字段，slug 锁定不可改；seed 幂等更新 `Paper` 行，`Attempt.paperId` 引用 slug 不变。
- **改 groupCode/roundCode/setCode 导致卡片元信息异常？** 下拉限定合法取值；服务端白名单校验；校验器兜底；失败自动回滚。
- **标签含内部标记（如「来源不详」）仍展示给用户？** 本期由管理员在标签编辑器自行移除/调整；卡片预览会显示实际可见结果。后续可按需单独做「内部标签仅管理员可见」（不在本期范围，避免范围扩大）。
- **标签编辑与图形化脚本/校验规则不一致？** 服务端规范化与 `validate_contest.py` 规则对齐（非空、字符串、无重复、drill/mock 必填），端到端由校验器最终把关。
- **误改高风险字段？** completeness/status/totalScore/slug 等全部只读展示；不在表单出现。
- **PC only 在移动端不可见？** 沿用 `DesktopOnlyGate`，并可在工作台展示只读信息但禁用编辑；与设置模块现状一致。

---

## 8. 验收标准

1. `/settings` →「题库维护」→ 任意试卷 → 默认进入「基本信息」tab，能看到并修改标题、标签、年份/月份/组别/赛程/套数/时长等白名单字段；slugs/module/kind/completeness/totalScore 等只读不可编辑。
2. 修改标签（增/删/去重）后保存：JSON 文件变化且生成备份；校验通过后 seed 入库；列表卡片/结果页标题与标签同步变化；产生本地 commit；无变更时保存禁用且不产生提交。
3. 输入非法值（空标题、重复标签、非法 groupCode、0 时长等）或注入使校验器报错的改动：保存失败、JSON 恢复原状、页面展示明确错误，数据库与页面不出现半更新。
4. 「题目内容」tab 展示题目列表与待处理反馈标记，点击进入既有单题编辑页；试卷页不出现题干/选项/答案/解析表单；单题保存后返回链接回到题目内容 tab。
5. 「纠错反馈」tab 展示全部反馈并可跳转处理；原顶部反馈区块不干扰基本信息编辑。
6. 三个 tab 可用 URL 直达（`?tab=basic|questions|reports`）；刷新/返回保持对应 tab；待处理数量角标正确。
7. 仅 admin 且 PC 端可操作；非 admin 访问仍被角色拦截；学习者/家长/游客端行为无回归。
8. `npx tsc --noEmit`、`npm test`、`npm run build` 通过；本地生产构建走通一次实际保存 + 失败回滚演练。

---

## 9. 实施拆分（评审通过后）

1. `lib/data/question-bank.ts`：元数据读取补充、`PaperBasicPatchInput`、`updatePaperBasic`、`commitPaperChange`（含单测/脚本验证）。
2. `app/settings/actions.ts`：`savePaperBasicAction`。
3. 视图层：基本信息表单视图模型与标签预览计算。
4. UI：`/settings/review/[slug]` 改工作台 + 三 tab；新增 `PaperBasicForm` 客户端组件；`/settings/review/[slug]/[no]` 返回链接与文案调整；`/settings` 与 `/settings/review` 文案调整。
5. 文档同步：`settings-module-design.md`、`question-correction-design.md`、`feature-backlog.md`、`AGENTS.md` §6。
