# 一期待完善功能清单（账号分配制）

> 状态同步：**2026-12-31**（按 `main @ 49cd23b` 与当前代码逐项复核）
> 用途：记录当前产品值得做但尚未实现的功能，供后续逐项审核、排期与验收。
> 范围：账号分配制登录、三类角色与基础数据隔离已上线；公开注册、找回密码、Postgres 与完整 RBAC 不在当前范围。
> 维护约定：功能上线、口径变化或状态调整时，必须在同一次改动中同步更新本文件，不允许保留过期的「未实现」记录。
> 关联文档：[plan.md](plan.md)、[review.md](review.md)、[optimization-backlog.md](optimization-backlog.md)、[contest-import-spec.md](contest-import-spec.md)

## 状态说明

| 状态 | 含义 |
|---|---|
| 待审核 | 需要确认是否做、优先级和验收标准 |
| 待排期 | 已确认要做，等待实施 |
| 实施中 | 正在开发 |
| 部分完成 | 已上线可用部分，仍有明确剩余子项 |
| 已完成 | 已上线并验证 |
| 暂不做 | 评估后暂不纳入一期 |

## 第一优先级：补齐学习闭环

| 编号 | 功能 | 场景 / 价值 | 依赖 / 备注 | 状态 |
|---|---|---|---|---|
| FEAT-001 | 练习记录页 `/me` | 查看历史作答、得分、用时、状态；未交卷的可继续答题；家长可看学习进度 | `Attempt` / `AttemptAnswer` 数据已齐全，页面已上线 | 已完成 |
| FEAT-002 | 试卷卡片显示个人进度 | `/papers` 列表显示「未开始 / 进行中 / 最高分 / 最近得分」，进行中的卷提供「继续答题」入口 | 已按 `userId + paperId` 聚合；考级与信息素养列表均已接入 | 已完成 |
| FEAT-003 | 错题重练 | 从错题本一键生成一次练习或重做入口，形成「练 → 看结果 → 刷错题 → 再练」闭环 | 已按试卷聚合错题，进入 `practice` 模式重练；practice 不计入错题本 | 已完成 |
| FEAT-004 | 交卷幂等与判分快照统一 | 防止重复交卷覆盖分数/用时；统一逐题 `isCorrect` 与总分口径 | `submit()` 已加状态幂等、条件更新与判分快照回写（review S2/D1） | 已完成 |
| FEAT-005 | 倒计时服务端校准与过期提示 | 以 `startedAt` / 已用时长校准剩余时间；过期后先提示，不直接自动交卷，给查看已答内容的入口 | 已接入 elapsed API、`visibilitychange` 校准与超时提示条（review F1/F2） | 已完成 |

### 验收要点（已完成项）

- **FEAT-001**：`/me` 按时间倒序列出全部作答；区分进行中与已交卷；能跳转结果页或继续答题；空状态有引导。
- **FEAT-002**：列表页每卷展示个人状态；已练过的卷能看到最高分/最近一次得分；进行中的卷可直接续答。
- **FEAT-003**：错题本可发起重练；重练生成的 attempt 与正常作答一致可交卷、可看结果；错题计数口径不重复累加。
- **FEAT-004**：同一 attempt 重复调用交卷返回原结果，不覆盖 `submittedAt / score / elapsedSec / correctCount`；结果页逐题对错与总分一致。
- **FEAT-005**：刷新、切后台、Pad 横竖屏旋转后剩余时间不漂移；过期打开先显示超时提示，用户主动交卷后才落库。

## 第二优先级：练习体验

