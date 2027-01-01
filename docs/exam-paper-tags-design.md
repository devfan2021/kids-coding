# 等级考试卷自定义标签设计

> 状态：已实现（2027-01-01）
> 日期：2027-01-01
> 范围：为等级考试卷（`data/papers/*.json`）增加可选 `paper.tags` 字段；在校验器、导入器、维护者基本信息编辑与列表卡片中打通；不新增数据库表/字段、不改变判分与答题逻辑。
> 关联文档：[paper-editor-design.md](paper-editor-design.md)、[settings-module-design.md](settings-module-design.md)、[exam-import-spec.md](exam-import-spec.md)、[ui-design.md](ui-design.md)

---

## 1. 背景与目标

信息素养卷已有 `paper.tags`（如「挑战题 / 小学高年级组 / 图形化」），可在「题库维护 → 试卷工作台 → 基本信息」用 chips 编辑器维护，并在试卷卡片上展示。等级考试卷（Scratch / Python 等）的 JSON 目前没有 `paper.tags`，维护者无法给整套卷加自定义标记（如「高频考点」「难度偏高」「含编程题」等）。

目标：

1. 等级考试卷 JSON 支持可选 `paper.tags: string[]`，与信息素养卷保持同一字段名与数据结构。
2. 维护者在 `/settings/review/[exam-slug]?tab=basic` 可以像信息素养卷一样增删标签、看到卡片实际展示预览；保存继续走「备份 → 原子写 JSON → validate_exam.py → seed → 本地 commit」链路，失败自动回滚。
3. 列表卡片（考级真题列表 / 预览列表）按统一规则隐藏与徽标重复的标签，展示其余标签。
4. 重新导入等级考试卷时可通过 `--tags` 传入标签；未传入时不改变现有 JSON 结构。
5. 不影响现有 9 套考级卷（字段可选，现有文件无需批量改动）、不新增迁移、不影响判分与历史成绩。

---

## 2. 现状梳理

| 环节 | 现状 | 本次改动 |
|---|---|---|
| 题库 JSON | 等级考试 `paper` 无 `tags` 字段；信息素养有 | 新增可选 `paper.tags` |
| 校验器 | `validate_exam.py` 不校验 `tags`（未知字段不报错，会静默通过） | 增加可选字段校验：类型、空值、重复 |
| 导入器 | `import_exam.py` 无 `--tags` 参数，输出不含 tags | 新增可选 `--tags`，提供时写入 `paper.tags`，不提供则不输出该字段 |
| DB / seed | `Paper.tags` 列已存在；`prisma/seed.ts` 对考级与信息素养统一读取 `paper.tags` 并写入 | 无需改 schema；seed 代码无需改动 |
| 适配器 / 卡片 | `toPaperCard` 原样透传 `meta.tags`；`PaperCard` 用 `splitPaperTags` 过滤重复后渲染 `#标签` | 卡片结构无需改动；`splitPaperTags` 补充考级重复规则（月份/年份） |
| 管理入口 | `updatePaperBasic` 与 `PaperBasicForm` 对 `moduleCode === "exam"` 禁止/隐藏 `tags` | 取消该限制，考级卷同样展示标签编辑器与预览 |
| 导入规范 | `docs/exam-import-spec.md` 未定义 `paper.tags` | 补可选字段契约与 `--tags` 说明 |

---

## 3. 数据契约

等级考试卷 `data/papers/<slug>.json` 的 `paper` 增加可选字段：

```json
{
  "paper": {
    "slug": "cie-python-l1-202609",
    "tags": ["高频考点", "含编程题"]
  }
}
```

规则（与 `validate_contest.py` 的 `validate_tags` 保持一致）：

- 字段**可选**：缺失等价于空数组；现有考级 JSON 不做批量改写。
- 若提供：必须是字符串数组；每个标签去首尾空白后非空；不能有重复标签（去空白后比较）。
- 允许空数组 `[]`（保存时清空全部标签即写入空数组）。
- 不新增长度/数量硬限制（与信息素养卷一致，避免两模块规则漂移；UI 在标签区给出简短填写提示）。
- 语义：管理员自定义的试卷级标记，仅用于列表展示与人工检索辅助；不参与判分、筛选排序、权限或统计口径。

