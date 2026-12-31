# 信息素养大赛 · 练习入口规划（刷题 / 模拟题）

> 状态：已实现（2026-12-30），模拟卷与专项卷待上传后按本契约解析入库
> 日期：2026-12-30
> 范围：在现有信息素养大赛模块内新增「刷题」统一入口与「模拟题」入口，复用现有题库、答题、判分与复盘链路。
> 关联文档：[contest-module-design.md](contest-module-design.md)、[contest-import-spec.md](contest-import-spec.md)

---

## 1. 背景与目标

信息素养大赛设计时只有 7 套真实真题，数量偏少（2026-12-31 状态：已入库 9 套真题 + 9 套刷题集 + 5 套 2026 小高组挑战题模拟卷）。后续补充两类练习内容：

- **模拟卷**：会像真题一样上传原始文件，由解析器解析为结构化 JSON；整卷计时、交卷评分。
- **专项训练题**：题目数量、题型和题量都不固定，初期很难给出稳定分类；先统一放进「刷题」入口，等练习集多了再细分。

目标：

1. 首页入口保持精简，不因为新增内容而变成一堆分类卡片。
2. 三类练习职责清晰：**真题练习**（原卷）、**刷题**（专项/杂项练习集）、**模拟题**（整卷模拟）。
3. 不改判分、答题、结果、错题本、收藏、在线编程逻辑，全部复用现有 `Paper + PaperQuestion + Attempt` 模型。
4. 模拟卷沿用真题解析/校验/入库链路，仅通过 `paperKind` 与目录区分。
5. 刷题集不预设分类维度，但每套练习集入库时必须整体打 `tags` 标签并持久化；后续新增分类/筛选直接读标签，不需要重新解析或重新导入原始文件。

---

## 2. 入口规划

信息素养首页 `/contest` 分为两组：

```
信息素养大赛 /contest
├── 刷题（练习入口，置顶）
│   ├── 真题练习  /contest/papers   现有，只展示真实真题
│   ├── 刷题      /contest/drill    新增，平铺展示所有专项/杂项练习集，不分类
│   └── 模拟题    /contest/mock     新增，整卷模拟，按组别/年度筛选
│
└── 赛事资料（精简保留）
    ├── 赛事说明      /contest/intro
    ├── 规则解读视频  /contest/videos
    └── 官方文件      /contest/materials
```

### 2.1 三个练习入口职责

| 入口 | 定位 | 数据来源 | 答题模式 | 筛选维度 |
|---|---|---|---|---|
| 真题练习 | 真实原卷，题少而精 | `data/contest/papers/*.json` | 整卷计时、交卷评分 | 组别 × 年度 × 赛程 |
| 刷题 | 专项训练/杂项练习集，题量不固定，不强制分类 | `data/contest/drill/*.json` | 练习模式，即时判分看解析 | 初期不筛选，平铺列表；每套已整体打 `tags`，后续按标签细分 |
| 模拟题 | 模拟卷，结构接近真题 | `data/contest/mock/*.json` | 整卷计时、交卷评分 | 组别 × 年度（套别） |

### 2.2 首页展示

- `config/modules.ts` 的 `menu` 顺序调整：真题练习 → 刷题 → 模拟题 → 赛事说明 → 规则解读视频 → 官方文件。
- `/contest` 按 `kind === "practice"` / `kind === "content"` 分成「刷题」与「赛事资料」两组渲染，避免 6 张卡片混在一起没有主次。
- 资料入口继续精简，不再增加赛事资料类入口。

---

## 3. 路由与页面

| 路由 | 说明 |
|---|---|
| `/contest` | 信息素养首页，刷题组 + 赛事资料组 |
| `/contest/papers` | 真题练习列表，保持现状，仅展示 `paperKind = real` |
| `/contest/drill` | 刷题列表，平铺展示 `paperKind = drill` 的练习集 |
| `/contest/mock` | 模拟题列表，展示 `paperKind = mock` 的模拟卷；替换当前“重定向到官方文件”的占位逻辑 |
| `/practice/[slug]` | 复用现有答题页：刷题传 `?mode=practice`，模拟题走默认整卷 `exam` 模式 |
| `/result/[id]`、`/wrong`、`/favorites`、`/lab` | 完全复用，无需按模块分叉 |

### 3.1 刷题列表页

- 平铺列表，不做分类筛选，不强制每套属于某个知识点。
- 每张卡片展示：标题、题量、可选组别标签、整体 `tags` 标签（仅展示不筛选）、进行中/最高分/最近结果、进入或继续练习按钮。
- 点击进入 `/practice/[slug]?mode=practice`，即时判分看解析；允许中途退出，已有续答机制。
- 题目数量不固定，不要求固定总分、时长、赛程；JSON 中的 `durationMin` 可给一个宽松默认值。

### 3.2 模拟题列表页

