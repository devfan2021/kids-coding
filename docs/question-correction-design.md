# 题目纠错反馈设计文档

> 状态：已实现（2026-12-31）
> 日期：2026-12-31
> 范围：学生端在考试结果页与答题页提交题目纠错反馈；维护者在设置后台统一处理，并与既有「题目纠错审核与在线入库」共用同一套编辑/写回/校验/seed 流程。
> 关联文档：[settings-module-design.md](settings-module-design.md)、[plan.md](plan.md)、[feature-backlog.md](feature-backlog.md)、[exam-import-spec.md](exam-import-spec.md)、[contest-import-spec.md](contest-import-spec.md)

---

## 1. 背景与目标

既有 `/settings/review/**` 已支持维护者直接编辑题目并写回题库 JSON，但学生/家长发现问题时没有反馈入口，只能口头或另行记录。本次目标：

1. 在**考试结果页**逐题解析卡片与**答题/练习页**当前题卡片增加「纠错」入口。
2. 用户在弹窗中选择问题类型并填写描述，提交后进入待处理队列；可查看自己在该题已提交的反馈及处理结果。
3. 维护者在 `/settings/review` 首页看到全局待处理队列，在试卷页/单题页看到反馈并统一处理。
4. 处理动作只有两条路径，且都留痕：
   - **修改题目**：复用既有 `QuestionEditor` → `saveQuestionAction` → 写 JSON → 校验 → seed → 自动本地 commit；保存成功同时把该题待处理反馈标为「已修正」。
   - **无需修改**：将反馈标为「无需修改」并记录处理说明，不改题库；可重新打开。
5. 用户反馈入口不受 PC 限制；维护者处理入口仍受 `DesktopOnlyGate` 限制（仅 PC）。

---

## 2. 数据模型

新增 `QuestionReport` 表（`prisma/schema.prisma`）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | String cuid | 主键 |
| `userId` | String | 提交用户，外键 `User` |
| `paperId` | String | 试卷 slug，外键 `Paper.id` |
| `questionId` | String | 题目稳定 id `<slug>-q<no>`，外键 `Question.id` |
| `questionNo` | Int | 题号，便于后台按题聚合 |
| `source` | String | `result`（考试结果页） / `practice`（答题页） |
| `attemptId` | String? | 仅记录上下文，**不设外键**，清理做题记录不连带删除反馈 |
| `category` | String | `stem` / `options` / `answer` / `analysis` / `image` / `coding` / `other` |
| `detail` | String | 问题描述（≤500 字） |
| `status` | String | `pending` / `resolved` / `dismissed` |
| `resolutionNote` | String | 处理说明（≤500 字） |
| `resolvedAt` | DateTime? | 处理时间，重新打开时清空 |
| `createdAt` / `updatedAt` | DateTime | 时间戳 |

索引：`(paperId, status)`、`(status, createdAt)`、`(questionId)`、`(userId, paperId)`。

领域常量与校验函数集中在 `lib/domain/question-report.ts`（来源/类型/状态枚举、中文标签、长度上限与类型守卫），前后端共用；视图转换在 `lib/view/question-report.ts`。

---

## 3. 数据层与接口

- `lib/data/repository.ts` 新增 `QuestionReportRepository`：
  `create` / `get` / `list` / `listForUserPaper` / `listByIds` / `pendingCountByPaper` / `pendingTotal` / `setStatus` / `resolveMany`。
- `lib/data/prisma-repository.ts` 实现 `questionReportRepository`，并在 `lib/data/index.ts` 唯一出口导出。
- 提交时校验 `paperId + questionId` 与 `PaperQuestion` 的题号一致；若带 `attemptId` 则校验属于当前用户与本卷。描述去空白并按上限截断/拒绝。
- 用户反馈提交 action 位于 `app/actions.ts` 的 `submitQuestionReportAction`；维护者处理 action 位于 `app/settings/actions.ts`：
  - `saveQuestionAction(slug, no, patch, { reportIds?, resolutionNote? })`：先校验反馈属于本卷本题且仍为 `pending`，再走既有写 JSON → 校验 → seed → commit；成功后将 `reportIds` 标为 `resolved`。题目入库成功但反馈状态更新失败时以 warning 返回，不回滚题目。
  - `dismissQuestionReportAction(reportId, note?)`：标记 `dismissed` 并记录说明。
  - `reopenQuestionReportAction(reportId)`：恢复 `pending` 并清空处理说明/时间。

