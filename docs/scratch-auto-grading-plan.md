# Scratch 编程题「自动评分 + 建议评分 + 人工确认」实施方案

> 状态：已实施（第一阶段）
> 关联文档：[scratch-coding-draft-plan.md](scratch-coding-draft-plan.md)、[optimization-backlog.md](optimization-backlog.md)
> 范围：提交 `.sb3` 快照 → 静态积木检查 → 建议评分 → 人工确认并写入成绩

## 1. 边界

- 不做运行态动态测试（列为优化清单 OPT-002）。
- 不修改考试原卷内容与题库 JSON；检查规则来自题干/评分标准中明确要求的积木与资源。
- 自动检查分数只作为「建议评分」，最终必须人工确认；允许用户修正分数。
- 提交快照与草稿分离：草稿仍按「用户 + 题目」一份，提交按 `attemptId + questionId` 保留每次快照。

## 2. 数据模型

- 新增 `ScratchSubmission`：`id / userId / attemptId / questionId / storageKey / sizeBytes / sha256 / autoScore / suggestedScore / maxScore / checksJson / createdAt`。
- 快照文件保存到 `.uploads/scratch-submissions/<userId>/<attemptId>/<questionId>-<submissionId>.sb3`，通过带归属校验的路由下载。
- 人工确认分数复用现有 `AttemptAnswer.manualScore` 与 `saveCodingScoreAction`；结果页总分联动更新。

## 3. 检查规则与评分

- `lib/domain/sb3.ts`：解析 `.sb3` zip 中的 `project.json`。
- `lib/domain/scratch-grading.ts`：抽取角色、背景、造型、声音、变量、列表、广播、积木 opcode 与脚本数量，按规则逐项判定。
- `config/scratch-grading.ts`：每题检查规则与分值（各题合计等于该题分值），未配置题走通用兜底规则。
- `autoScore` 为通过检查项分值之和；`suggestedScore` 为建议评分（当前等于自动分，预留后续调节空间）。

## 4. 流程

1. 用户从答题页或结果页进入 `/lab`，带着当前 `attemptId`。
2. 点击「提交评分」：前端通过 iframe 桥接导出当前 `.sb3`，`POST /api/scratch/submissions/[questionId]?attemptId=...`。
3. 服务端校验作答归属、题目为编程题、大小/zip/`project.json`，保存快照并计算检查项与建议分。
4. 弹层展示检查项与建议分，用户可拖动滑块调整，点击「确认分数」调用现有 server action 记录人工分。
5. 结果页展示最近一次提交的自动检查建议与逐项依据，`CodingScoreForm` 预填建议分，可修改后确认/更新。

## 5. 已知限制

- 静态检查只能判断「是否具备相关角色/造型/积木」，无法保证脚本逻辑或运行结果正确，因此必须人工确认。
- 仅检查积木 opcode 存在性，不解析具体参数（如具体数值、文本、积木连接顺序）；不要将其视为严格自动判分。
- 修改 `scratch-gui` 或升级版本时，提交导出仍依赖现有 iframe 桥接回归测试。
