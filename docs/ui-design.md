# UI 视觉改版设计（图标与色彩语义）

> 状态：P0/P1/P2 已实现（首页、`/exam`、信息素养、答题/结果、记录/错题/收藏、设置、家长规划、在线编程均已接入图标与色彩语义）。
> 评审背景：站点整体偏纯文字、单一紫蓝主色、卡片同质，缺少图标与色彩语义。本文件是视觉改版的唯一设计契约；改动页面配色或图标语义时，先更新本文。

## 1. 背景

站点面向 7–15 岁孩子与家长，当前视觉问题：

1. **无图标系统**：入口、返回、进入全靠文字箭头 `→` / `←` 与个别手写 SVG，可扫读性差，动作意图不明确。
2. **单一主色**：`--color-brand: #4b3fe3` 一色到底，模块（考级 / 信息素养）、科目（Scratch / Python / C++ / 机器人）、答题状态没有色彩区分。
3. **卡片同质**：所有入口都是「白底 + 灰边 + 文字」，缺少焦点与层级。
4. **缺品牌识别**：无 logo / 主视觉。

## 2. 设计原则

| 原则 | 说明 |
|---|---|
| 双受众 | 孩子看图标与颜色，家长看层级与数据；图标选线性 lucide 风格（stroke 1.8，与现有齿轮 SVG 一致） |
| 色彩即语义 | 模块、科目、状态各有一色；每色承载信息，不新增纯装饰色 |
| 克制动效 | hover 微升 + 阴影即可；尊重 `prefers-reduced-motion`；不用花哨渐变/动画 |
| 配置收敛 | 模块色 / 科目色 / 图标沉淀进 `config/`（对齐 `AGENTS.md` 硬约束 #7），不散落页面 |

## 3. 色彩语义

在现有 `--color-brand: #4b3fe3` 基础上扩展 6 色语义（值存 `config/`，不新增全局 CSS 变量）：

| 语义 | 色值 | 用在哪 |
|---|---|---|
| 品牌紫蓝 | `#4b3fe3` | 主按钮、考级模块、选中态 |
| 信息素养青 | `#14b8a6` | 信息素养模块卡、/contest 相关 |
| Scratch 橙 | `#f59e0b` | Scratch 科目 chip、/lab |
| Python 蓝 | `#0ea5e9` | Python 科目 chip、/lab |
| C/C++ 靛 | `#6366f1` | C/C++ 科目 chip |
| 机器人绿 | `#10b981` | 机器人科目 chip |

状态色沿用现有 `--color-good`（对/完成）、`--color-warn`（提醒/收藏），新增答错红 `#f43f5e`（P1 答题反馈时启用）。

## 4. 图标体系

- 依赖：`lucide-react`（Next 15 + React 19 兼容、SSR 安全、线性风格统一）。
- 统一出口：`components/Icon.tsx` 维护「名称 → 组件」显式注册表（不 `import *`，保持 tree-shake）。新增图标 = 在该文件注册表加一行。
- 默认规格：`strokeWidth=1.8`、`size=16`（与旧手写齿轮 SVG 一致）。
- 语义映射（已实现 P0 的加粗）：

| 语义 | 图标名 (lucide) | 用在哪 |
|---|---|---|
| 考级 / 等级考试 | `graduation-cap` | 首页模块卡、/exam |
| 信息素养 | `lightbulb` | 首页模块卡、/contest |
| 真题练习 | `file-text` | 栏目卡（P1） |
| 刷题 | `zap` | contest 刷题入口（P1） |
| 模拟题 | `timer` | contest 模拟入口（P1） |
| 赛事说明 | `book-open` | contest 内容栏（P1） |
| 规则视频 | `play-circle` | contest 视频栏（P1） |
| 官方文件 | `file-down` | contest 资料栏（P1） |
| Scratch / Python / C++ / 机器人 | `puzzle` / `terminal` / `braces` / `bot` | 科目 chip、/lab |
| 练习记录 / 错题本 / 收藏 | `history` / `x-circle` / `star` | 首页快捷入口 |
| 家长入口 / 设置 | `users` / `settings` | 顶栏 |
| 正确 / 错误 / 计时 / 续答 | `check-circle` / `x-circle` / `timer` / `rotate-ccw` | 答题卡与反馈（P1） |
| 前进 / 返回 | `arrow-right` / `chevron-left` | 按钮与返回 |

