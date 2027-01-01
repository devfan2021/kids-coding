# 少儿编程等级考试真题练习站 · 一期规划

> 目标读者：本人（开发者 + 使用者）。
> 当前定位：**家庭自用、账号分配制**；公开注册与公网开放仍需另行评估。
> 文档状态：**2026-12-31 已按当前实现同步** §3 / §7.1 / §7.3 / §11 / §12；§10 保留为原分期规划，实际完成状态以 §12 与 `feature-backlog.md` 为准。

---

## 1. 项目目标

| 项 | 内容 |
|---|---|
| 核心场景 | 孩子在 Pad / 电脑上刷少儿编程等级考试真题，按卷模考、按题练习、看解析、刷错题 |
| 一期范围 | 中国电子学会 · Scratch · 1–4 级 · 2025.03–2026.03 考期 |
| 一期形态 | 家庭账号分配制，本地/单机部署；**桌面 + 手机 + Pad 三端都要能正常答题** |
| 后续形态 | 按需评估公开注册、找回密码与公网部署 |
| 三期形态 | 扩展 CCF 与其他科目、录题后台 |
| 非目标 | 不做在线 Scratch 编程运行环境；不做自动判分的编程题；不做社交/排行 |

---

## 2. 考试体系与分类模型

### 2.1 两条考试体系对照

截图确认存在两家主办方，结构同构：科目 × 等级 × 考期，季度开考。

| 维度 | 中国电子学会 | 中国计算机学会（CCF） |
|---|---|---|
| 认证名称 | 青少年软件编程等级考试 | GESP 编程能力等级认证 |
| 科目 | Scratch / Python / C、C++ / 机器人 | 图形化 / Python / C、C++ |
| 等级 | 按科目分别设置（Scratch 为 1–4 级） | 1–8 级 |
| 考期 | 每年 3 / 6 / 9 / 12 月 | 每年 3 / 6 / 9 / 12 月 |
| 单卷题量 | 一级约 37 题 | 按等级递增 |
| 题型 | 单选为主，含多选/判断；题干大量配图 | 单选、判断、编程题 |

> 等级区间、科目清单、单卷题量以官方当期公告为准。这些值**不写死在代码逻辑里**，统一收敛到 `config/exams.ts` 一个文件，改动只动一处。

### 2.2 分类模型

分类不是「两套考试两棵树」，而是**五个维度的组合键**：

```
主办方 × 科目 × 等级 × 考期 = 一套试卷
试卷 → 题目（排序 + 分值） → 选项
```

| 维度 | 取值来源 | 一期取值 |
|---|---|---|
| 主办方 | 配置 | 中国电子学会 |
| 科目 | 配置（可绑定主办方） | Scratch |
| 等级 | 配置（随主办方/科目变化） | 1–4 级建入口，题库先录 1 级 |
| 考期 | 数据（年 + 月） | 2025.03 / 06 / 09 / 12、2026.03 |
| 试卷 | 数据 | 一批真题卷，含时长、分值、来源 |

额外两个横切标签，服务于练习而非分类：

- **题型**：单选 / 多选 / 判断 / 编程（一期仅前三可判分）
- **知识点**：用于错题归因与专项练习（见第 5 节）

### 2.3 一期边界

| 项 | 一期做 | 一期不做 |
|---|---|---|
| 主办方 | 电子学会 | CCF |
| 科目 | Scratch | Python、C/C++、机器人 |
| 等级 | 1–4 级分类入口，1 级题库完整 | 2–4 级题库 |
| 模式 | 真题模考、顺序练习 | 随机组卷、专项练 |
| 账号 | 管理者分配 learner / parent / admin；访客只读 | 公开注册、自助找回密码 |
| 判分 | 客观题自动判分 | 编程题 |
| 终端 | 桌面、手机、Pad（横竖屏、触控、PWA） | 原生 App |

---

## 3. 信息架构与页面清单

```
/                        首页：考级 / 信息素养模块入口 + 家长入口
/exam                    电子学会考级入口（主办方 / 科目 / 等级）
/papers                  真题卷列表（按考期倒序，含个人进度）
/contest                 信息素养入口（真题 / 刷题 / 模拟题 / 资料 / 赛事视频）
/practice/[paperId]      答题页（?mode=exam|practice）
/result/[attemptId]      成绩、题型统计与逐题解析
/wrong                   错题本与错题重练
/favorites               收藏
/me                      练习记录
/lab                     在线编程（Scratch / Python）
/parent                  家长规划总览（首页右上角入口）
/parent/plans/[slug]     家长规划详情
/settings                设置（仅 PC：清理记录 / 备份 / 题库维护）
/settings/review         题库维护（按卷列表 → 工作台：基本信息 / 题目内容 / 纠错反馈）
/admin/import            题库导入与校对（仅 admin，暂未实现）
```