---

## 4. 页面与交互

### 4.1 学生端

- 新增客户端组件 `components/QuestionReportButton.tsx`：
  - 触发按钮显示「纠错」；已有反馈时按最新状态显示「已反馈 · 待处理 / 已修正 / 无需修改」。
  - 弹窗内展示该题本人已提交反馈及处理结果，选择问题类型、填写描述后提交；提交成功后自动关闭弹窗、弹出「反馈提交成功」toast（约 2.6 秒自动消失），并即时刷新按钮状态。
  - 带 `no-print`，打印/导出 PDF 时隐藏。
- 接入位置：
  - `app/result/[id]/page.tsx`：逐题卡片头部，`source="result"`，携带 `attemptId`；服务端预取当前用户在本卷的反馈。
  - `app/practice/[slug]/PracticeShell.tsx`：当前题卡片头部，`source="practice"`，携带 `attemptId`；提交后本地同步状态。

### 4.2 维护者端（仅 PC）

- `/settings/review`：新增全局「待处理反馈」区块（类型、来源、卷名、题号、描述、时间、去处理链接）；卷列表显示各卷待处理数量，标题显示待处理总数。
- `/settings/review/[slug]`：重构为试卷工作台（基本信息 / 题目内容 / 纠错反馈三个 tab，见 [paper-editor-design.md](paper-editor-design.md)）；`?tab=questions` 题目列表每题显示待处理/已处理反馈数量并支持只看待处理，`?tab=reports` 展示本卷全部反馈与处理说明。
- `/settings/review/[slug]/[no]`：新增「用户纠错反馈」区块，按待处理优先展示全部反馈（状态、类型、来源、时间、描述、处理说明），每条提供「标记无需修改」（可填说明）或「重新打开」。
- `components/QuestionEditor.tsx`：新增 `pendingReportIds` 属性；有 pending 反馈时展示处理说明输入框，保存调用 `saveQuestionAction` 时携带 `reportIds` 与 `resolutionNote`，保存成功即批量标为「已修正」。

---

## 5. 设计决策

| 编号 | 决策 | 结论 | 理由 |
|---|---|---|---|
| QR1 | 反馈是否单独建表 | 新建 `QuestionReport` | 需要状态流转、后台聚合与处理留痕，不能只存前端 |
| QR2 | 反馈处理是否另起编辑流程 | 否，复用 `saveQuestionAction` / `question-bank.ts` | 遵守「题库唯一事实来源是 JSON」与硬约束 3，避免两套写回逻辑 |
| QR3 | `attemptId` 是否外键 | 否，仅存字符串 | 清理做题记录会删除 Attempt，但纠错反馈应保留供维护者处理 |
| QR4 | 保存题目与反馈状态是否同事务 | 不入同一事务，先完成题库入库再更新反馈，失败以 warning 提示 | 题库 JSON/seed 与 SQLite 反馈表无法同事务；题目修正优先且可重试反馈状态 |
| QR5 | 用户端是否受 PC 限制 | 否，仅维护者处理入口限 PC | 学生/家长在 Pad 上答题和查看结果时也应能反馈 |

---

## 6. 验收标准

- [x] 结果页与答题页每题可打开纠错弹窗，选择类型并填写描述后提交成功；提交后弹窗自动关闭并弹出成功 toast；可看到已提交反馈及状态；打印时按钮隐藏。
- [x] 提交校验阻止空描述、超长描述、来源/类型非法、题目与试卷不匹配、伪造 attemptId。
- [x] `/settings/review` 显示待处理总数与全局队列、各卷待处理数量；`/settings/review/[slug]` 的纠错反馈 tab 与单题页显示反馈详情。
- [x] 在单题页保存修正：写回 JSON → 校验 → seed → commit 流程不变；成功后该题 pending 反馈标为 `resolved` 并写入处理说明，页面复核后待处理数下降。
- [x] 校验失败时 JSON 回滚且反馈保持 `pending`。
- [x] 「标记无需修改」可填写说明并归档，可重新打开回到 `pending`。
- [x] `npx prisma db push`、`npx tsc --noEmit`、`npm run build` 通过；清理做题记录不删除反馈。
