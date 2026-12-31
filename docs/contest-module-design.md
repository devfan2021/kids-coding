# 多模块化升级设计文档 · 信息素养大赛

> 状态：已实现（2026-12-31 按当前代码与数据复核；真题/刷题/资料/视频入库情况见 §12–§13）
> 日期：2026-12-30（2026-12-30 补充：官方资料查看入口与「最新年份为准」口径）
> 范围：新增顶层「模块」维度，接入「信息素养大赛」，并把考级与信息素养两条导入链路彻底分离；为信息素养模块规划栏目菜单与配套资料。
> 关联文档：[plan.md](plan.md)、[exam-import-spec.md](exam-import-spec.md)、[AGENTS.md](../AGENTS.md)

> **2026-12-30 实现调整（栏目收敛）**：站点定位为自用刷题复习，信息素养首页只保留 4 个入口：真题练习 / 赛事说明 / 规则解读视频 / 官方文件。
> - 赛事说明与考试大纲合并为「赛事说明」（`data/contest/content/intro.md`），原 `syllabus.md` 已删除；`/contest/syllabus` 保留路由并重定向到 `/contest/intro`。
> - 「赛事视频」更名为「规则解读视频」，「官方资料」更名为「官方文件」。
> - 「模拟题」入口曾下线；2026-12-30 起按 [contest-practice-design.md](contest-practice-design.md) 恢复为独立练习入口，与「真题练习」「刷题」一起归入首页「刷题」组。

---

## 1. 背景与目标

当前站点只有「考级」一条主线：`主办方 × 科目 × 等级 × 考期`，数据模型、导入解析器、首页与列表页都围绕「等级」这一维写死（`Paper.level` 为 `Int`、唯一约束含 `level`、解析器硬编码 `boardCode="cie"` 与「X级」正则）。

接下来要增加一个大模块「信息素养大赛」，本次只做图形化，对应「算法应用主题赛」。它的结构与考级不同：

| 维度 | 考级（现有） | 信息素养大赛（新增） |
|---|---|---|
| 顶层分类 | 主办方（电子学会 / CCF） | 主题赛（算法应用主题赛） |
| 科目载体 | scratch / python / cpp / robot | 图形化（复用 scratch 载体） |
| 分组 | 等级 1–8（数字） | 组别（小学低 / 小学高 / 初中，待真题确认） |
| 卷划分 | 年 + 月 | **组别 × 年度 × 赛程（初赛 / 复赛 / 决赛）** |
| 配套内容 | 无 | 赛事介绍、介绍视频、考试大纲、官方资料（PDF 查看入口） |

因此本次不是「加一行配置」，而是一次**结构性升级**：把「模块」提为唯一顶层入口，考级降级为其中一个模块，信息素养为第二个模块；同时给后续模块（如蓝桥杯、NOC 等）留出扩展位。

### 1.1 明确边界（本次不做）

- **不做用户数据迁移**：`Attempt / AttemptAnswer / Favorite / ScratchDraft / PythonDraft / Submission` 等做题与草稿数据一律不迁移、不保留。当前站点仍在规划测试期、仅自用，这些数据可丢弃。
- **题库要保留**：`data/papers/*.json` 现有 9 卷不改动，seed 幂等重导即可，不重新跑 Word 解析。
- **不做多用户**（延续硬约束 8）。
- **官方资料不解析正文**：赛项说明、样题、初赛说明等官方材料只作为 PDF 文件提供查看/下载入口，不抽取、不改写成题库或 Markdown。
- **年份口径以最新年份为准**：资料按年份归档，最新年份置顶并作为当前口径；其他年份标记为「历史资料」，仅作参考。
- 信息素养的真题原文设计时尚未提供，本次先搭好**模块骨架 + 栏目菜单 + 独立导入链路占位**；（2026-12-31 状态）真题已按 [contest-practice-design.md](contest-practice-design.md) 入库 9 套 + 刷题集 9 套，模拟卷暂为空，详见 §13。

---

## 2. 模块模型

### 2.1 概念