- 卡片样式参考真题列表，但年份徽标显示「模拟」而非「真题」。
- 按组别、年度筛选；同组同年度多套时沿用 `setCode`（如第 1 套/第 2 套）。
- 点击进入 `/practice/[slug]` 整卷模式，计时、交卷、结果、错题本流程与真题一致。
- 模拟卷的图片与真题一样存放在 `data/media/<slug>/`，不需要单独媒体路由。

---

## 4. 数据模型与文件目录

### 4.1 Paper 增加 `paperKind` 与整体 `tags`

```prisma
paperKind String @default("real") // real | drill | mock
tags      String @default("[]")   // 整套练习集的整体标签，JSON 字符串数组
```

- 现有全部试卷自动为 `real`，不需要重导。
- 模拟卷 `mock`、刷题集 `drill` 与真实卷共用同一张 `Paper` 表、同一套 `PaperQuestion` 与 `Attempt`。
- 同一道 `Question` 可以通过 `PaperQuestion` 出现在多套卷/练习集里，无需重复维护题目；错题本和收藏按题维护。
- **唯一约束**：现有复合唯一约束包含 `year/month/groupCode/roundCode/setCode`，刷题集没有这些固定维度，多个刷题集容易冲突。由于 `Paper.id` 本身就是全局唯一 slug，且 seed 按 id 幂等 upsert，建议移除该复合唯一约束，保留 `@@index([moduleCode, paperKind])`。
- **整体标签（重点）**：
  - `tags` 打在整套 `Paper` 上（不是逐题标签），保存为 JSON 字符串数组，例如 `["图形化", "算法初步", "专项"]`。
  - 初期不建立固定分类枚举，也不做前端分类筛选；标签作为自由文本先落库，由添加/上传时统一填写。
  - 新增的刷题集 JSON 必须带非空 `paper.tags`；模拟卷解析时自动带入基础标签（如「模拟卷」、组别、年份），并允许补充自定义标签；校验器负责检查类型、去重与空值。
  - 后续要细分刷题/模拟卷时，只需在页面和仓储层增加按 `tags` 过滤或映射成分类，不需要重新解析文档或重新导入题库。
  - 现有真题已具备组别 / 年度 / 赛程结构，`tags` 可留空，不影响现有功能。

### 4.2 目录结构

```
data/contest/
  papers/      # 真题 JSON（2026-12-31 已有 9 套）
  drill/       # 刷题集 JSON（新增，题量不固定，平铺导入）
  mock/        # 模拟卷 JSON（新增，结构同真题）
  content/     # intro.md
  materials.json / materials/
  videos.json / videos/
data/media/<slug>/   # 题图共用
```

### 4.3 导入与校验链路

- **模拟卷**：沿用 `import_contest.py` / `validate_contest.py` 的真题解析与校验链路，增加 `--kind mock` 与输出目录选择；产物写到 `data/contest/mock/`，JSON 内写 `paper.paperKind = "mock"`。
- **刷题集**：同样使用 `Paper` JSON 契约写入 `data/contest/drill/`，`paperKind = "drill"`，题量、分值、时长可灵活设置（无固定总分要求）；后续如有原始文档，也可复用解析器。
- `prisma/seed.ts` 分别扫描 `papers/`、`drill/`、`mock/` 三个目录，按 `paperKind` 入库；`validate:data` 一并校验，避免新增目录绕过校验门禁。
- 现有真题目录与导入逻辑不受影响。

---

## 5. 实施步骤

1. 设计评审通过本文件。
2. 数据模型：`Paper` 增加 `paperKind` 与整体 `tags`，调整索引/唯一约束；seed 扫描三个目录并解析 `tags`；领域类型、仓储过滤条件补 `paperKind`。
3. 配置与首页：`config/modules.ts` 增加「刷题」「模拟题」入口；`/contest` 按刷题组/资料组分开展示。
4. 页面：新增 `/contest/drill` 平铺列表；恢复 `/contest/mock` 为模拟题列表；`/contest/papers` 只查 `real`；卡片可展示整体标签但不做筛选。
5. 导入与校验：`import_contest.py` / `validate_contest.py` 支持 `paperKind`、`tags` 校验与目录参数；刷题集缺标签时报错；补 fixture 校验。
6. 验证：`npm run build`、`npm run db:seed`、`npm run validate:data`；确认现有信息素养真题、刷题集、9 套考级卷、答题闭环不受影响。

---

## 6. 决策记录

| 编号 | 决策 | 理由 |
|---|---|---|
| P1 | 专项训练不单独叫「专项训练」，统一入口叫「刷题」 | 初期题量少、分类不稳定，先平铺；等练习集多了再细分 |
| P2 | 不在 `Paper` 上预设固定分类枚举，但每套练习集必须整体打 `tags` 并入库 | 初期分类不稳定，先用自由标签沉淀；后续细分直接按标签筛选，无需重新导入原件 |
| P3 | 模拟题单独入口，但复用真题解析链路与整卷模式 | 模拟卷上传后与真题结构一致，仅以 `paperKind` 区分 |
| P4 | 刷题走 `practice` 模式，模拟题/真题走整卷模式 | 刷题适合即时反馈，模拟题需要计时交卷 |
| P5 | 复用 `Paper` / `PaperQuestion` / `Attempt`，不新建表 | 判分、结果、错题本、收藏、/lab 零改动 |
| P6 | 首页按「刷题 / 赛事资料」两组展示 | 新增入口后仍保持主次，不让资料入口分散练题注意力 |

