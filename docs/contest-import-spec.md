# 信息素养大赛题库导入规范（占位）

> 状态：**占位契约**。信息素养真题原文格式尚未提供，当前不解析任何文档；待拿到真题样本后再补全本规范与 `scripts/import_contest.py` / `scripts/validate_contest.py`。

## 1. 输入边界

- 只接收官方发布的真题原文；来源、年份、组别、赛程必须可核对。
- 不编造题目、答案、解析；缺失题目标记 `incomplete`，不得改成 `complete`。
- 官方资料（赛项说明、样题、视频）不进入题库导入链路，只作为资料/视频查看入口（见 `data/contest/materials.json`、`data/contest/videos.json`）。

## 2. 输出目录

```text
data/contest/papers/<slug>.json    # 信息素养题库 JSON（独立于 data/papers）
data/media/<slug>/                 # 题图，按 slug 分目录（与考级共用媒体路由）
```

## 3. JSON 契约（草案）

```json
{
  "paper": {
    "slug": "contest-algo-<group>-<round>-<year>",
    "moduleCode": "contest",
    "boardCode": "cie",
    "subjectCode": "scratch",
    "level": 0,
    "year": 2026,
    "month": 0,
    "groupCode": "primary-low",
    "roundCode": "preliminary",
    "title": "…",
    "durationMin": 90,
    "totalScore": 100
  },
  "questions": []
}
```

- `groupCode`：`primary-low` / `primary-high` / `junior`
- `roundCode`：`preliminary` / `semifinal` / `final`
- 题目结构与考级一致：`no / type / score / difficulty / stem / stemHtml / images / options / analysis / analysisHtml`

## 4. 验收流程（接入时执行）

1. 连续解析两次，产物一致。
2. 独立校验通过（`python3 scripts/validate_contest.py --data data/contest/papers`）。
3. 人工校对题目、答案、解析、题图。
4. 提升到 `data/contest/papers/` 后执行 `npm run db:seed`。
5. 确认考级 9 卷不受影响，`npm run build` 通过。

## 5. 真题实际情况（2026-12-30 补充）

### 5.1 2024 复赛（四套，已入库）

- 小低组复赛两套：每套 6 道编程题，含舞台图 / 参考程序 / 解析（第一套由两份同卷资料合并：题干与参考程序取「图形化编程挑战赛小低组复赛」，解析文本取「2024小低组复赛真题」）。
- 小高组复赛第一套：6 道编程题，含图示与部分参考答案；第二套：5 道编程题（资料缺第 6 题，标 `incomplete`），含参考答案截图。
- 2024 原卷满分 100 分且未标注每题分值，题库统一按每题 20 分人工评分，在文档中注明。
- 同组同赛程同年度多套卷用 `setCode` 区分，第二套 slug 加 `-2` 后缀。

### 5.2 2025 真题实际情况

- 2025 小高组初赛：docx 文本 + 内嵌图片，含完整参考答案 → 已解析入库（`complete`）。
- 2025 小高组复赛 / 小低组复赛：docx 文本 + 内嵌图片；选择题无答案 → 已入库并标 `incomplete`，无答案客观题不计分，结果页显示「未提供答案」；编程题按每题 20 分人工评分。
- 2025 小低组初赛：docx 仅为 6 张整页扫描图片，无文本层且无答案 → 暂未入库，待提供带文本层原始文件或人工校对版。
- 解析脚本：`scripts/import_contest.py` 当前仍为占位说明；本轮 2024/2025 docx 采用临时结构化解析后产出 JSON，待更多样本稳定后沉淀为正式解析器。

## 6. 待确认

- 真题原文格式（后续考期）。
- 官方样题是否可公开作为题库使用。
- 是否先只接图形化（Scratch），Python / C++ 后续再评估。