```
模块 Module（顶层入口，低频扩展）
  ├─ exam    考级（原「等级考试」，含 电子学会 / CCF 两个主办方）
  ├─ contest 信息素养大赛（本次新增，含「算法应用主题赛」等主题赛）
  └─ ...     未来模块（蓝桥杯 / NOC / …）
```

每个模块拥有独立的**分类维度**、**栏目菜单**与**导入链路**，但共用同一套题目 / 作答 / 判分 / 错题 / 收藏 / 在线编程数据模型与页面。

### 2.2 配置（`config/exams.ts` 演进为 `config/modules.ts`）

新增模块配置，考级模块引用现有 `BOARDS`，信息素养模块引入主题赛 / 组别 / 赛程 / 年度。字段命名与结构（草案）：

```ts
export type ModuleCode = "exam" | "contest";

export interface ModuleConfig {
  code: ModuleCode;
  name: string;      // 等级考试 | 信息素养大赛
  short: string;     // 考级 | 信息素养
  /** 真题筛选维度（决定列表页过滤器渲染） */
  filters: string[]; // 考级: ["board","subject","level"]；信息素养: ["group","year","round"]
  /** 栏目菜单（模块首页导航） */
  menu: ModuleMenuItem[];
}

export interface ModuleMenuItem {
  code: string;      // intro | videos | syllabus | materials | papers
  name: string;      // 赛事介绍 | 赛事视频 | 考试大纲 | 官方资料 | 真题练习 | 模拟题
  path: string;      // /contest/intro 等
  kind: "practice" | "content"; // 练习入口 | 内容页
}
```

- 考级维度仍由 `BOARDS`（`config/exams.ts`）承载，本次**只做模块壳，不改考级分类逻辑**。
- 信息素养维度新增 `CONTEST_GROUPS`（组别）、`CONTEST_ROUNDS`（赛程）两组常量；年度用 `year` 字段承载。**组别 / 赛程具体取值待真题确认后填入**，先以占位值建模（见 §7）。

---

## 3. 栏目菜单规划（信息素养大赛）

信息素养模块的首页不再是纯「选维度刷题」，而是「了解赛事 + 备战练习」一体。栏目分两类：**内容类**（介绍/视频/大纲）与**练习类**（真题）。

```
信息素养大赛 /contest
├── 模块首页（赛事概览 + 栏目导航）
│
├── 了解赛事（内容类）
│   ├── 赛事介绍  /contest/intro      赛制、分组、赛程安排、评分标准
│   ├── 赛事视频  /contest/videos     介绍视频、真题讲解视频
│   ├── 考试大纲  /contest/syllabus   大纲、知识点清单、考察范围
│   └── 官方资料  /contest/materials  官方赛项说明、样题、初赛说明等 PDF 查看入口
│
└── 练习类
    ├── 真题练习 /contest/papers
    └── 模拟题   /contest/mock      模拟卷列表（2026 样题查看 + 已入库挑战题模拟卷）
         ├── 组别：小学低年级组 / 小学高年级组 / 初中组
         ├── 年度：2024 / 2025 / 2026（届次）
         └── 赛程：初赛 / 复赛 / 决赛
              └── 进入 /practice/[slug] 答题（复用现有）
```

### 3.1 各栏目职责

| 栏目 | 路由 | 内容来源 | 说明 |
|---|---|---|---|
| 赛事介绍 | `/contest/intro` | `data/contest/content/intro.md` | 赛制、分组、赛程、评分标准、报名信息 |
| 赛事视频 | `/contest/videos` | `data/contest/videos.json` | 视频列表（外链或本地文件），按类型分组 |
| 考试大纲 | `/contest/syllabus` | `data/contest/content/syllabus.md` | 大纲、知识点、考察范围 |
| 官方资料 | `/contest/materials` | `data/contest/materials.json` + `data/contest/materials/*.pdf` | 只提供 PDF 查看/下载入口，不解析正文；按年份排序，最新年份置顶，历史年份标注 |
| 真题练习 | `/contest/papers` | `data/contest/papers/*.json` | 组别 × 年度 × 赛程筛选后进入答题 |
| 模拟题 | `/contest/mock` | 2026 样题 PDF + `data/contest/mock/*.json` | 2026 样题查看入口 + 已入库模拟卷列表 |

