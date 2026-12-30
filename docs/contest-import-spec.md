# 信息素养大赛题库导入规范

> 状态：**已生效（2026-12-30）**。覆盖真题（real）、刷题集（drill）与模拟卷（mock）三类题库。
> 工具：`scripts/import_contest.py`（候选解析/归一化）、`scripts/validate_contest.py`（独立校验）、`prisma/seed.ts`（幂等入库）。
> 入口方案见 [contest-practice-design.md](contest-practice-design.md)。

## 1. 输入边界

- 只接收可核对的原始资料或已人工确认的结构化 JSON；不编造题目、答案、解析；缺失题目标记 `incomplete`，不得改成 `complete`。
- 不删除 `dropped`、`warnings` 来制造通过结果。
- 官方资料（赛项说明、样题解读、视频）不进入题库导入链路，只作为资料/视频查看入口（见 `data/contest/materials.json`、`data/contest/videos.json`）。
- 三类题库共用 `Paper / PaperQuestion / Question / Attempt` 模型，通过 `paperKind` 区分；`tags` 打在整套 `Paper` 上，用于后续分类筛选，不需要重新导入。

## 2. 输出目录

```text
data/contest/papers/<slug>.json    # 真题，paperKind = real
data/contest/drill/<slug>.json     # 刷题集，paperKind = drill
data/contest/mock/<slug>.json      # 模拟卷，paperKind = mock
data/media/<slug>/                 # 题图，按 slug 分目录（三类共用）
```

候选产物统一先写入 `.import/contest/`，校验与人工校对通过后再提升到 `data/`。

## 3. JSON 契约

```json
{
  "paper": {
    "slug": "contest-mock-primary-high-2026",
    "moduleCode": "contest",
    "paperKind": "mock",
    "tags": ["模拟卷", "小学高年级组", "2026年", "图形化"],
    "boardCode": "cie",
    "subjectCode": "scratch",
    "level": 0,
    "year": 2026,
    "month": 0,
    "groupCode": "primary-high",
    "roundCode": "",
    "setCode": "1",
    "title": "2026 信息素养大赛 小学高年级组 模拟卷（图形化·第一套）",
    "durationMin": 120,
    "totalScore": 100
  },
  "questions": []
}
```

- `paperKind`：`real` / `drill` / `mock`，必须与所在目录一致（`papers/ → real`、`drill/ → drill`、`mock/ → mock`）。现有真题缺省时按 `real` 处理。
- `tags`：字符串数组，元素去空白后非空、不可重复（校验器对重复/空值报错）。**`drill` 与 `mock` 必须提供非空 `tags`**；`real` 可留空。
  - 刷题集由导入时 `--tags` 提供，例如 `图形化,算法初步,专项`。
  - 模拟卷自动带入基础标签「模拟卷」、组别中文名、年份，并允许追加自定义标签。
- `groupCode`：`primary-low` / `primary-high` / `junior`。
  - `real`、`mock` 必须提供合法 `groupCode`。
  - `drill` 可不填（不强制分类），若填写必须合法。
- `roundCode`：`preliminary` / `semifinal` / `final`。
  - `real` 必须提供；`mock`、`drill` 可留空，若填写必须合法。
- `year`：`real` / `mock` 必须为正整数；`drill` 可为 `0` 或省略（入库为 0）。
- `slug`：小写字母、数字与连字符组成的全局唯一标识，建议规则：
  - 真题：`contest-algo-<group>-<round>-<year>[-<set>]`
  - 模拟卷：`contest-mock-<group>-<year>[-<set>]`
  - 刷题集：`contest-drill-<name>`（通过 `--slug` 指定最稳）
- 题目结构与考级一致：`no / type / score / difficulty / stem / stemHtml / images / options / analysis / analysisHtml`；题图引用必须在 `data/media/<slug>/` 下存在（候选阶段在 `.import/contest/media/<slug>/`）。
- `stemHtml` / `analysisHtml` 仅允许 `p / pre / img / br`，由校验器检查。

## 4. 导入与校验命令