### 3.1 页面要素

**`/` 选择考试**
参照截图的筛选区：主办方一行、科目一行（chip 换行）、等级一行。选择态写入 URL query，可分享、可刷新还原。

**`/papers` 真题列表**
卡片式：左侧考期方块（年 / 月 / 真题角标），右侧标题 +「共 N 题」+ 主办方标签 +「真题」标签 +「已练 x 人」。一期「已练人数」只统计本人，不显示或显示为 0。

**`/practice/[paperId]` 答题页**（对齐截图三）
- 顶部：返回、卷名、题号进度 `1/37`、倒计时、交卷
- 题头：题型标签（单选题）、难度标签（中等）、知识点面包屑
- 题干：文本 + 配图（可点开灯箱放大）
- 选项：A/B/C/D 整块可点，单选/多选/判断分别渲染
- 手机底部：答题卡、上一题、下一题（答题卡以底部弹层展开）
- Pad / PC（≥ 720px）：左侧常驻答题卡，题型分组与题号跳题；题目区与答题卡分离，答题卡内部超高时独立滚动

**`/result/[attemptId]`**
得分、用时、正确率、题型统计与错题分布；下方可展开看「我的答案 / 正确答案 / 解析」，支持打印 / 导出 PDF；按知识点聚合的薄弱项待题库 `kpCode` 标注后实现。

**`/admin/import`**（暂未实现）
上传 Word → 展示解析结果（题干、图、选项、正确答案高亮）→ 人工修订 → 校验 → 入库发布。当前使用 `import_exam.py` / `import_contest.py` + 校验器 + 人工校对。

### 3.2 答题状态机

```
未开始 → 进行中(in_progress) → 已交卷(submitted)
             ↑ 每题作答即落库，支持刷新续答
```

- 每次作答单独写 `AttemptAnswer`，刷新/换设备可续答
- 交卷时若有未答题，二次确认弹窗
- `exam` 模式不回显对错；`practice` 模式每题即时判分 + 展开解析
- 两种模式都写 `attempt`，用 `mode` 区分；错题本默认只收 `exam` 模式的错题（可配置）

---

## 4. 数据模型

### 4.1 Prisma Schema（草案）

```prisma
model User {
  id        String     @id @default(cuid())
  email     String?    @unique      // 一期可为空（免登录）
  nickname  String
  role      String     @default("learner") // learner | admin
  createdAt DateTime   @default(now())
  attempts  Attempt[]
  favorites Favorite[]
}

model Paper {
  id          String   @id @default(cuid())
  boardCode   String                        // cie | ccf
  subjectCode String                        // scratch | python | cpp | robot
  level       Int
  year        Int
  month       Int
  title       String
  durationMin Int      @default(60)
  totalScore  Int      @default(0)
  source      String   @default("official") // official | adapted | original
  status      String   @default("draft")    // draft | published
  expectedCount Int    @default(0)          // 卷面声明题量
  completeness  String @default("unknown")  // complete | incomplete | unknown
  createdAt   DateTime @default(now())
  questions   PaperQuestion[]
  attempts    Attempt[]

  @@unique([boardCode, subjectCode, level, year, month])
  @@index([boardCode, subjectCode, level])
}

model Question {
  id         String   @id @default(cuid())
  type       String   @default("single")    // single | multiple | judge | coding
  difficulty String   @default("medium")    // easy | medium | hard
  stem       String
  stemImages String   @default("[]")        // JSON 数组，存图片相对路径
  analysis   String   @default("")
  kpCode     String   @default("")          // 知识点编码
  status     String   @default("draft")     // draft | verified
  options    QuestionOption[]
  papers     PaperQuestion[]
}

model QuestionOption {
  id         String  @id @default(cuid())
  questionId String
  label      String                          // A B C D
  content    String  @default("")
  image      String  @default("")
  isCorrect  Boolean @default(false)
  question   Question @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@unique([questionId, label])
}

model PaperQuestion {
  paperId    String
  questionId String
  no         Int
  score      Int @default(1)
  paper      Paper    @relation(fields: [paperId], references: [id], onDelete: Cascade)
  question   Question @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@id([paperId, questionId])
  @@unique([paperId, no])
}

model Attempt {
  id          String   @id @default(cuid())
  userId      String
  paperId     String
  mode        String   @default("exam")     // exam | practice
  status      String   @default("in_progress")
  startedAt   DateTime @default(now())
  submittedAt DateTime?
  elapsedSec  Int      @default(0)
  score       Int      @default(0)
  user        User     @relation(fields: [userId], references: [id])
  paper       Paper    @relation(fields: [paperId], references: [id])
  answers     AttemptAnswer[]

  @@index([userId, paperId])
}

model AttemptAnswer {
  id         String  @id @default(cuid())
  attemptId  String
  questionId String
  answer     String  @default("[]")          // JSON 数组，如 ["C"]
  isCorrect  Boolean @default(false)
  spentMs    Int     @default(0)
  attempt    Attempt @relation(fields: [attemptId], references: [id], onDelete: Cascade)

  @@unique([attemptId, questionId])
}

model Favorite {
  userId     String
  questionId String
  createdAt  DateTime @default(now())
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([userId, questionId])
}
```