### 3.2 配套资料数据来源（新增）

配套资料与题库一样**不硬编码在页面组件**，落在 `data/contest/` 下，页面运行时读取（`force-dynamic`），改文件即生效、不重新构建：

```
data/contest/
  content/
    intro.md        # 赛事介绍（Markdown）
    syllabus.md     # 考试大纲（Markdown）
  materials.json    # 官方资料清单（标题 / 年份 / 类型 / 文件 / 是否最新）
  materials/        # 官方资料 PDF 原件（不解析，仅查看/下载）
  videos.json       # 视频列表（结构化 JSON，本地视频与封面）
  videos/           # 赛事视频原件（mp4）与封面图（jpg），不解析内容
  papers/           # 信息素养题库 JSON（占位，后续接入）
```

- **介绍 / 大纲**：用 Markdown 文件，页面做轻量渲染。当前项目无 markdown 依赖，可选：① 引入 `react-markdown`（成熟、轻量）；② 复用现有 `htmlToBlocks` 思路把内容转 HTML 再渲染。推荐 ①，减少自研。
- **视频**：结构化 JSON 列表，每项含 `title / year / scene / category / file / cover / durationSec / description`。优先本地文件（`data/contest/videos/` 下的 mp4 + 封面 jpg），由 `/contest/videos/[file]` 支持 Range 流式播放；后续如需外链可增加 `url` 字段。分类字段 `intro | lecture | walkthrough`（介绍 / 讲解 / 规则解读）。视频只提供播放入口，不解析内容。
- **官方资料**：`materials.json` 描述每份 PDF 的 `title / year / type / file / pages / source / official / latest / description`；`materials/` 存原件。页面按 `year` 倒序展示，`latest: true` 的年份置顶并标记「最新」，其余标记「历史资料」并提示以最新年份为准。`/contest/materials/[file]` 仅做 PDF 流式查看（`Content-Disposition: inline`），不做文本抽取或解析。

> 说明：`data/contest/content/` 与 `videos.json` 属于「配套资料」，不是「题库事实来源」，因此不受硬约束 3 的 seed 幂等约束；但仍遵循「改文件即生效、不进数据库、不散落在组件」的原则。

---

## 4. 路由设计

| 路由 | 现在 | 升级后 |
|---|---|---|
| `/` | 考级选择页 | **模块总入口**：模块卡片 + 练习记录/错题本/收藏入口 |
| `/exam` | —（不存在） | 考级选择页（迁移现 `/` 的内容） |
| `/contest` | —（不存在） | 信息素养模块首页（概览 + 栏目导航） |
| `/contest/intro` | — | 赛事介绍 |
| `/contest/videos` | — | 赛事视频列表（按年份展示，最新年份置顶） |
| `/contest/videos/[file]` | — | 视频/封面流式读取（支持 Range，用于在线播放） |
| `/contest/syllabus` | — | 考试大纲 |
| `/contest/materials` | — | 官方资料列表（PDF 查看/下载入口，按年份归档） |
| `/contest/materials/[file]` | — | PDF 原件流式查看（inline，不解析内容） |
| `/contest/papers` | — | 真题列表（组别 × 年度 × 赛程） |
| `/contest/mock` | — | 模拟题入口（2026 样题查看 + 模拟卷列表） |
| `/papers?module=exam&board=&subject=&level=` | `/papers?board=&subject=&level=` | 考级卷列表（module 可省略，缺省 `exam`） |
| `/papers?module=contest&group=&year=&round=` | — | 信息素养卷列表（等价于 `/contest/papers` 的查询态） |
| `/practice/[slug]` `/result/[id]` `/lab` `/wrong` `/favorites` `/me` | 不变 | **不变**（题目 id 以 slug 为前缀，天然区分模块） |

兼容策略：

- `/papers` 不带 `module` 时缺省 `exam`，保证旧链接不 404。
- `/` 从「考级选择页」改为「模块总入口」，原考级内容迁到 `/exam`。
- `/contest/papers` 与 `/papers?module=contest` 同源，前者是后者的人性化别名（内部 redirect 或直接复用同一查询）。

