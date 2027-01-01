# 真题 Word 结构化解析：实施与校验规范

> 版本：1.6
> 状态：一期执行标准，可交付外部模型独立执行
> 参考实现：[import_exam.py](../scripts/import_exam.py)
> 独立校验器：[validate_exam.py](../scripts/validate_exam.py)

本文自包含：只读这一份文档、加上原始真题文件和校验器，就能独立完成解析与验收，不依赖任何对话历史或隐含上下文。仓库总入口与全局硬约束见 [AGENTS.md](../AGENTS.md)。

**已固化的回归样本**

| 样本 | 题量 / 分值 | 完整性 | 原文 SHA-256（前 12 位） | 基线文件 |
|---|---|---|---|---|
| `cie-scratch-l1-202603` | 37 题 / 100 分 | `complete` | `ac79aafb18a0` | [fixture](../tests/fixtures/cie-scratch-l1-202603.expected.json) |
| `cie-scratch-l1-202606` | 37 题 / 100 分 | `complete` | `15fb442be4c5` | [fixture](../tests/fixtures/cie-scratch-l1-202606.expected.json) |
| `cie-scratch-l1-202609` | 35 题 / 96 分 | `incomplete`（缺 2 道判断题） | `f617a88e83fd` | [fixture](../tests/fixtures/cie-scratch-l1-202609.expected.json) |
| `cie-scratch-l3-202603` | 31 题 / 101 分 | `complete` | `1e91b781e1f1` | [fixture](../tests/fixtures/cie-scratch-l3-202603.expected.json) |
| `cie-scratch-l3-202606` | 31 题 / 101 分 | `complete`（3 道问答原卷无参考程序） | `b0585033700c` | [fixture](../tests/fixtures/cie-scratch-l3-202606.expected.json) |
| `cie-scratch-l3-202609` | 31 题 / 101 分 | `complete` | `f1bf8f463f8a` | [fixture](../tests/fixtures/cie-scratch-l3-202609.expected.json) |
| `cie-scratch-l4-202609` | 24 题 / 100 分 | `complete` | `a89fe1fdb9d9` | [fixture](../tests/fixtures/cie-scratch-l4-202609.expected.json) |
| `cie-python-l1-202606` | 37 题 / 100 分 | `complete` | `c8eede651944` | [fixture](../tests/fixtures/cie-python-l1-202606.expected.json) |
| `cie-python-l1-202609` | 37 题 / 100 分 | `complete` | `f566837441c5` | [fixture](../tests/fixtures/cie-python-l1-202609.expected.json) |

同系列 MHTML 模板，细节差异：202606 一级的编程题把参考程序截图放在答案区；**202603 起选项标号从「A、」改为「A：」全角冒号**。**三级三卷的小节分值声明 18×2 + 10×2 + 3×15 = 101，与卷面「总分 100」自相矛盾，按原卷保留并记 `scoreMismatch` 提示**；三级 202606 的小节分值在原文档里导出为 0，已按 202603/202609 补为 2/2/15 并在 `extraction.warnings` 留痕，且三道问答题原卷无参考答案。**四级题量与低级别不同（10 单选 + 10 判断 + 4 问答 = 100 分），不能套用低级别的章节结构。****新样本必须另建 fixture，不能套用其他卷的题数或答案。**

**科目由解析器从卷面标题识别**（含 `Python` → `python`，含 `C++`/`C语言` → `cpp`，含「机器人」→ `robot`，否则按 `scratch`），slug 相应变成 `cie-<科目>-l<等级>-<年月>`，不再固定为 `cie-scratch-*`。

**代码块必须保留换行**：Python 卷大量使用 `<pre>` 承载代码，解析器将其输出为独立 `<pre>` 片段（不塞进 `<p>`，否则 `clean_text` 会把代码压成一行），前端由 `htmlToBlocks` 识别 `<pre>` 后用等宽块渲染。校验器的允许标签集合相应包含 `pre`。源文档中也有代码被压平成一段的情况（如 `import turtleturtle.forward(50)`、`a = 9b = 2print(a//b)`），解析器 1.5 起按语句边界还原为逐行代码并输出 `<pre>`，选项内压平的代码同步以换行写入 `content`；`<pre>` 内混入的说明文字（如题干中的答题句）会拆回 `<p>`。选项里「代码 + 中文说明」压在同一行时，说明前补 `#` 变为行内注释（如 `a=b-1  # 这是赋值语句……`），保持一行且与代码分开。