### 4.2 两条不可妥协的约束

1. **题库与作答彻底分离**：`Question` 不持有用户数据，`Attempt` 从第一天带 `userId`。二期加登录时只补 `User`，不改表结构。
2. **题目独立于试卷**，用 `PaperQuestion` 关联。真题卷内题目虽不可复用，但同一道题被不同卷引用、后续做随机组卷和知识点专项练都需要这层解耦。

### 4.3 分类配置（不入库）

主办方、科目、等级、知识点属于**低频变更 + 需要 review** 的配置，放在 `config/exams.ts`，用 TS 类型约束，不上数据库表：

```ts
export const BOARDS = [
  {
    code: 'cie',
    name: '中国电子学会',
    subjects: [
      { code: 'scratch', name: 'Scratch', levels: [1, 2, 3, 4] },
      { code: 'python',  name: 'Python',  levels: [1, 2, 3, 4, 5, 6] },
      { code: 'cpp',     name: 'C/C++',   levels: [1, 2, 3, 4, 5, 6, 7, 8] },
      { code: 'robot',   name: '机器人',  levels: [1, 2, 3, 4, 5, 6] },
    ],
  },
  {
    code: 'ccf',
    name: '中国计算机学会',
    subjects: [
      { code: 'block',  name: '图形化', levels: [1, 2, 3, 4, 5, 6, 7, 8] },
      { code: 'python', name: 'Python', levels: [1, 2, 3, 4, 5, 6, 7, 8] },
      { code: 'cpp',    name: 'C/C++',  levels: [1, 2, 3, 4, 5, 6, 7, 8] },
    ],
  },
] as const;
```

等级数值需按官方最新公告校准，改这一处即可。

### 4.4 试卷完整性标记

真题来源不可控（导出错位、缺页、重复），因此每套卷都带一个完整性结论，只标记不阻断：

| 字段 | 说明 |
|---|---|
| `expectedCount` | 卷面声明的总题量（各小节「共 N 题」之和） |
| `completeness` | `complete` / `incomplete` / `unknown` |
| 解析产物 `completeness` | 含 `issues[]`，逐小节记录声明题量、实际题量、缺失题号区间、疑似原因 |

配套行为：

- 列表页与答题页对 `incomplete` 的卷显示「缺 N 题」标签，不隐藏、不阻断练习
- 后台能看到缺失位置，便于后续用其它版本补题；补题后重跑导入，状态自动转 `complete`
- 模考统计只采信 `complete` 的卷，避免用时/得分横向对比失真

---

## 5. 知识点体系（Scratch）

知识点是错题诊断的骨架，一期就落库到 `Question.kpCode`，编码规则 `<subject>.<level>.<kp>`。

| 等级 | 知识点（示例编码） |
|---|---|
| 1 级 | 舞台与角色、坐标系与方向、运动积木、外观与造型、事件触发、重复与等待 |
| 2 级 | 变量、算术与比较运算、条件判断、循环嵌套、广播消息、精确坐标定位 |
| 3 级 | 克隆、图层与特效、列表基础、自定义积木、随机数与计时器、画笔 |
| 4 级 | 列表进阶、字符串处理、排序查找类算法、多角色协同、综合创作题 |