| 编号 | 功能 | 场景 / 价值 | 依赖 / 备注 | 状态 |
|---|---|---|---|---|
| FEAT-006 | `practice` 顺序练习模式 | 日常按题练习，即时判分并展开解析；与整卷模考的 `exam` 模式互补 | 已上线 `?mode=practice`，错题重练与信息素养刷题集均使用该模式 | 已完成 |
| FEAT-007 | 同卷多编程题切换 | 从 `/lab` 直接切换本卷其他编程题，不必退出重进 | 已在 Scratch/Python 编辑器顶栏与题目抽屉加入切换器，草稿仍按「用户 + 题目」一份 | 已完成 |
| FEAT-008 | PWA | 添加到主屏、全屏启动，减少 Pad 浏览器地址栏干扰 | manifest、图标、Service Worker、离线提示页与注册组件已上线 | 已完成 |
| FEAT-009 | 结果页统计 | 按题型正确率、错题分布等统计，帮助定位薄弱环节 | 题型统计已上线；知识点薄弱项依赖题库 `kpCode` 标注，尚未实现 | 部分完成 |
| FEAT-010 | 结果页打印 / 导出 | 家长签字、线下复习使用 | 已提供「打印 / 导出 PDF」工具栏，打印前自动展开解析 | 已完成 |

### 验收要点（已完成项）

- **FEAT-006**：答题页支持 `?mode=practice`；选择后即时显示对错与解析；交卷/统计口径与 `exam` 区分；`exam` 接口仍不泄露答案。
- **FEAT-007**：`/lab` 内可切换本卷编程题；切换后题干、草稿、提交状态随之切换；关闭仍回到原题。
- **FEAT-008**：manifest、Service Worker、离线提示页、图标与注册逻辑已实现；真实 Pad 添加到主屏的系统级走查仍建议人工确认。
- **FEAT-009**：结果页展示题型正确率与错题分布；数据与逐题结果一致。知识点维度待题库补标后另排期。
- **FEAT-010**：结果页可打印/导出 PDF，布局完整、不截断题目与解析。

## 第三优先级：稳定性与运维

| 编号 | 功能 | 场景 / 价值 | 依赖 / 备注 | 状态 |
|---|---|---|---|---|
| FEAT-011 | SQLite 安全热备份与定时备份 | 避免运行中直接 `cp` 拷到半写库；防止错题、草稿、提交记录丢失 | 已使用 `scripts/backup_sqlite.py`（SQLite 在线 Backup API + 完整性校验）；deploy 前备份 + `backup-db.sh` 与 systemd timer 模板已提供（review O1） | 已完成 |
| FEAT-012 | `BASE_PATH` 单一事实源 | 现在散落 `.env`、`next.config.mjs`、`lib/base-path.ts`、`deploy.sh`、`ecosystem.config.cjs` 与 nginx，改一处漏一处 404 | 代码侧已统一从 `.env` / 环境变量读取；nginx location 仍需与 `.env` 一致（已在 deploy/README 说明） | 已完成 |
| FEAT-013 | 收藏移除语义修正 | `removeFavoriteAction` 实际调用 `toggleFavorite`，收藏已删时再次触发会反向新增 | 已拆分为幂等的 `addFavorite` / `removeFavorite`（review F4） | 已完成 |
| FEAT-014 | 设置入口（仅 PC） | 清理做题记录（全量 + 二次确认）、数据备份与下载、题目纠错审核与在线入库 | 已在 `/settings` 上线；入口为首页齿轮 icon（≥1024px 显示），设计见 [settings-module-design.md](settings-module-design.md) | 已完成 |
| FEAT-015 | 题目纠错反馈闭环 | 学生在结果页/答题页提交纠错，维护者在后台看到带来源的待处理队列，修复题目后自动标记已修正或归档无需修改 | 新增 `QuestionReport` 数据模型与反馈组件；处理复用 `saveQuestionAction` 同一套 JSON 写回/校验/seed 流程，设计见 [question-correction-design.md](question-correction-design.md) | 已完成 |
| FEAT-018 | 等级考试卷自定义标签 | 等级考试卷 JSON 无 `paper.tags`，管理员无法给整套考级卷加自定义标记并在卡片展示 | `data/papers/*.json` 增加可选 `paper.tags`；`validate_exam.py` 校验类型/空值/重复；`import_exam.py` 支持 `--tags`；`updatePaperBasic` 与基本信息表单允许考级卷编辑标签，卡片按共用隐藏规则展示；设计见 [exam-paper-tags-design.md](exam-paper-tags-design.md) | 已完成 |
| FEAT-017 | 试卷基本信息在线编辑与工作台重构 | 管理员改标题、标签、年份/组别/赛程/套数/时长等试卷级信息需手改 JSON；试卷页简单信息与复杂题目编辑混在一起；题库维护首页平铺且反馈与维护混杂 | `/settings/review` 首页拆为「试卷维护（分类入口 → 分类试卷列表）」与「纠错反馈（按卷归组）」；`/settings/review/[slug]` 改为三 tab 工作台（基本信息 / 题目内容 / 纠错反馈），基本信息表单走写 JSON → 校验 → seed → commit 链路，失败回滚；设计见 [paper-editor-design.md](paper-editor-design.md) 与 [settings-module-design.md](settings-module-design.md) | 已完成 |
| FEAT-016 | 工程加固阶段一至三 | 交卷成绩不可随题库纠错漂移；仓储超大单例；文件与元数据不一致；schema 无迁移历史；错误结构不统一；缺少自动化测试 | 交卷快照 + `Paper.contentHash`、`lib/data` 领域仓储拆分、文件补偿 + `cleanup_orphans.py` + 备份 `--uploads` 校验、Prisma Migrate（0001/0002）、`AppError`/`ActionResult` 统一错误、vitest（4 文件 18 用例）；设计见 [architecture-hardening-design.md](architecture-hardening-design.md) | 已完成 |