---

## 0. 快速开始

在仓库根目录执行。`<file>` 指原始 `.doc`，`<slug>` 由卷名决定（如 `cie-scratch-l1-202606`）。

```bash
# 1) 解析到候选目录（不要直接写 data/）
#    --tags 可选：提供时写入 paper.tags（逗号分隔，自动去空白/去重）；不提供则输出不含 tags 字段
python3 scripts/import_exam.py "<file>" --out .import/run1 [--tags "高频考点,含编程题"]

# 2) 独立校验：结构 + 图片 + 完整性；有 fixture 时同时跑基线
python3 scripts/validate_exam.py \
  --data .import/run1 \
  --paper <slug> \
  --expect tests/fixtures/<slug>.expected.json \
  --report .import/run1/validation-report.json

# 3) 第二次解析并对比，证明结果可复现（无 fixture 时也可用）
python3 scripts/import_exam.py "<file>" --out .import/run2
python3 scripts/validate_exam.py --data .import/run2 --paper <slug> --compare .import/run1
```

**通过判据**：三步退出码均为 `0`，且第 2 步报告里 `releaseGate.machineValidationPassed` 为 `true`。
`warnings` 非空不等于失败，但每一条都必须在人工校对时逐项确认，不能删除后重跑。

校验器单卷参数：`--paper <slug>` 可重复传入，只校验指定卷；省略则校验 `--data/papers/*.json` 全部。

---

## 1. 目标与边界

### 1.1 目标

把一份真题原文转换为可审查、可 diff、可重复生成、可入库的四类产物：

1. 试卷与题目结构化 JSON；
2. 独立图片文件，保留题干、选项、解析中的引用关系；
3. 可供人工逐题核对的 HTML 预览；
4. 机器校验报告与明确的人工复核提示。

### 1.2 当前支持范围

当前实现基于两份实测样本：文件后缀为 `.doc`，实际内容是 **MHTML 单文件网页**，不是传统 Word 二进制，也不是 docx。

| 文件特征 | 判断方式 | 当前处理 |
|---|---|---|
| MHTML | 文件头包含 `MIME-Version` / `multipart` | 已支持 |
| docx | ZIP 魔数 `PK` | 明确拒绝，取得真实样本后另写适配器 |
| 二进制 doc | OLE 魔数 `D0 CF 11 E0 A1 B1 1A E1` | 明确拒绝，先另存为 MHTML 或 docx |
| 扫描版 PDF / 纯图片 Word | 无可靠文本层 | 不在本期自动解析范围内 |

**不能根据扩展名判断格式，不能对未知格式猜测解析。**

### 1.3 不允许的行为

- 不允许根据常识补写原卷没有的题目、答案或解析；
- 不允许把解析失败的题目静默跳过；
- 不允许仅凭“题数看起来对”就通过；
- 不允许把 base64 图片、外部 URL 或原始 Word XML 直接留给前端；
- 不允许用解析器自己的结论替代独立校验与人工校对；
- 不允许为了让基线通过而修改原始文档哈希、题目答案或缺失标记。

---

## 2. 总体流程与职责

```text
不可变原文
   │
   ├─ 计算 SHA-256，识别真实文件格式
   ▼
候选解析（只写临时目录，不直接覆盖正式题库）
   │
   ├─ papers/<slug>.json
   ├─ papers/<slug>.preview.html
   └─ media/<slug>/*
   ▼
独立机器校验
   ├─ 字段与类型
   ├─ 题号、题型、选项、答案一致性
   ├─ 图片引用、文件存在性、孤儿文件、二进制哈希
   ├─ 题量/分值/完整性重算
   └─ 可选：样本基线 + 两次解析语义对比
   ▼
人工对照原文校对
   ├─ 有阻断错误：退回解析，禁止入库
   └─ 无阻断错误：确认所有 warning 和缺题/去重项
   ▼
提升为正式 data/ 题库 → 再校验 → 幂等入库
```

职责必须分离：