---

## 7. 验收标准

- [ ] `/contest` 显示「刷题」组：真题练习 / 刷题 / 模拟题；「赛事资料」组保持 3 个入口。
- [ ] `/contest/papers` 只展示真题；`/contest/drill` 平铺展示刷题集（无分类筛选）；`/contest/mock` 展示模拟卷。
- [ ] 刷题集题量可不固定，进入 `/practice/[slug]?mode=practice` 即时判分并可继续练习。
- [ ] 刷题集/模拟卷 JSON 写入非空 `paper.tags`，seed 入库后保留在 `Paper.tags`，后续可直接基于标签做分类，无需重新导入。
- [ ] 模拟卷解析后写入 `data/contest/mock/`，`paperKind = mock`；进入整卷模式、计时与交卷正常。
- [ ] 现有信息素养真题、刷题集、9 套考级卷数据与答题/结果/错题/收藏/`/lab` 行为不变。
- [ ] `validate:data`、`db:seed`、`npm run build` 通过。
- [ ] `/contest/syllabus` 仍跳转 `/contest/intro`。

---

## 8. 实现记录（2026-12-30）

- 数据模型：`Paper` 新增 `paperKind`（默认 `real`）与 `tags`（JSON 字符串数组，默认 `[]`）；移除不适合刷题集的复合唯一约束，保留 `id` 主键与 `(moduleCode, paperKind)` 索引。
- 入库：`prisma/seed.ts` 分别扫描 `data/contest/papers`、`data/contest/drill`、`data/contest/mock`，将 `paperKind/tags` 持久化；现有真题自动归为 `real`（当前 9 套）。
- 入口：`config/modules.ts` 与 `/contest` 首页分为「刷题」（真题练习 / 刷题 / 模拟题）与「赛事资料」（赛事说明 / 规则解读视频 / 官方文件）两组。
- 页面：新增 `/contest/drill` 平铺列表；恢复 `/contest/mock` 为模拟题列表（组别 × 年度筛选）；`/contest/papers` 仅查询 `paperKind = real`；三个入口统一复用 `/practice/[slug]`，刷题走 `?mode=practice`。
- 校验：`scripts/validate_contest.py` 支持扫描 `papers/drill/mock` 三目录，校验 `paperKind`、`tags`（非空/类型/去重）、组别/赛程、题号与题图引用；`npm run validate:data` 同时校验考级与信息素养题库。
- 导入：`scripts/import_contest.py` 支持 `--kind`、`--tags`、元信息覆盖与 `--out` 候选目录；JSON 直接归一化，MHTML 复用 `import_exam.py` 解析；docx/PDF 分支待实际样本补充。
- 测试：临时模拟/专项 JSON 入库后验证 `/contest`、`/contest/drill`、`/contest/mock`、`/contest/papers` 与 `/practice/[slug]?mode=practice` 均 200，真题列表不混入模拟/专项卷；验证后已清理临时数据。

### 8.1 2024 复赛集训题目入库（2026-12-30）

- 来源：用户上传《24年全国青少年信息素养大赛复赛集训题目图形化Word版》，来源不详，按专项训练归档；`source = adapted`，整体标签含「来源不详」。
- 按原文档 9 个章节拆为 9 套刷题集，共 58 道编程题、81 张题图，写入 `data/contest/drill/` 与 `data/media/contest-drill-2024-semifinal-*`。
- 每套题目标签：`图形化 / 集训 / 复赛 / 专项 / 来源不详 / <章节主题>`；原卷未提供参考答案，`analysis` 留空。
- 刷题入口 `/contest/drill` 平铺展示 9 套，进入 `/practice/[slug]?mode=practice` 即时练习。

### 8.2 2026 挑战题模拟卷入库（2026-12-31）

- 来源：用户上传 5 份《全国青少年信息素养大赛图形化编程（挑战题模拟一至五卷）》，原文档未标注年份与组别，按 2026 年小学高年级组模拟卷归档，`source = adapted`，标签含「模拟卷 / 挑战题 / 小学高年级组 / 2026年 / 图形化 / 来源不详」。
- 入库：写入 `data/contest/mock/`，共 5 套 65 题（模拟一、二卷各 10 题，模拟三至五卷各 15 题），每题 5 分，总分分别为 50 / 75 分；题图 168 张写入 `data/media/contest-mock-primary-high-2026*`。
- 校验：解析前核对通过（无重复来源），连续生成两次结果一致；`validate_contest.py` 23 套通过；`db:seed` 入库成功；`npm run build` 通过，`/contest/mock` 与模拟卷答题页走查 200。
