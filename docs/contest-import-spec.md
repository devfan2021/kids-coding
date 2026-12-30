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

## 5. 待确认

- 真题原文格式（MHTML / PDF / 图片）。
- 官方样题是否可公开作为题库使用。
- 是否先只接图形化（Scratch），Python / C++ 后续再评估。