| 角色 | 职责 | 不能做什么 |
|---|---|---|
| 解析器 | 忠实提取、记录异常、生成候选产物 | 不能自行宣布内容正确 |
| 校验器 | 独立重算和验证契约 | 不修改 JSON，不自动修答案 |
| 人工校对 | 对照原文确认语义、图片归属、异常项 | 不能只看机器退出码 |
| 入库器 | 消费已接受 JSON，幂等写库 | 不重新解析 Word |

---

## 3. 标准执行方式

运行环境：Python 3.8+，解析器与校验器只依赖标准库；只有入库（`npm run db:seed`）需要 Node 20+ 与已安装依赖。

在仓库根目录执行。候选目录统一用 `.import/`，避免污染正式 `data/`。

### 3.1 解析到候选目录

```bash
python3 scripts/import_exam.py "/path/to/真题.doc" --out .import/run1
```

解析器退出码：

- `0`：参考实现内部校验无阻断错误，**仍需独立校验和人工复核**；
- `1`：有阻断错误，只生成 `.rejected` 调试文件，不生成正式 `.json`；
- 其他非零：格式不支持或程序异常，不能入库。

若同一 slug 已有上一版正式 JSON，新的失败解析不会删除旧版；旧版只能视为“上一已知可用版本”，不能视为本次解析成功。

### 3.2 独立校验

```bash
python3 scripts/validate_exam.py \
  --data .import/run1 \
  --report .import/run1/validation-report.json
```

样本已有固定基线时，必须同时跑基线：

```bash
python3 scripts/validate_exam.py \
  --data .import/run1 \
  --paper cie-scratch-l1-202609 \
  --expect tests/fixtures/cie-scratch-l1-202609.expected.json \
  --report .import/run1/validation-report.json
```

`--expect` 可重复传入多份 fixture；基线按 `slug` 匹配，不会串卷。

退出码统一为：

| 退出码 | 含义 | 是否可进入人工校对 |
|---|---|---|
| `0` | 无机器阻断错误 | 是，但不代表可跳过校对 |
| `1` | 结构、媒体或基线校验失败 | 否，先修复 |
| `2` | 参数或输入 JSON 无法读取 | 否 |

### 3.3 重复执行一致性

同一参考实现、同一原文连续解析两次：

```bash
python3 scripts/import_exam.py "/path/to/真题.doc" --out .import/run2
python3 scripts/validate_exam.py \
  --data .import/run2 \
  --paper <slug> \
  --expect tests/fixtures/<slug>.expected.json \
  --compare .import/run1
```

`--compare` 的基准可以是另一次候选解析，也可以是已接受的正式目录（例如 `--compare data`），用于确认“重跑不会改动已发布内容”。

`--compare` 会忽略 `parsedAt`、`checkedAt`、来源文件名和解析器实现信息，但会严格比较：

- 试卷分类、章节、题目、选项、答案、解析、完整性、去重记录；
- 每一张同名图片的 SHA-256。

时间戳不同是正常现象；题目内容或图片字节不同必须失败。

### 3.4 人工校对后提升为正式数据

打开生成的 `papers/<slug>.preview.html`，按第 9 节逐项检查。确认后复制候选 JSON 和图片到 `data/`，再对正式目录完整校验：

```bash
python3 scripts/validate_exam.py --data data
npm run db:seed
```

如果新解析减少了图片，不能只增量覆盖图片目录；必须先清理该 slug 下的旧图，或通过校验器的 `media.orphan` 找出并处理孤儿文件。

---

## 4. 产物与目录契约

```text
data/
  papers/
    <slug>.json              # 唯一题库事实来源，UTF-8，无 BOM
    <slug>.preview.html      # 人工校对页，不入库
  media/
    <slug>/
      q01-1.png
      q01-2.png
      ...
```

- `slug`：小写字母、数字和连字符；当前参考格式为 `cie-scratch-l1-202609`；
- JSON 文件名必须等于 `<slug>.json`；
- 图片字段只存文件 basename，不存绝对路径、`../`、HTTP URL 或 base64；
- `sourceOrder` 是原 MHTML 中题目容器的从 0 开始序号，用于回溯；`no` 是全局题号，从 1 开始；
- `parsedAt` / `checkedAt` 只用于审计，不参与语义一致性比较；
- 原始 Word 不必入库，但 `sourceSha256` 必须入库，确保结果能追溯到唯一原文。

---

## 5. JSON 字段契约

### 5.1 顶层与 paper