### 验收要点（已完成项）

- **FEAT-011**：备份文件可在新库直接恢复；备份期间不阻塞答题；保留最近 N 份并清理过期备份。
- **FEAT-012**：修改 `BASE_PATH` 时只改 `.env`（以及服务器 nginx location），构建与部署代码不再维护重复默认值；现有部署不受影响。
- **FEAT-013**：取消收藏接口幂等，重复调用不会重新收藏；收藏页状态与数据库一致。
- **FEAT-014**：设置入口仅 PC 可见；清理做题记录需输入确认且保留收藏；备份可生成/下载；题目纠错写回 JSON 后经校验与 seed 入库，失败自动回滚。
- **FEAT-015**：结果页与答题页每题可提交纠错反馈（来源、类型、描述、已提交状态）；后台 `/settings/review` 汇总待处理队列与各卷/各题数量；单题页保存修正后对应 pending 反馈标为已修正并记录处理说明，校验失败时反馈保持待处理；可标记无需修改并重新打开；清理做题记录不删除反馈。
- **FEAT-017**：`/settings/review/[slug]` 三 tab 可用 URL 直达；基本信息仅白名单字段可改，slug/module/kind/completeness/status/totalScore 只读；标签预览与卡片实际展示一致；保存失败恢复原 JSON、成功入库并生成本地 commit；无变更不提交。
- **FEAT-016**：跨用户 `attemptId` 被拒；重复交卷幂等；题库修改重新 seed 后历史结果页分数与解析不变并提示题库更新；`npm test` 通过；草稿/提交元数据写失败不留可查询记录；孤立文件可预览/清理，备份校验 `.uploads` 对应关系；空库与旧库均可 `prisma migrate deploy`；server action 与 route handler 统一返回 `{ code, message }` 错误。

## 已完成补充（2026-12-31）