用途：
- 错题按知识点聚合 → 「薄弱知识点 Top 5」
- 后续「专项练」直接按 kpCode 抽题，不需要重新打标

一期允许知识点为空（默认空串），但**导题时就填**，否则后期补标成本高。

---

## 6. Word 真题导入方案（一期核心工程）

> **执行标准已独立成文：[真题 Word 结构化解析：实施与校验规范](exam-import-spec.md)。** 后续由其他模型实现或重跑时，以该文档、独立校验器和样本 fixture 为准；本节保留产品背景与首份样本结论。当前实际支持 MHTML 单文件 `.doc`，不是通用 docx 导入。

这是本项目最大的工作量，也是最容易出问题的环节。设计原则：**解析产出的中间文件是 JSON，入库是可重跑的，机器校验与人工校对缺一不可**。

### 6.1 三段式流水线

```
原始真题（先识别真实格式，计算 SHA-256）
   │  ① 候选解析（scripts/import_exam.py，只写 .import/）
   ▼
.import/<run>/papers/<slug>.json + media/<slug>/* + preview.html
   │  ② 独立校验（scripts/validate_exam.py，可加 fixture 与双次对比）
   ▼
   │  ③ 人工对照原文校对，确认 warning / incomplete / dropped
   ▼
   │  ④ 提升为正式 data/，npm run db:seed（前置校验 + 幂等 upsert）
   ▼
SQLite（账号分配制）
```

为什么中间要有 JSON：Word 原文无法 diff，JSON 可以版本化、可以回滚、可以只改错的那一道题重跑。

### 6.2 对 Word 文档的格式要求

> 以下是早期为 docx 模板设想的规则，不是当前 MHTML 适配器已全部实现的能力。当前输入边界、真实选择器与校验级别以独立规范为准。

导入前对文档的约定（先按这套模板整理真题，解析成功率最高）：

| 元素 | 约定 | 示例 |
|---|---|---|
| 题号 | 段首独立数字 | `1. 气球初始位置如下图所示……` |
| 选项 | 段首字母 + 分隔符 | `A. 水平向右` |
| 配图 | 紧跟题干/选项所在段落插入 | 图片内嵌 |
| 答案 | 段内标注，或文末统一答案表 | `答案：C` / 文末 `1.C 2.A 3.B` |
| 解析 | `解析：` 开头独立段落 | `解析：角色面向 90 度方向……` |
| 题型 | 可显式标注；不标则按正确答案数推断 | `（单选题）` |
| 难度 | 可选，缺省 medium | `（中等）` |

### 6.3 解析器实现要点

1. **取文本 + 保序取图**：`mammoth.convertToHtml` 会把图片转 base64 内联在 HTML 里，顺序天然正确，先落盘为 webp 再替换路径。若文档含复杂表格/文本框，退回到 `jszip` 解 `word/document.xml` + `document.xml.rels`，按 `r:embed` 映射 `word/media/`。
2. **切题**：按段落正则 `^(\d{1,3})[.、．]` 分段；题号必须连续递增，断号直接报错而不是猜。
3. **切选项**：`^([A-H])[.、．]`；选项数 2–8，超过视为解析脏数据。
4. **抽答案**：
   - 段内模式：`答案[：:]\s*([A-H、,，\s]+)`
   - 文末答案表：整篇尾部 `^\s*(\d{1,3})[.、．]?\s*([A-H]{1,4})\s*$` 批量配对
   - 两处都取不到 → 该题进 `unresolved` 列表，不静默跳过
5. **标点归一**：仅用于匹配的正则侧做全角→半角转换，**不改写原文**。
6. **图片命名**：`<paper-slug>/q03-1.webp`（题号-第几张），选项图 `q03-A.webp`。
7. **失败兜底**：解析不出的段落全部写入 `unparsed[]` 并在报告中打印原文片段，人工处理。

### 6.4 校验规则（阻断入库）

- 题号 1..N 连续，无重复
- 每题至少 2 个选项，且**恰有**正确答案（单选题必须 1 个）
- 题干非空；引用的图片文件必须存在
- 多选/判断的答案标记与 `type` 一致
- 分值合计等于 `paper.totalScore`（不一致时警告，不阻断）

### 6.5 题库 JSON 格式（中间产物即正式格式）