---

## 5. 数据模型变更

### 5.1 字段

`Paper` 增加三个字段，考级卷取默认值不受影响：

```prisma
model Paper {
  // ...现有字段不变...
  moduleCode  String  @default("exam")   // exam | contest
  groupCode   String  @default("")       // 组别（信息素养用，考级为空）
  roundCode   String  @default("")       // 赛程（信息素养用，考级为空）
  setCode     String  @default("")       // 套别（同组同赛程多套时使用，如 1/2；考级为空）
  // ...
}
```

字段语义：

- `moduleCode`：模块归属，`exam` 或 `contest`。考级卷全部 `exam`。
- `subjectCode` 继续表达「编程载体」：信息素养的图形化主题赛复用 `scratch`，这样 `/lab` 的 Scratch 编辑器、判分、`codingEditorName()` 全都不改。
- `level`：考级含义不变；信息素养卷置 `0`（不使用等级）。
- `groupCode` / `roundCode`：承载信息素养的组别与赛程；`year` 承载年度（届次）；考级 `groupCode/roundCode` 恒空、`month` 恒 0。
- `setCode`：同组别、同赛程、同年度存在多套真题时区分（如 2024 复赛两套）；单套卷与考级卷恒空。
- 主题赛名称暂不进独立字段，由 `title` 与 slug 承载；待同模块出现第二个主题赛时再评估是否加 `themeCode`（见 §8 决策记录）。

### 5.2 唯一约束

现有：

```prisma
@@unique([boardCode, subjectCode, level, year, month])
```

升级为：

```prisma
@@unique([moduleCode, boardCode, subjectCode, level, year, month, groupCode, roundCode, setCode])
```

- 考级：`moduleCode="exam"`、`groupCode=""`、`roundCode=""`，与原约束等价。
- 信息素养：`level=0`、`month=0`，靠 `groupCode + roundCode + year + setCode` 区分同组别不同年度 / 赛程 / 套别的卷。

> 风险说明：SQLite 下 Prisma 修改唯一约束会重建表。本次已明确**不保留做题记录**，重建导致的 `Attempt* / Favorite / *Draft / *Submission` 数据丢失属可接受范围；`Question / Paper / PaperQuestion / QuestionOption`（题库本体）由 seed 幂等重导，不受影响。

### 5.3 查询与领域类型

- `PaperFilter` 增加 `moduleCode?`、`groupCode?`、`roundCode?`，`paperRepository.list()` 按模块分支过滤。
- `lib/domain/types.ts` 的 `PaperMeta / Paper / AttemptSummary` 增加 `moduleCode`（`groupCode/roundCode` 视展示需要决定是否透出到视图模型）。

---

## 6. 导入链路分离（核心）

考级与信息素养的解析、校验、入库**物理分离**，互不污染。信息素养真题后续单独提供，接入时不影响考级 9 卷。

### 6.1 目录结构

```
data/
  papers/              # 考级题库 JSON（现状不变）
  contest/
    papers/            # 信息素养题库 JSON（新增，独立目录）
    content/           # 配套资料：intro.md / syllabus.md
    videos.json        # 视频列表
  media/<slug>/        # 题图共用（slug 全局唯一，媒体路由无需改）
  validation/          # 机器校验报告
scripts/
  import_exam.py       # 考级解析器（现状不变）
  validate_exam.py     # 考级校验器（现状不变）
  import_contest.py    # 信息素养解析器（新增，占位）
  validate_contest.py  # 信息素养校验器（新增，占位）
  validate_common.py   # 两模块共用校验原语（HTML 白名单 / 图片 / 答案一致性，抽自 validate_exam.py）
```

### 6.2 seed 变更

`prisma/seed.ts` 从「只扫 `data/papers`」改为「扫 `data/papers`（module=exam）+ `data/contest/papers`（module=contest）」，写入时按 JSON 里的 `moduleCode` 落库。现有 9 卷 JSON 无需改，seed 默认其 `moduleCode` 为 `exam`。配套资料（`content/`、`videos.json`）不进 seed，由页面运行时直接读取。