```bash
# 模拟卷：原始文件 -> 候选目录（自动校验）
python3 scripts/import_contest.py "<模拟卷文件>" --kind mock \
  --group primary-high --year 2026 --set 1 \
  --tags "图形化,算法初步" --out .import/contest

# 刷题集：JSON 候选（必须带 --tags）
python3 scripts/import_contest.py .import/drill-src.json --kind drill \
  --slug contest-drill-graphics-algo --tags "图形化,算法初步,专项" \
  --media data/media/<源 slug> --out .import/contest

# 独立校验
python3 scripts/validate_contest.py --data .import/contest
python3 scripts/validate_contest.py --data data/contest
python3 scripts/validate_contest.py --data data/contest/papers
```

- `import_contest.py` 当前支持结构化 JSON 与 MHTML（复用 `import_exam.py`）；docx / PDF / 二进制 doc 分支等拿到实际样本后扩展。
- 提升到 `data/contest/{papers,drill,mock}/` 与 `data/media/<slug>/` 后，执行 `npm run db:seed`（前置自动跑 `validate:data`）。
- `npm run validate:data` = 考级校验 + 信息素养校验（`papers/drill/mock` 全量）。

## 5. 验收流程（每次接入新题）

1. 候选产物写入 `.import/contest/`，自动校验通过。
2. 独立校验通过：`python3 scripts/validate_contest.py --data .import/contest`。
3. 人工校对题目、答案、解析、题图与 `tags`。
4. 提升到 `data/contest/<kind>/` 与 `data/media/<slug>/`，确认 `validate:data` 通过。
5. 执行 `npm run db:seed`，确认现有信息素养真题、刷题集与 9 套考级卷数据不变。
6. 页面走查：`/contest` 入口分组、对应列表页、答题模式（刷题 practice / 模拟 exam）、结果页与错题本。
7. `npm run build` 通过。

## 6. 现有真题情况（2024/2025）

### 6.1 2024 复赛（四套，已入库）

- 小低组复赛两套：每套 6 道编程题，含舞台图 / 参考程序 / 解析（第一套由两份同卷资料合并：题干与参考程序取「图形化编程挑战赛小低组复赛」，解析文本取「2024小低组复赛真题」）。
- 小高组复赛第一套：6 道编程题，含图示与部分参考答案；第二套：5 道编程题（资料缺第 6 题，标 `incomplete`），含参考答案截图。
- 2024 原卷满分 100 分且未标注每题分值，题库统一按每题 20 分人工评分，在文档中注明。
- 同组同赛程同年度多套卷用 `setCode` 区分，第二套 slug 加 `-2` 后缀。

### 6.2 2025 真题情况

- 2025 小高组初赛：docx 文本 + 内嵌图片，含完整参考答案 → 已解析入库（`complete`）。
- 2025 小高组复赛 / 小低组复赛：docx 文本 + 内嵌图片；选择题无答案 → 已入库并标 `incomplete`，无答案客观题不计分，结果页显示「未提供答案」；编程题按每题 20 分人工评分。
- 2025 小低组初赛：docx 仅为 6 张整页扫描图片，无文本层且无答案 → 暂未入库，待提供带文本层原始文件或人工校对版。

### 6.3 2023 真题情况

- 2023 小高组复赛：docx 文本 + 内嵌图片，6 道编程题，其中 4 题含参考程序；按每题 20 分人工评分（合计 120），已修正原文明显 OCR 错字。
- 2023 小低组初赛：docx 仅为 18 张整页扫描图，40 道单选题，题面/选项/答案均在图中；已按题号自动裁切为 40 张整题图片（去除页脚与空白），答案由原卷「答案：X」识别，每题 2 分，共 80 分。因题面依赖积木截图，未转写为文字，选项文本统一标注「见题图」。

### 6.4 刷题集情况（2024 复赛集训题目）

- 来源不详的 docx 集训题，按 9 个章节拆为 9 套 `paperKind = drill` 刷题集，共 58 道编程题、81 张题图。
- 整体标签：`图形化 / 集训 / 复赛 / 专项 / 来源不详 / <章节主题>`；`source = adapted`。
- 原卷未提供参考答案，`analysis` 留空；题目以 `/practice/[slug]?mode=practice` 练习模式使用。

## 7. 待确认

- 模拟卷 / 专项卷的实际原始格式（docx / PDF / MHTML 等），拿到样本后扩展导入解析分支。
- 官方样题是否可公开作为题库使用。
- 是否先只接图形化（Scratch），Python / C++ 后续再评估。