```json
{
  "paper": {
    "slug": "cie-scratch-l1-202609",
    "boardCode": "cie",
    "subjectCode": "scratch",
    "level": 1,
    "year": 2026,
    "month": 9,
    "title": "电子学会 Scratch 1级 2026年09月真题",
    "originalTitle": "202609 青少年软件编程等级考试Scratch一级真题",
    "sourceFile": "原始文件.doc",
    "durationMin": 60,
    "totalScore": 100,
    "passScore": 60,
    "source": "official",
    "status": "draft",
    "tags": ["高频考点", "含编程题"],
    "sections": [],
    "questionCount": 35,
    "dropped": [],
    "completeness": {},
    "extraction": {},
    "parsedAt": "ISO-8601 本地时间"
  },
  "questions": []
}
```

| 字段 | 规则 |
|---|---|
| `boardCode` | 一期 `cie`，不能因为标题识别失败而猜测 |
| `subjectCode` | 一期 `scratch` |
| `level/year/month` | 从标题提取；无法可靠提取时必须报错或显式人工提供 |
| `totalScore` | 卷面声明总分，不能用有效题分值反填 |
| `questionCount` | 必须等于 `questions.length` |
| `tags` | 可选；若提供必须是字符串数组，元素去空白后非空且不重复；允许空数组；不提供则不输出该字段。重新导入会覆盖目标 JSON，原卷已有标签时需带 `--tags` 或重新在后台补录 |
| `sections[].count` | 卷面小节声明题量，不随实际解析数量篡改 |
| `sections[].actualCount` | 按有效题重新统计 |
| `sections[].scorePer` | 卷面每题分值 |
| `sections[].type` | `single` / `multiple` / `judge` / `coding` |
| `dropped[]` | 所有被去重或剔除的原文块，含原序号、题型、题干摘要和理由 |

### 5.2 extraction：提取审计信息

| 字段 | 含义 |
|---|---|
| `format` | 当前为 `mhtml` |
| `parser` / `parserVersion` | 实现名称与版本，便于定位回归 |
| `sourceSha256` | 原始文件完整字节的 SHA-256，64 位小写十六进制 |
| `attachmentCount` | MHTML 中去重后的图片附件数 |
| `referencedImageCount` | 题目实际引用、按文件名去重后的图片数 |
| `exportedImageCount` | 实际写出的图片文件数 |
| `missingAttachments[]` | 引用但找不到附件的原图名 |
| `warnings[]` | 解析阶段所有非阻断异常，不得只打印后丢失 |

附件数与导出图数不要求永远相等：装饰图可以不入题库，但必须在审计信息或解析报告中解释。202606、202609 两份样本三者均为 104 / 80，与实际文件数一致。

### 5.3 question

| 字段 | 类型与约束 |
|---|---|
| `no` | 正整数；数组顺序即答题顺序，必须连续为 `1..N` |
| `sourceOrder` | 原文容器序号，用于追溯和去重审计 |
| `section` | 必须匹配某个 `sections[].name` |
| `type` | 与所属小节类型一致 |
| `score` | 与所属小节 `scorePer` 一致 |
| `difficulty` | `easy` / `medium` / `hard`；原文没有时默认 `medium`，不代表模型评估结果 |
| `kpCode` | 字符串；无法可靠标注时为空，不允许编造 |
| `stem` | 纯文本题干，用于检索、判空和指纹；不含 HTML |
| `stemHtml` | 受限 HTML，保留段落和图片混排顺序 |
| `images[]` | 按出现顺序列出本题题干、选项、解析的全部图片，不重复、不遗漏 |
| `options[]` | 见下表；编程题为空数组 |
| `answer[]` | 正确选项标号；必须与 `options[].isCorrect` 完全对应 |
| `analysis` | 纯文本解析；编程题用于保存评分标准或“参考程序”说明 |
| `analysisHtml` | 受限 HTML 解析，保留图文顺序 |
| `status` | 候选解析默认 `draft` |

### 5.4 option

```json
{
  "label": "A",
  "content": "文字选项；纯图片选项时为空字符串",
  "image": "q01-1.png",
  "isCorrect": true
}
```