```json
{
  "paper": {
    "boardCode": "cie",
    "subjectCode": "scratch",
    "level": 1,
    "year": 2025,
    "month": 3,
    "title": "电子学会 Scratch 一级 2025年03月真题",
    "durationMin": 60,
    "source": "official"
  },
  "questions": [
    {
      "no": 1,
      "type": "single",
      "difficulty": "medium",
      "kpCode": "scratch.1.direction",
      "stem": "气球初始位置如下图所示，运行下列程序，气球会朝哪个方向移动？",
      "images": ["q01-1.webp", "q01-2.webp"],
      "options": [
        { "label": "A", "content": "水平向右", "isCorrect": false },
        { "label": "B", "content": "垂直向下", "isCorrect": false },
        { "label": "C", "content": "水平向左", "isCorrect": false },
        { "label": "D", "content": "垂直向上", "isCorrect": true }
      ],
      "analysis": "角色默认面向 90 度（水平向右）……"
    }
  ]
}
```

### 6.6 校对页职责

- 左：原 Word 解析出的 HTML 片段；右：结构化结果
- 高亮正确答案；答案缺失/多答案用醒目样式标红
- 支持就地把某题标记 `verified`，未 verified 的题不随试卷 `published`
- 「重新解析」按钮可重跑单题

### 6.7 首份真题实测结论（202609 Scratch 一级）

实际收到的文件后缀是 `.doc`，**内容却是 MHTML 单文件网页**（HTML + 内嵌 PNG），不是 docx。

| 项 | 实测结果 |
|---|---|
| 小节结构 | 一、单选题 25 题×2 分；二、判断题 10 题×2 分；三、问答题 2 题×15 分 |
| 答案位置 | 每题内嵌 `【正确答案】` + `【试题解析】`，不是文末答案表 |
| 题号 | **每个小节内从 1 重新计数**，全局题号要自行累加 |
| 题干噪声 | 判断题题干末尾带「试题类型：判断题」标记 |
| 选项形态 | 大量选项本身是图片（`A. <img>`），文字与图片需分开存 |
| 文档缺陷 | 两道编程题被重复导出：一份套着判断题外壳（正确/错误选项）并吞掉下一节标题，一份是正常问答题小节 |
| 解析结果 | 有效 35 题（25 单选 + 8 判断 + 2 编程），80 张图，分值合计 96，与卷面 100 差 4 分（缺 2 道判断题） |
| 完整性结论 | `incomplete`：判断题第 9–10 题缺失，缺失位置被重复导出的编程题占用 |

对应处理：

- 已实现 `scripts/import_exam.py`，MHTML 分支可用（docx 分支待补）
- 题号按小节重新计数 → 用累加序号生成全局 `no`
- 编程题重复 → 用题干指纹去重，保留「编程题 + 无选项」那一份，剔除项写入 `paper.dropped`
- 章节标题被吞进上一题解析 → 检测并截断，记 warning
- 声明题量与实际不符 → 记 warning + 写入 `paper.completeness`（`incomplete` + 缺失区间），不阻断入库
- 图片命名 `<slug>/qNN-k.png`，`option.image` 指向选项图，`stemHtml` 保留题干图文混排顺序

---

## 7. 技术架构

| 层 | 选型 | 理由 |
|---|---|---|
| 框架 | Next.js（App Router）+ TypeScript | 页面与接口同仓，SSR 有利于首屏与分享链接 |
| 样式 | Tailwind + shadcn/ui | 快速出可用的移动端组件，不引入重设计系统 |
| ORM | Prisma | 一期 SQLite，二期换 Postgres 只改 provider |
| 数据库 | SQLite | 账号量与并发仍适合单机；规模变化后再单独评估，不默认迁 Postgres |
| 鉴权 | httpOnly HMAC signed cookie；scrypt 密码哈希 | `lib/auth.ts` 集中解析身份与角色，不开放注册 |
| 题库 | JSON 源文件 + 导入脚本 | 可 diff、可回滚、可批量重跑 |
| 图片 | 本地 `public/media` → 二期对象存储 | 一期量小，不做 CDN |
| 部署 | 本地 / Docker → 二期 Vercel 或自建 | 按使用人数切 |

### 7.1 目录结构