---

## 4. 各层改动设计

### 4.1 校验器 `scripts/validate_exam.py`

在 `paper` 基础字段校验附近新增可选校验：

- 若 `"tags" in paper`：必须为 list；元素必须为 str；`strip()` 后非空；去空白后不得重复；
- 错误码建议：`paper.tags.type`、`paper.tags.item`、`paper.tags.empty`、`paper.tags.duplicate`，沿用现有 Report 错误风格；
- 字段缺失直接跳过（兼容历史卷与 fixture）；现有 `tests/fixtures/*.expected.json` 不含 tags 断言，无需改 fixture（硬约束 #6）。

### 4.2 导入器 `scripts/import_exam.py`

- 新增可选 CLI 参数 `--tags "高频考点,含编程题"`：
  - 逗号支持英文 `,` 与中文 `，` 分隔；逐项 trim、滤空、去重（与维护者表单输入体验一致）；
  - 提供该参数时在输出 `paper.tags` 写入清洗后的数组；未提供时不输出 `tags` 键（保持旧 JSON 形状，避免全量 diff）。
- 更新 `docs/exam-import-spec.md`：在 JSON 契约补充可选 `paper.tags`，在命令用法补充 `--tags`，并注明「重新导入会覆盖目标 JSON，若原卷已有标签需同步传入 `--tags` 或重新在后台补录」。
- 按解析器版本约定，导入器版本值同步递增（例如 `1.5 → 1.6`）；实现时同步 `AGENTS.md` §6 的解析器版本说明。

### 4.3 数据层 `lib/data/question-bank.ts`

- `PaperBasicPatchInput` 已包含 `tags?: string[]`；
- 取消 `normalizePaperBasic` 中「考级卷不支持修改标签」的限制（`groupCode / roundCode / setCode` 仍仅信息素养卷可改）；
- `tags` 校验沿用信息素养逻辑：字符串数组、trim、空标签报错、重复报错；考级卷允许清空（空数组）；
- `updatePaperBasic` 对考级卷写回 `doc.paper.tags`，其余链路（备份、原子写、校验、seed、commit、失败恢复）不变；
- 无数据库 schema 变更。

### 4.4 管理界面 `components/PaperBasicForm.tsx`

- 标签编辑区与预览对所有模块展示（去除 `isContest` 条件）：
  - chips 增删、回车/逗号添加、重复提示、已有「重置 / 保存基本信息」行为不变；
  - 预览文案按卡片规则显示最终可见标签与被自动隐藏标签。
- `splitPaperTags`（`lib/view/paper-tags.ts`）补考级重复规则：
  - 现有：模拟卷隐藏「模拟卷」；非 drill 隐藏 `${year}年` 与 `groupName(groupCode)`；
  - 新增：传入 `month` 与 `moduleCode`（或 `showMonth` 标记），当考级卷且 `month > 0` 时隐藏 `${month}月`（左侧徽标已展示月份）；`PaperCard` 与表单预览共用同一调用参数，避免预览与卡片不一致。
- 基本信息说明文案保持通用（标题、标签、年份、时长等），考级卷仍不展示组别/赛程/套数控件。

### 4.5 展示层

- 列表卡片（`PaperCard`）已通用渲染 `visibleTags`；考级卷添加标签后自动在元信息行显示为 `#标签` 胶囊，与信息素养卷视觉一致。
- 不在考级筛选表单（`/papers` 的科目/等级筛选）中加入标签筛选，也不改列表排序或统计；如后续需要可按标签检索另立需求。
- 答题页、结果页、练习记录、错题本等不展示试卷标签，本次不扩展。

---

## 5. 关键设计决策