- 标号必须从 A 开始连续、不重复，当前允许 A–H；
- `content` 与 `image` 至少一个有内容；两者同时存在时表示图文混排选项；
- `single` / `judge` 恰有一个正确答案；`multiple` 至少两个；`coding` 不使用字母答案；
- `answer` 的顺序与选项中的正确标号顺序一致；
- 不能从“解析最后一句像是答案”反推正确答案；只能使用明确答案区或经人工确认的数据。

### 5.5 completeness：完整性不是解析成功标志

```json
{
  "status": "incomplete",
  "expectedQuestionCount": 37,
  "actualQuestionCount": 35,
  "missingQuestionCount": 2,
  "expectedTotalScore": 100,
  "actualTotalScore": 96,
  "issues": [
    {
      "section": "判断题",
      "declared": 10,
      "actual": 8,
      "missing": 2,
      "position": "第 9–10 题",
      "suspectedCause": "该位置内容与其它题重复或导出错位，原文已无有效题目"
    }
  ],
  "checkedAt": "..."
}
```

- `expected*` 根据卷面声明重算，`actual*` 根据有效题重算；
- `complete` 只表示数量与声明一致，不表示答案语义正确；
- `incomplete` 必须给出 `issues`，但按一期要求不阻断练习；
- **缺失位置不能仅由数量差猜测。** 只有原题号、重复块位置等证据能定位时才填写具体区间，否则应写“位置待人工确认”。当前参考实现对缺失区间的推断是已知限制，不能推广为通用规则。

### 5.6 HTML 白名单

`stemHtml` / `analysisHtml` 只允许：

- `<p>` 段落；
- `<img src="文件名" />` 本地题图，可选 `alt`；
- `<br>` 换行。

禁止脚本、iframe、链接、事件属性、样式、外部资源和 data URI。前端可再把 HTML 适配成结构化块，但导入层必须保存原始图文顺序。

---

## 6. 参考解析算法

其他实现不必复制代码，但必须保持以下语义。

### 6.1 MHTML 解包

1. 以二进制读取原文并计算 SHA-256；
2. 检查真实格式；
3. 用 MIME 解析器遍历 part；
4. 解码 `text/html`；
5. 图片以 `Content-Location` 的 basename 建索引；同名重复附件保留第一份并记录规则；
6. 找不到 HTML 或图片引用无附件时阻断。

### 6.2 文档结构识别

首份模板使用：

- `h2`：原始卷名；
- 含“考试时间 / 总分 / 及格分”的 `p`：卷面元信息；
- `h3`：题型小节，例如 `一、单选题(共25题，每题2分)`；
- 小节后顶层 `div`：题目容器；
- 容器内 class 含 `answer`：答案区；class 含 `analysis`：解析区；其余内容区依次为题干与选项。

这些选择器只代表当前模板。新模板必须新增样本和适配规则，不能为了匹配而宽松吞并其他内容。

### 6.3 清洗与切题

- 仅用于匹配的空白、全角标点可以归一化；原始题干有效文字不得改写；
- 删除题干开头的局部题号，全局 `no` 由有效题顺序重新生成；
- 删除题干末尾明确的 `试题类型：...` 噪声；
- 选项按 `A.` / `A、` / `A．` 等标号识别；
- 文字选项在提取标号后，选项正文只能写入一次。类似“正确 正确”“Castle 2 Castle 2”的相邻重复首先是解析回归信号，不能用模糊去重掩盖；
- 解析区混入下一节标题时截断，并记录 warning；
- 任何不能识别的段落都应进入异常信息，不得无声消失。

### 6.4 图片归属

- 按文档遍历顺序登记图片，生成稳定文件名 `qNN-k.ext`；
- 题干图片进入 `stemHtml`，选项图片进入对应 `option.image`；
- `images[]` 是题目所有图片的清单，不是装饰字段；
- 同一题多图不能任意只取第一张。当前参考实现对“单选项多图”会取第一张并告警，这类 warning 必须人工修复后才适合发布；
- 答案区与解析区图片也必须登记、导出并进入 `images[]`。202606 模板的编程题把“参考程序”截图放在 answer 区，解析器应把它合并进 `analysisHtml`，不能因为答案不是 A–H 就丢弃；
- 编程题 answer 与 analysis 文字相同（忽略空白）时只保留 analysis，并补入 answer 独有图片；内容不同才按 answer → analysis 合并，避免重复评分标准或漏掉参考程序。

### 6.5 去重