```
app/
  layout.tsx / globals.css
  page.tsx                     首页：考级 / 信息素养模块入口 + 家长入口
  exam/  papers/               考级入口与真题列表
  practice/[slug]/
    page.tsx                   答题页：取数、建/续作答、下发视图模型
    PracticeShell.tsx          客户端交互：选项、计时、左侧答题卡、交卷
    actions.ts                 server actions：单题落库、交卷判分
  result/[id]/                 成绩、题型统计、逐题解析与打印工具栏
  wrong/  favorites/  me/      错题本与重练、收藏夹、练习记录
  lab/                         在线编程：Scratch iframe + Python Pyodide
  contest/                     信息素养：真题 / 刷题 / 模拟题 / 资料 / 视频
  parent/                      家长规划总览与详情
  settings/                    设置（仅 PC）：清理记录、备份、题库维护（试卷基本信息 / 题目内容 / 纠错反馈）
  actions.ts                   收藏 / 编程人工评分 server actions
  api/                         elapsed、Scratch/Python 草稿与提交文件 Route Handler
  media/[...path]/route.ts     题图直读 data/media
  sw.js/route.ts               PWA Service Worker
components/                    Blocks / StudyCard / ContestPaperCard / ParentPlanCard 等
lib/
  domain/                      纯逻辑：types、scoring、format、python、errors、result-snapshot、paper-hash
  data/                        领域仓储（paper/attempt/study/question-report/scratch/python/user）+ shared
  view/adapters.ts             领域对象 → 视图模型（含 HTML 拆块）
  auth.ts                      signed cookie 会话、用户与角色校验
config/
  exams.ts / modules.ts        考级分类与模块配置
data/
  papers/*.json                考级题库唯一事实来源（含 completeness 结论）
  contest/{papers,drill,mock}/ 信息素养题库（real / drill / mock）
  parent/plans/*.json          家长规划内容
  media/<slug>/*               题图（当前 PNG；webp 为后续压缩目标）
scripts/
  import_exam.py / import_contest.py / validate_*.py
  backup_sqlite.py / cleanup_orphans.py
tests/                         vitest：scoring / adapters / errors / 临时 SQLite 仓储
prisma/
  schema.prisma
  migrations/                  0001_init、0002_user_accounts_snapshot
  seed.ts                      JSON → SQLite（幂等）
```

> 已实现：选考试、真题/信息素养列表、答题（exam / practice）、结果与题型统计、错题本与重练、收藏、练习记录 `/me`、在线编程 `/lab`、PWA、家长规划、信息素养资料与视频。
> 尚未实现：可视化导入新卷校对页 `/admin/import`、按知识点聚合的薄弱项（题库 `kpCode` 待标注）；`/settings/review` 已升级为题库维护工作台（基本信息 / 题目内容 / 纠错反馈），支持试卷标题标签等基本信息在线写回与单题纠错入库（见 `docs/paper-editor-design.md`、`docs/question-correction-design.md`）；信息素养模拟卷已入库 5 套 2026 小高组挑战题模拟卷。


### 7.2 数据与结构分离（硬约束）

页面不允许直接读 JSON / Prisma，所有数据必须穿过四层，任一层可独立替换：

```
data/*.json ──► repository（数据层）──► domain（领域模型）──► adapter（视图模型）──► components（渲染）
```

| 层 | 位置 | 职责 | 允许依赖 |
|---|---|---|---|
| 数据层 | `lib/data/*` | 只负责取数：JSON 文件 / Prisma / 未来远端 API | prisma、fs |
| 领域层 | `lib/domain/*` | 纯类型 + 纯函数：题型、判分、完整性判定 | 无（不含 React、不碰 IO） |
| 适配层 | `lib/view/*` | 领域对象 → 视图模型（题干块、选项、导航态） | domain |
| 渲染层 | `components/*` | 只吃视图模型，不感知数据来源 | view 类型 |

约束：

- 页面（`app/**`）只能调 repository + adapter，不出现 `prisma.` 或 `fs.readFile`
- 组件 props 一律用 `view` 层类型，换成卡片流、图形化或游戏化时只重写 `components` + `adapter`
- 判分、完整性判定、题目排序等规则只写在 `lib/domain`，前后端共用同一份实现
- 题目正文以「结构化块」传递（文本块 / 图片块），不把整段 HTML 字符串塞给组件，避免换渲染方式时被 HTML 绑死

### 7.3 服务端交互与接口