## 5. 组件与质感规范

- **卡片**：`rounded-2xl`(16px) + 白底灰边；图标底用「模块/科目色 8% 透明底 + 实色图标」（透明底用 hex 追加 `14` 实现，如 `#4b3fe314`）。
- **按钮 / chip**：圆角 `rounded-full`；chip 选中态用对应语义色实底 + 白字；无语义色的筛选 chip 沿用 `bg-brand`。
- **hover**：`-translate-y-0.5` + `shadow-sm`，≤150ms；卡片类仅 `hover:border-<色>/40` 即可。
- **数字对齐**：分数、题号、计时用 `tabular-nums`。

## 6. 改造范围与状态

| 优先级 | 范围 | 状态 |
|---|---|---|
| P0 | 首页（模块卡图标化、快捷入口图标、顶栏图标、CTA 箭头）+ 考级入口 `/exam`（科目色 chip、返回/CTA 图标） | ✅ 已完成 |
| P0 | 答题页按试卷主题色（信息素养青 / 科目色）渲染，返回与操作图标化，答错状态统一用 `rose`（#f43f5e） | ✅ 已完成 |
| P1 | 结果页（分数/正确率按正确率语义上色、对错图标）+ /me /wrong /favorites 列表图标与空状态（错题 rose / 收藏 amber） | ✅ 已完成 |
| P1 | /settings 三功能卡图标（trash / download / pencil）+ /contest 栏目卡图标与分组徽章 | ✅ 已完成 |
| P2 | 家长规划按模块色渲染（含时间线当前阶段）+ 全站返回/进入箭头替换为图标 | ✅ 已完成 |

**主题色作用域**：`lib/view/theme.ts` 的 `accentTheme(color)` 在页面根节点覆盖 `--color-brand` 与 `--color-brand-soft`，子树内既有的 `bg-brand / text-brand / border-brand / bg-brand-soft` 工具类自动继承模块色或科目色；`paperAccent()` 统一按「信息素养取模块青、考级取科目色」计算主题色。

## 7. 决策记录

- **选 lucide-react 而非手写 SVG**：统一线性风格、SSR 安全、按需 tree-shake；手写 SVG 只保留极少数无对应语义的场景。
- **图标名存 config、组件存 registry**：config 里只存字符串名，`components/Icon.tsx` 显式映射，兼顾「配置收敛」与「tree-shake」。
- **动态色用内联 style 而非 Tailwind 类**：config 里的 hex 是运行时数据，Tailwind 无法静态生成，用 `style={{ backgroundColor: color + "14", color }}` 处理透明底与实色。

## 8. 验收标准

- [x] `npm run build` 通过。
- [x] 首页两个模块卡显示模块色图标底与图标；练习记录 / 错题本 / 收藏 / 家长 / 设置均有图标。
- [x] `/exam` 科目 chip 显示科目色图标，选中态为科目色实底；返回与 CTA 按钮为图标箭头。
- [x] 图标未破坏原交互（链接跳转、选中态、hover）。
- [x] 信息素养相关页统一为青色主题；考级列表/答题/结果页按科目色渲染；错题本 rose、收藏夹 amber。
- [x] 全站返回/进入箭头已替换为 `chevron-left` / `arrow-right` 图标，无文字箭头残留。
- [ ] 手机与 Pad 横竖屏走查全站（改版完成后补人工验收）。
- [x] 确认 `prefers-reduced-motion` 下无位移动效（仅 hover 颜色/阴影，未引入位移动效）。