### 6.3 信息素养导入契约

信息素养真题原文格式未定（可能是 MHTML / PDF / 图片），因此 `import_contest.py` 先留**契约占位**：待拿到真题样本后，参照 `docs/exam-import-spec.md` 的流程（候选解析 → 独立校验 → 人工校对 → 提升 data/ → seed），单独为信息素养写一份导入契约（暂定 `docs/contest-import-spec.md`），**不套用考级契约**。

---

## 7. 信息素养维度取值（待真题确认）

以下为占位建模，最终以官方真题为准：

| 维度 | 字段 | 占位取值 | 确认来源 |
|---|---|---|---|
| 主题赛 | （暂入 title/slug） | `algo`（算法应用主题赛） | 官方赛项列表 |
| 组别 | `groupCode` | `primary-low` / `primary-high` / `junior` | 官方分组公告 |
| 年度 | `year` | 2024 / 2025 / 2026（届次） | 官方赛届 |
| 赛程 | `roundCode` | `preliminary`（初赛）/ `semifinal`（复赛）/ `final`（决赛） | 官方赛程安排 |
| 载体 | `subjectCode` | `scratch`（图形化） | 已定 |

slug 草案：`contest-algo-<group>-<round>-<year>`（如 `contest-algo-primary-high-final-2025`），最终格式待真题确认。

---

## 8. 决策记录

| # | 决策 | 结论 | 理由 |
|---|---|---|---|
| D1 | 模块是否独立字段 | 是，`moduleCode` | 比「从 boardCode 推导模块」更显式，未来加模块不需维护映射 |
| D2 | 信息素养组别/赛程表达 | 新增 `groupCode/roundCode`，`level` 置 0 | 不扭曲「等级」语义，考级不受影响 |
| D3 | 年度维度 | 复用 `year`，`month` 置 0 | 大赛按届次分，无月度概念 |
| D4 | 主题赛是否独立字段 | 暂不，用 title/slug 承载 | 当前只有一个主题赛，避免提前抽象；出现第二个主题赛时再加 `themeCode` |
| D5 | 题图是否共用 `data/media` | 是 | slug 全局唯一，媒体路由零改动 |
| D6 | 导入链路是否物理分离 | 是，独立脚本 + 独立目录 | 考级与信息素养格式不同，防止互相回归 |
| D7 | 配套资料存储 | `data/contest/content/*.md` + `videos.json`，运行时读取 | 不进数据库、不散落在组件、改文件即生效 |
| D8 | 介绍/大纲渲染 | 引入 `react-markdown`（待定） | 减少自研 HTML 转块成本 |
| D9 | 用户数据迁移 | 不做，做题记录丢弃 | 站点测试期、单用户自用 |
| D10 | 题库迁移 | 保留，seed 幂等重导 | 9 卷 JSON 是唯一事实来源，无需重新解析 |
| D11 | 官方资料是否解析 | 否，只存 PDF 原件 + 元数据，提供查看/下载入口 | 官方材料以原文为准，解析成本高且易失真；用户明确只提供入口 |
| D12 | 资料年份口径 | 以最新年份为准，历史年份标记「历史资料」 | 避免旧年份样题/说明误导备考 |
| D13 | 第三方样题解读 | 允许收录但必须标注「非官方」 | 2026 样题和解读含备赛信息，但与官方文件区分 |
| D14 | 赛事视频承载 | 本地 mp4 + 封面存 `data/contest/videos/`，通过路由支持 Range 播放 | 自托管、无外链依赖，Pad 上可直接播放 |
| D15 | 2025 真题缺失答案处理 | 仍入库并标 `incomplete`；无答案客观题不计分，结果页显示「未提供答案」 | 用户确认先入库题目；不编造答案 |
| D16 | 同组同赛程多套真题 | 新增 `setCode` 字段并纳入唯一约束；slug 第二套加 `-2` 后缀，标题标明「第一套 / 第二套」 | 2024 复赛小低 / 小高各有两套不同题目，需同时入库且不覆盖 |

---

## 9. 实施步骤（分阶段，设计通过后执行）