- **信息素养模拟卷**：已入库 5 套 2026 小学高年级组挑战题模拟卷（模拟一至五卷，共 65 题），`/contest/mock` 不再为空；来源不详，按模拟卷归档并标注待人工确认。
- **用户态与权限基础**：上线登录/登出、密码修改、admin 账号分配与停用、家长-孩子关联、访客只读预览、作答归属校验与 admin server-side 权限。历史 `local` 数据由引导脚本原 id 提升给初始 admin，详见 `user-account-design.md`。
- **工程加固阶段一至三**：交卷成绩快照不可变、vitest 自动化测试、领域仓储拆分、文件补偿与备份校验、Prisma Migrate、统一错误结构全部落地，详见 [architecture-hardening-design.md](architecture-hardening-design.md)。

## 当前剩余事项（2026-12-31）

| 事项 | 说明 | 状态 |
|---|---|---|
| FEAT-009 剩余：知识点维度统计 | 结果页目前只有题型统计；需先完成题库 `kpCode` 标注，再做薄弱知识点聚合与专项练习 | 待题库标注 |
| 可视化导入新卷校对页 `/admin/import` | 当前使用 `import_exam.py` / `import_contest.py` + 校验器 + 人工校对；已入库题目的纠错已在 `/settings/review` 支持 | 暂不纳入一期 |
| 2025 小低组初赛真题 | `data/contest/pending.json` 已登记；原文件为整页扫描图且无答案，暂未入库 | 待补资料 |
| 信息素养导入器扩展 | 目前支持结构化 JSON / MHTML；docx、PDF、二进制 doc 分支待拿到样本后评估 | 待评估 |
| Scratch 运行态动态评分 | 见 [optimization-backlog.md](optimization-backlog.md) OPT-002；当前仅静态检查 `project.json` | 待评估 |
| 其他赛道在线编程 | `/lab` 已支持 Scratch / Python，C++ 等科目仍提示暂未接入 | 待评估 |
| 工程加固阶段四 | HTML 标签渲染 R1 与图片 `alt` R2、题目本体 ID 拆分 D3、Scratch 运行态动态评分 OPT-002 | 按需评估 |
| 历史空快照作答 | 上线快照前的历史 attempt 仍回退当前题库展示（不重算、不迁移），必要时另行评估补历史快照 | 低优先 |

## 暂不纳入一期

| 事项 | 原因 | 重新评估条件 |
|---|---|---|
| 公开注册、自助找回密码、Postgres、完整 RBAC | 当前账号分配制已覆盖一期家庭使用；暂缓开放注册与更重型权限系统 | 需要开放用户自助注册、规模化管理或更高并发时 |
| `/admin/import` 可视化后台 | 现有脚本 + `preview.html` + 校验器已够用 | 非技术用户需要自助录题时 |
| 随机组卷、专项练习 | 一期规划明确不做 | 题库量与真实练习需求稳定后 |
| CCF / 更多科目 | 先聚焦电子学会现有题库与信息素养图形化 | 对应科目真题与解析稳定产出后 |
| Scratch 运行态动态评分（OPT-002） | 投入大、误判风险高，人工确认分更稳 | 静态检查误判明显且评分标准足够确定时 |
| 按知识点聚合薄弱项 | 题库 `kpCode` 目前为空，需先完成知识点标注 | 题库补标知识点后 |

## 审核记录

| 日期 | 审核内容 | 结论 / 备注 |
|---|---|---|
| 2026-12-29 | 初版整理 | 待逐项确认优先级、范围与验收标准 |
| 2026-12-31 | 按 `49cd23b` 后代码与线上状态同步 | FEAT-001~008、FEAT-010~013 已完成；FEAT-009 题型统计完成、知识点统计待标注；补充「当前剩余事项」与文档同步维护约定 |
| 2026-12-31 | 设置模块上线 | 新增 FEAT-014 已完成（入口/清理/备份/题目纠错入库）；`/admin/import` 范围调整为「导入新卷」 |
| 2026-12-31 | 工程加固阶段一至三 | 新增 FEAT-016 已完成（交卷快照、测试基建、仓储拆分、文件补偿、Prisma Migrate、错误结构统一）；剩余事项仅保留阶段四与内容/体验项 |