| 编号 | 决策 | 结论 | 理由 |
|---|---|---|---|
| D1 | 字段形态 | 复用 `paper.tags: string[]`，与信息素养同构 | 复用 seed / adapters / PaperCard / PaperBasicForm 现有实现，降低维护成本 |
| D2 | 兼容性 | 字段可选；不批量修改现有 9 套考级 JSON | 不制造无意义 diff；未加标签的卷保持现状 |
| D3 | 校验规则 | 与 `validate_contest.py` 对齐，允许空数组；不加额外长度限制 | 防止两模块规则漂移；后续如需限制两模块一起改 |
| D4 | 标签写入路径 | 继续走 JSON 写回 + validate_exam + seed + commit，失败恢复备份 | 遵守「题库唯一事实来源是 JSON」与硬约束 #3/#4 |
| D5 | 导入器策略 | `--tags` 可选；未传不写字段；解析器版本递增并更新规范 | 不改变现有导入产物形状；支持新卷带标签导入 |
| D6 | 可见性规则 | 考级卡片隐藏与左侧徽标重复的 `${year}年`、`${month}月`；预览与卡片共用 `splitPaperTags` | 保证所见即所得，避免与年份/月份徽标重复 |
| D7 | 展示范围 | 本期仅列表卡片展示；不新增筛选/答题页/统计使用 | 控制范围，先完成标签维护闭环 |

---

## 6. 风险与缓解

- **校验器此前静默接受任意 `tags`**：新增校验可能让个别带脏数据的卷失败；当前 9 套卷均无 `tags` 字段，实施前全量跑 `python3 scripts/validate_exam.py --data data` 确认，若发现存量脏数据先人工核对（不自动改 fixture）。
- **重新导入丢标签**：导入命令不传 `--tags` 不会写标签，可能覆盖后台人工维护的标签；在导入规范里明确提示，并建议有标签的卷重新导入时带上 `--tags`。
- **预览与卡片不一致**：`splitPaperTags` 为唯一规则出口，`PaperCard` 与 `PaperBasicForm` 必须同时传入 `moduleCode/month`；补单测或浏览器回归核对。
- **权限与终端**：复用 `requireMaintainer` / `DesktopOnlyGate`，不新增入口；非 admin 不可达。

---

## 7. 验收标准

1. 现有 9 套考级卷在未编辑时：`validate_exam.py --data data` 全量通过、fixture 校验通过、列表中不出现标签、JSON 无变化。
2. 维护者打开考级卷（如 `cie-python-l1-202609`）基本信息页：可见标签编辑器；添加「高频考点」「含编程题」后保存成功，JSON 出现 `paper.tags`，seed 后 `Paper.tags` 更新，列表卡片显示 `#高频考点 #含编程题`，自动生成本地 commit。
3. 标签编辑中：重复标签被拦截并提示；添加 `2026年` / `9月` 时预览显示「已自动隐藏」且卡片实际不显示重复标签；清空全部标签保存后卡片无标签。
4. 非法输入（非字符串数组、空标签、重复标签）通过 `validate_exam.py` 或数据层校验被拒绝；保存失败时 JSON 恢复原样。
5. `python3 scripts/import_exam.py <source> --out .import/run --tags "标签A,标签B"` 输出含 `paper.tags`；不带 `--tags` 输出不含该字段；两次解析 `--compare` 一致、全量校验通过。
6. `npx tsc --noEmit`、`npm test`、`npm run build` 通过；管理员页面浏览器回归通过；非 admin 访问行为不变。
7. 实施后同步文档：`exam-import-spec.md`、`paper-editor-design.md`、`settings-module-design.md`、`feature-backlog.md`、`AGENTS.md` §6（解析器版本与题库能力描述）。

---

## 8. 实施拆分（评审通过后）

1. 校验器与导入器：`validate_exam.py` tags 校验；`import_exam.py --tags`、版本递增；`docs/exam-import-spec.md` 契约更新。
2. 数据层：`question-bank.ts` 放开考级 `tags` 写回并复用校验。
3. 界面层：`PaperBasicForm` 显示考级标签；`splitPaperTags` 补 `month` 隐藏规则并同步 `PaperCard`。
4. 文档同步与验证：按验收标准逐项回归，按功能拆分提交。