首份文档的两道编程题各出现两次，其中一份错误套用判断题外壳。参考实现按归一化题干指纹分组，优先保留“编程题 + 无选项”的版本，并记录 `dropped`。

通用实现必须满足：

1. 先保留全部候选题和原文序号；
2. 重复判断要有充分证据，不能只因题型相同或少量文字相似就去重；
3. 选择保留版本后记录每个剔除块；
4. 去重后重新编号、统计章节与完整性；
5. 所有去重项必须人工对照原文。

仅取题干前 80 字做指纹可能碰撞，是当前实现的限制；后续应升级为“完整归一化题干 + 选项/图片证据”。

---

## 7. 机器校验规则

### 7.1 阻断错误（退出 1，禁止提升和入库）

| 类别 | 必检项 |
|---|---|
| JSON | UTF-8 可读取；顶层、paper、questions 类型正确；必填字段存在 |
| 分类 | slug 与文件名一致；等级、年月、时长、题量等数值合法 |
| 溯源 | 存在合法 `sourceSha256`、解析器版本、提取统计和 `sourceOrder` |
| 题号 | 全局连续 `1..N`，`questionCount` 一致，原文序号不重复 |
| 章节 | 名称不重复，类型合法，`actualCount` 与实际题数一致 |
| 题目 | 题型与小节一致，分值与小节一致，难度枚举合法，题干非空 |
| 选项 | 标号连续且不重复；文字/图片不同时为空；`isCorrect` 为布尔值 |
| 答案 | 标号存在；单选/判断恰一个，多选至少两个；与 `isCorrect` 完全一致 |
| 解析 | 客观题解析非空；编程题应保留评分标准或参考程序（文字/图片），缺失时降为人工复核提示而非阻断，且编程题无客观答案 |
| HTML | 仅白名单标签和属性；无外部资源、data URI、危险路径 |
| 图片清单 | `images[]` 与题干/选项/解析实际引用完全相等，顺序正确且无重复 |
| 图片文件 | 所有引用文件存在；目录中无孤儿图片；导出数与引用统计一致 |
| 完整性 | 状态、期望/实际题量与分值全部由校验器重算并一致；缺题必须有 issues |
| 回归 | 提供 `--expect` 时，题量、章节、关键题答案、文字选项、题干/解析图片数、图片总数和原文哈希符合基线 |
| 重跑 | 提供 `--compare` 时，语义 JSON 和每个图片哈希一致 |

### 7.2 人工复核提示（不自动改数据）

当前包括：

- `paper.incomplete`：原卷缺题；
- `paper.scoreMismatch`：卷面总分与有效题分值不一致；
- `paper.dropped`：存在去重剔除块；
- `coding.rubric`：编程题缺少评分标准或参考程序（原卷可能整卷缺失，如三级 202606）；
- 解析器 `extraction.warnings` 中的截断、格式、图片异常。

`0` 退出码的含义仅为“机器契约通过”。只要存在 warning，报告的 `manualReviewRequired` 就为 `true`。

---

## 8. 回归样本的固定验收基线

两份样本的价值不同：202609 覆盖“缺题 + 重复导出”的异常分支，202606 覆盖“完整卷 + 答案区参考程序图片”的正常分支。新模型应至少让这两份都通过，再处理新样本。

### 8.1 202609 Scratch 一级（异常分支）

原始文件：

```text
202609 青少年软件编程等级考试Scratch一级真题.doc
SHA-256: f617a88e83fd72ca0b037677c6b696a69ddac14ad54956f879462704f1b873f6
```

| 检查项 | 必须结果 |
|---|---|
| slug | `cie-scratch-l1-202609` |
| 有效题数 | 35 |
| 小节 | 单选 25 / 判断 8 / 问答 2 |
| 卷面声明 | 37 题，100 分 |
| 有效题分值 | 96 分 |
| 完整性 | `incomplete`，缺 2 道判断题 |
| 去重剔除 | 2 个编程题重复块，记录于 `dropped` |
| 图片 | 80 个引用，80 个实际文件，无缺失、无孤儿 |
| 第 1 题 | 单选，4 个图片选项，答案 A |
| 第 2 题 | 单选，4 个图片选项，答案 C |
| 第 3 题 | 单选，文字选项为 `Castle 2 / Castle 3 / Castle 4 / 可能切换到四个背景中的任意一个`（不得重复拼接） |
| 第 25 题 | 单选，答案 B，5 张图 |
| 第 26、33 题 | 判断，答案均为 A，文字选项恰为 `正确 / 错误` |
| 第 34、35 题 | 编程，无字母答案，保留评分标准 |