页面数据由 App Router 服务端组件直接取数（SSR），写操作走 server actions；仅计时同步、在线编程文件交换、题图与 Service Worker 使用 Route Handlers。初版设想的 `/api/papers`、`/api/attempts` 等 REST 接口未实现，也不再作为一期目标。

| 类型 | 入口 | 用途 |
|---|---|---|
| Server Action | `app/practice/[slug]/actions.ts` `saveAnswerAction` | 单题作答落库与服务端判分 |
| Server Action | `submitAttemptAction` | 交卷（幂等）与判分快照 |
| Server Action | `app/actions.ts` `toggleFavoriteAction` / `removeFavoriteAction` | 收藏切换 / 幂等取消 |
| Server Action | `saveCodingScoreAction` | 编程题人工评分 |
| Route Handler | `GET/POST /api/practice/attempts/[id]/elapsed` | 计时校准与已用时长落库 |
| Route Handler | `/api/scratch/drafts/...`、`/api/scratch/submissions/...` | Scratch 草稿与提交文件存取 |
| Route Handler | `/api/python/drafts/...`、`/api/python/submissions/...` | Python 草稿、运行输入输出与提交记录 |
| Route Handler | `app/media/[...path]`、`app/sw.js` | 题图直读与 Service Worker |

判分一律在服务端做：`exam` 模式下题目下发时剔除 `isCorrect` 与 `analysis`，避免前端可查答案。

---

## 8. Pad 与响应式规范（一期必做）

Pad 不是「后续适配」，而是一期的并列终端：答题页第一版就按三端实现，不单独做一套 Pad 页面，靠断点分档 + 触控约束。

| 断点 | 场景 | 布局 |
|---|---|---|
| < 640px | 手机 | 单列，底部操作条吸底 |
| 640–719px | 手机横屏 / 小屏 | 单列，底部操作条吸底 |
| 720–1023px | Pad 竖屏（含 iPad mini 744px） | 双栏：左答题卡常驻（232px），右题干+选项；底部操作条隐藏 |
| ≥ 1024px | Pad 横屏 / 桌面 | 双栏：左答题卡常驻（260px），右题干+选项 |

触控与阅读约束：

- 选项整块可点，命中区域高度 ≥ 44px，选项间距 ≥ 12px
- 题干图片按容器宽度自适应，点击进灯箱，支持双指缩放
- 横竖屏旋转只切换布局，状态存于 store + 服务端，不丢作答
- 长题干允许题目区整体滚动，答题卡固定，不做嵌套滚动
- 配置 PWA：添加到主屏、全屏启动，避免 Pad 上的浏览器地址栏干扰

一期必须在真实 Pad 上走查：横竖屏旋转不丢作答、答题卡单手可触达、图片灯箱双指缩放可用。

---

## 9. 多用户与权限预留（一期不做，设计先留）

| 关注点 | 一期做法 | 二期动作 |
|---|---|---|
| 身份 | 账号分配制、learner/parent/admin；访客只读 | 评估公开注册、找回密码 |
| 数据隔离 | 答题、结果、草稿、提交与编程评分按服务端 userId 校验；交卷成绩快照不可变 | 已有 vitest 仓储集成测试覆盖跨用户拒绝、并发交卷幂等与快照不漂移，持续补齐 |
| 题库归属 | 全局共享，只读 | 不变 |
| 角色 | `learner` / `admin` | 可加 `parent` 只读视图 |
| 统计口径 | 只算自己 | 按 user 聚合，加「已练人数」 |
| 内容合规 | 题目带 `source`（official/adapted/original） | 对外时只发布 `adapted` / `original` 题 |

`source` 字段是关键：真题自用无碍，但一旦开放给他人使用，版权风险需要能一键切换到自编/改编题。

---

## 10. 实施分期

一期 = P0–P3（含 Pad 三端），二期 = P4，三期 = P5。

### P0 地基
- Next.js + TS + Tailwind 骨架，Prisma 接入，schema 落地
- 断点与栅格约定（< 640 / 640–1023 / ≥ 1024）写进全局样式与页面容器
- `config/exams.ts` 分类配置 + `/` 选择考试页
- `/papers` 列表页（空数据可跑）

### P1 题库管道（前置，先于答题页）
- 定 Word 文档格式模板
- `import-docx.ts` 解析出 JSON + 切图
- `validate-paper.ts` 校验
- `/admin/import` 校对页
- `import-paper.ts` 幂等入库，先跑通 1 套 37 题