1. **模块骨架**：`config/modules.ts` + `config/exams.ts` 保留；`/` 改总入口，新增 `/exam`、`/contest`；`/papers` 支持 `module` 参数。
2. **栏目菜单**：`/contest` 首页导航 + `/contest/intro`、`/contest/videos`、`/contest/syllabus`、`/contest/materials` 四个内容页；配套资料目录 `data/contest/content/` + `videos.json` + `materials.json` + `materials/` 就位。
3. **数据模型**：schema 加 `moduleCode/groupCode/roundCode`，改唯一约束；`PaperFilter` / 领域类型 / seed 同步。
4. **导入链路分离**：抽 `validate_common.py`；新增 `import_contest.py` / `validate_contest.py` 占位；seed 扫两个目录。
5. **信息素养练习页**：`/contest/papers` 用占位维度渲染组别 / 年度 / 赛程；空列表引导。
6. **验证**：`npx prisma db push` + `npm run db:seed` + `npm run build`；确认考级 9 卷答案、图片、答题闭环不受影响；确认旧链接 `/papers?board=cie...` 仍可用。

---

## 10. 验收标准

- [ ] `/` 显示模块总入口，考级与信息素养两个模块可进入。
- [ ] `/exam` 复现原考级选择页全部功能；`/papers?board=cie&subject=scratch&level=1`（无 module）仍返回考级卷列表。
- [ ] `/contest` 展示栏目导航，可进入赛事介绍 / 赛事视频 / 考试大纲 / 真题练习。
- [ ] `/contest/intro`、`/contest/syllabus` 正确渲染 Markdown；`/contest/videos` 正确渲染视频列表并可播放 2026 规则解读视频（支持进度拖动）。
- [ ] `/contest/materials` 按年份展示官方资料，2026 最新年份置顶并标记；历史资料有明确提示；点击可在浏览器内查看 PDF 原件。
- [ ] `/contest/papers` 支持组别 × 年度 × 赛程筛选；暂无数据时显示空列表引导。
- [ ] `/contest/mock` 提供模拟题入口，可查看 2026 样题 PDF。
- [ ] `npm run build` 通过；`prisma db push` + `db:seed` 通过，考级 9 卷题目数、分值、图片与升级前一致。
- [ ] 答题、判分、结果、错题、收藏、`/lab` 在线编程在考级模块下回归通过。
- [ ] 信息素养导入脚本以占位形态存在，`docs/contest-import-spec.md`（或占位章节）说明后续接入流程。

---

## 11. 待确认事项

1. 信息素养「算法应用主题赛」的**组别**具体取值（是否小学低/高/初中，是否还有高中组）。
2. **赛程**取值与命名（初赛/复赛/决赛的最终英文 code）。
3. **年度**是否即「届次」，取值范围（近几届）。
4. 真题原文格式（MHTML / PDF / 图片），决定 `import_contest.py` 的适配器。
5. ~~视频的承载方式~~：已确定优先本地 mp4 + 封面，后续可兼容外链。
6. slug 命名是否采用 `contest-<theme>-<group>-<round>-<year>`。
7. 官方资料是否保留历史年份（2019 样题、2020 初赛说明）展示，还是只保留最新年份？当前按「最新置顶 + 历史标记」设计。

---

## 12. 已提供资料清单（2026-12-30）

已按「最新年份为准、资料只提供查看入口」归档到 `data/contest/materials/`，元数据见 `data/contest/materials.json`：

| 文件 | 年份 | 类型 | 性质 | 处理 |
|---|---|---|---|---|
| `2026-algo-rules.pdf` | 2026 | 赛项说明 | 官方（中国电子学会） | 最新，置顶展示 |
| `2026-algo-sample-guide.pdf` | 2026 | 样题与解读 | 第三方整理（非官方） | 最新，标注「非官方」 |
| `2019-primary-low-sample.pdf` | 2019 | 样题 | 历史资料 | 标记「历史资料」，仅供参考 |
| `2019-primary-high-sample.pdf` | 2019 | 样题 | 历史资料 | 标记「历史资料」，仅供参考 |
| `2020-graphical-preliminary-guide.pdf` | 2020 | 初赛说明 | 历史资料 | 标记「历史资料」，仅供参考 |