### 8.2 202606 Scratch 一级（正常分支）

原始文件 SHA-256：`15fb442be4c5b14be149f2a4375128b02ec909e69824da0d0bd02904964eda69`。

| 检查项 | 必须结果 |
|---|---|
| slug | `cie-scratch-l1-202606` |
| 有效题数 | 37，完整性 `complete` |
| 小节 | 单选 25 / 判断 10 / 问答 2 |
| 分值 | 有效题与卷面均为 100 分 |
| 图片 | 104 个附件、104 个引用、104 个文件，无缺失、无孤儿 |
| 文字选项 | 第 9 题为 `11 / 10 / 9 / 8`，判断题为 `正确 / 错误`，不重复拼接 |
| 第 1、2、25 题 | 答案依次为 C、B、C |
| 第 26、35 题 | 判断，答案均为 A |
| 第 36 题 | 2 张题干图 + 1 张参考程序图，共 3 张 |
| 第 37 题 | 3 张题干图 + 1 张参考程序图，共 4 张 |

对应 fixture：`tests/fixtures/cie-scratch-l1-202606.expected.json`。这份样本证明“答案区只有图片、解析区为空”的编程题可以合法解析，但必须有参考程序图，不能只凭 `参考程序：` 四个字通过。

**基线只用于锁定已确认样本**。新卷没有 fixture 时，先完成人工校对，再把关键值写进新 fixture；不能把“未校对但机器通过”的卷直接当作基线。

---

## 9. 人工校对清单

机器校验无法证明“答案本身符合官方题意”，也无法判断两张相似 Scratch 积木图是否张冠李戴。因此每份新卷首次入库前都要对照原文检查：

- [ ] 卷名、主办方、科目、等级、考期、时长、总分正确；
- [ ] 每个小节的题型、声明题数、每题分值正确；
- [ ] 每题题干完整，没有吞入下一题、章节标题或答案区文字；
- [ ] 文字与图片顺序符合原文，图片内容与题目对应；
- [ ] 选项没有错位、合并、漏项，纯图片选项归属正确；
- [ ] 正确答案与原文答案区一致，`isCorrect` 高亮一致；
- [ ] 解析完整，编程题评分标准或参考程序完整，答案/解析区图片可正常显示；
- [ ] 所有 `dropped` 确实为重复/无效块，没有误删真题；
- [ ] `completeness.issues` 与原文相符；缺题不被自动补写；
- [ ] 预览页在桌面和 Pad 宽度下可看清题目与图片；
- [ ] 校验报告随本次结果保存，人工确认记录原文 SHA-256。

202609 的两道判断题属于**原始导出缺失**，不是解析器应修复的问题：允许以 `incomplete` 进入练习，但不得补写、不得把状态改成 `complete`。若拿到其他版本的原始卷补题，应按新样本流程重新解析并更新 fixture。

---

## 10. 交给其他模型执行的标准任务包

### 10.1 必须提供

1. 原始 Word 文件及其 SHA-256；
2. 本文档；
3. `scripts/validate_exam.py`；
4. 若该样本已有基线，提供对应 `tests/fixtures/<slug>.expected.json`；没有则明确说明“本卷无基线，需人工建立”；
5. 输出目录和运行环境说明。

若目标是验证“独立实现”，不要同时提供现成正式 JSON，避免直接复制答案；可以提供参考解析器代码，但要求说明复用了哪些规则。

### 10.2 可直接复用的任务说明

```text
请按 docs/exam-import-spec.md 实现并执行真题结构化解析。
输入只有原始 Word 文件、规范和校验器；不得补写原卷没有的内容。
请在指定候选目录生成 JSON、独立图片和人工预览，保存原文 SHA-256。
完成后必须运行 scripts/validate_exam.py，并附上完整命令、退出码、报告路径、
错误/警告清单和未能确认的语义项。
机器校验通过后仍需列出人工复核点；不得把 incomplete 改为 complete，
不得删除 dropped 或 warning 来制造通过结果。
```

### 10.3 交付验收