### P2 答题闭环（含 Pad）
- `/practice/[paperId]`：题干图、选项、答题卡、倒计时、收藏、上下题
- 三端布局一次做完：手机吸底操作条、Pad 竖屏加大字号与命中区、≥ 1024 双栏常驻答题卡
- 作答实时落库、刷新续答、交卷确认
- 服务端判分 + `/result/[attemptId]` 成绩与逐题解析
- PWA 配置（添加到主屏、全屏启动）

### P3 复盘与 Pad 实机走查
- `/wrong` 错题本、`/favorites` 收藏、`/me` 练习记录
- 按知识点聚合的薄弱项
- Pad 走查：横竖屏旋转、双栏滚动、灯箱缩放、触控命中区

### P4 后续：开放式多用户（按需）
- 评估公开注册、找回密码、速率限制与规模化权限管理
- 按实际并发与运维需求评估公网部署和数据库演进

### P5 三期：科目与工具
- 扩展 CCF / Python / C++（结构已就绪，只需加配置与题库）
- 录题后台

---

## 11. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 真题版权 | 对外开放时不可用 | 题目带 `source`，保留「改编/自编」通道 |
| Word 格式不统一 | 解析失败率高 | 定格式模板；解析失败进 `unparsed` 人工兜底；先小批量试跑 |
| 题图工作量大 | 一期卡住 | 解析脚本自动切图 + webp 压缩；命名规范化 |
| 题库录入成本 | 4 级 × 5 期 ≈ 740 题 | 只录 1 级；管道跑通后批量；不靠后台手点 |
| 答案错误 | 孩子被误导 | `draft → verified` 双态，未校对不发布 |
| 判分口径 | 多选半对怎么算 | 一期多选按「全对给分」，规则写在一处，可配 |
| 编程题 | 自动评分口径不确定 | Scratch/Python 已接入在线编程，提交后做静态检查 + 人工确认评分；Scratch 运行态动态评分仍未做（OPT-002） |

---

## 12. 一期验收清单

- [x] 能从首页按「主办方 → 科目 → 等级」进入对应真题列表，刷新后筛选态保持
- [x] 1 套真实真题（37 题，含图片题）经 Word 解析 → 校对 → 入库，全流程无手工改库
- [x] 答题页可完成：选答案、看答题卡、跳题、收藏、倒计时、交卷
- [x] 中途刷新/关闭再打开，可续答且答案不丢
- [x] 交卷后得分、用时、正确率准确，逐题解析可查看
- [x] `exam` 模式下接口不返回正确答案与解析
- [x] 错题本收录错题，并支持一键进入 `practice` 模式重练
- [ ] 按知识点聚合薄弱项（题库 `kpCode` 尚未标注，当前仅提供题型统计）
- [x] 手机、Pad 竖屏、Pad 横屏（≥ 1024）三端布局均无横向滚动与元素重叠
- [x] Pad / PC 双栏：答题卡常驻左侧，可单手从左侧跳题；Pad 竖屏与横屏均不出现底部答题卡条
- [x] Pad 横竖屏旋转后当前题号、已选答案、剩余时间均不丢
- [x] 题干图片可点开灯箱并双指缩放，选项命中区不小于 44px
- [x] PWA 配置已实现（manifest / 图标 / Service Worker / 离线页 / 注册）
- [ ] 真实 Pad 上手验收：主屏全屏启动、双指缩放、旋转与单手跳题
- [x] 缺题的卷在列表与答题页显示「缺 N 题」标记，补题重跑后状态转为 `complete`
- [x] 题库 JSON 改动后可重跑导入，不产生重复卷/重复题
- [x] 设置入口（仅 PC）可清理做题记录（二次确认）、生成并下载备份、在线纠错题目并写回 JSON 校验入库
- [x] 交卷成绩快照不可变，题库纠错重新 seed 后旧结果页判分不漂移并提示题库更新
- [x] 工程加固：领域仓储拆分、文件补偿与孤儿清理/备份校验、Prisma Migrate、统一错误结构、vitest 自动化测试（`npm test`）

> 状态说明（2026-12-31）：以上勾选按当前实现与已完成的自动化/页面走查记录同步；真实 Pad 真机体验仍按 §8 单独走查。未完成项与后续评估见 `docs/feature-backlog.md`、`docs/optimization-backlog.md`。