### 12.1 已提供视频（2026-12-30）

| 文件 | 年份 | 场景 | 时长 | 说明 |
|---|---|---|---|---|
| `2026-digital-craftsman-rules.mp4` | 2026 | 数字守艺人 | 9 分 29 秒 | 2026 规则解读视频，封面 `2026-digital-craftsman-rules.jpg` |
| `2026-silk-road-rules.mp4` | 2026 | 丝路新程 | 12 分 19 秒 | 2026 规则解读视频，封面 `2026-silk-road-rules.jpg` |

> 说明：2026 赛项说明是当前最新官方口径；2019 样题与 2020 初赛说明年份较早，仅作历史参考，不覆盖最新年份资料。视频均为 2026 年规则解读，按最新年份置顶展示。

---

## 13. 信息素养真题入库记录（2026-12-30）

### 13.1 2024 复赛（四套）

| slug | 组别 | 套别 | 题量 | 状态 | 说明 |
|---|---|---|---|---|---|
| `contest-algo-primary-low-semifinal-2024` | 小学低年级 | 第一套 | 6 编程 | complete | 原卷 6 道编程题，含参考程序与解析；题库按每题 20 分人工评分（合计 120） |
| `contest-algo-primary-low-semifinal-2024-2` | 小学低年级 | 第二套 | 6 编程 | complete | 原卷 6 道编程题，含参考程序与解析；题库按每题 20 分人工评分（合计 120） |
| `contest-algo-primary-high-semifinal-2024` | 小学高年级 | 第一套 | 6 编程 | complete | 原卷 6 道编程题，含图示与部分参考答案；题库按每题 20 分人工评分（合计 120） |
| `contest-algo-primary-high-semifinal-2024-2` | 小学高年级 | 第二套 | 5 编程 | incomplete | 现有资料仅含 5 题，缺少第 6 题；含参考答案截图，按每题 20 分人工评分（合计 100） |

> 说明：2024 复赛原卷满分为 100 分且未标注每题分值，题库统一按每题 20 分配置人工评分，实际折算以原卷规则为准。

### 13.2 2025 真题（三套）

| slug | 组别 | 赛程 | 题量 | 状态 | 说明 |
|---|---|---|---|---|---|
| `contest-algo-primary-high-preliminary-2025` | 小学高年级 | 初赛 | 20（15 单选 + 5 判断） | complete | 原卷含参考答案；每题 5 分，共 100 分 |
| `contest-algo-primary-high-semifinal-2025` | 小学高年级 | 复赛 | 10（5 选择 + 5 编程） | incomplete | 原卷未提供选择题答案，选择题暂不计分；编程题按每题 20 分人工评分 |
| `contest-algo-primary-low-semifinal-2025` | 小学低年级 | 复赛 | 10（5 选择 + 5 编程） | incomplete | 同上 |

**待处理**：`2025信息素养大赛小低组初赛真题.docx` 为 6 张整页扫描图片（无文本层、无答案），暂未入库；已在 `data/contest/pending.json` 中标记为「缺失 20/20 题」，真题列表页展示为待补全卡片且不可进入答题；待补充带文本层原卷或答案后再解析。

### 13.3 2023 真题（两套）

| slug | 组别 | 赛程 | 题量 | 状态 | 说明 |
|---|---|---|---|---|---|
| `contest-algo-primary-high-semifinal-2023` | 小学高年级 | 复赛 | 6 编程 | complete | 原卷含 4 题参考程序；按每题 20 分人工评分（合计 120）；已修正原文明显 OCR 错字 |
| `contest-algo-primary-low-preliminary-2023` | 小学低年级 | 初赛 | 40 单选 | complete | 原卷为 18 张整页扫描图，已按题号裁切为 40 道整题图片；答案由原卷「答案：X」识别；每题 2 分，共 80 分 |

> 说明：2023 小低初赛题面与选项均为 Scratch 积木截图，题库保留为整题图片，选项文本标注「见题图」；2023 已加入 `CONTEST_YEARS` 年度筛选。