其他模型的结果只有同时满足以下条件才算完成：

- 产物真实落盘，不是聊天中的示例；
- 校验器退出码为 `0`；
- 样本已有基线时，基线校验通过（无基线的新卷需明确声明并人工建立）；
- 两次解析通过 `--compare`，图片逐文件存在且哈希可复算；
- 明确报告所有 warning 与实现限制；
- 提供可重复执行的一条或一组命令；
- 没有覆盖原始文件，也没有绕开人工复核直接发布。

### 10.4 交付报告模板

其他模型交付时按下面格式回填，缺项视为未完成：

```text
样本      <卷名> / <slug>
原文      <文件名>，SHA-256 <64 位十六进制>
产物      <候选目录>/papers/<slug>.json
          <候选目录>/media/<slug>/（<N> 个文件）
解析命令  <实际执行的完整命令>
解析退出码 <0/1/其他>
校验命令  <实际执行的完整命令>
校验退出码 <0/1/2>
校验报告  <report 路径>
机器结论  <题数> 题 / <图数> 图 / 完整性 <complete|incomplete> / <X> 错误 / <Y> 提示
人工复核  已确认：<逐条列 checklist 中已核项>
          未确认：<无法确认的语义项，例如“第 12 题选项图是否为官方原图”>
异常说明  <incomplete 缺题位置、dropped 去重块、单选项多图等>
实现差异  <与参考实现不同的规则；若复用了现成 JSON 必须说明>
```

---

## 11. 已知限制与变更规则

### 当前限制

- 已覆盖 202606、202609 两份同系列 MHTML 模板，不代表所有机构/考期导出格式；docx/OLE/扫描件没有通用支持；
- 复杂表格、文本框和浮动图片仍需真实样本验证；答案区/解析区内嵌图片已覆盖；
- 去重指纹和缺失位置推断仍偏保守不足，必须人工复核；
- 机器校验不验证官方答案的语义正确性；
- 预览页是校对工具，不替代最终答题页的三端测试。

### 修改契约时

任何字段语义、文件布局、答案规则或校验级别的变化，都必须同时更新：

1. 本文档版本与变更说明；
2. 解析器 `parserVersion`；
3. 独立校验器；
4. 受影响样本的 fixture；
5. 重新执行两次解析、基线校验、图片哈希对比和人工复核。

不得只改解析器而让旧 JSON 继续悄悄入库。

### 变更记录

- **1.5（2026-12-29）**：解析器支持还原被源文档压平的 Python 代码（多行语句、选项代码、注释后代码），按语句边界拆分并输出独立 `<pre>`；`<pre>` 内混入的说明文字拆回 `<p>`；选项「代码 + 中文说明」压在同一行时改为 `代码  # 说明`；重新解析 `cie-python-l1-202606` / `cie-python-l1-202609` 并替换旧数据与 fixture；校验器补充 `hasCodeBlock` 基线字段。
- **1.4（2026-12-28）**：新增 Scratch 三级 202603 / 202606 / 202609 三个样本与 fixture；校验级别调整：编程题缺少评分标准或参考程序由阻断错误改为人工复核提示 `coding.rubric`（原卷整卷缺失时不得补写，也不阻断入库）；补充小节分值缺失时的处理约定（202606 原卷每题 0 分，按同系列补 2/2/15 并在 `extraction.warnings` 留痕）。
- **1.3（2026-12-28）**：新增 202603 样本（37 题 / 100 分 / `complete`）与 fixture；选项标号正则兼容全角冒号「A：」，旧卷「A、」不受影响；解析器版本升级为 1.3。
- **1.2（2026-12-28）**：补齐跨模型交付形态：新增第 0 节快速开始（解析 → 校验 → 双跑对比的固定命令与通过判据）、第 10.4 节交付报告模板；样本清单含两份 fixture 与原文 SHA-256；校验示例改用 `--paper` 按卷限定，并说明 `--compare` 可对比正式目录。
- **1.1（2026-12-28）**：新增 202606 样本；支持编程题 answer 区参考程序图片和一般解析区图片；修复文字选项正文重复拼接；校验器增加 `optionContents`、题干/解析图片数基线检查，解析器版本升级为 1.2。
- **1.0（2026-12-28）**：建立首份 202609 MHTML 样本的解析、独立校验、人工复核与跨模型执行契约。
