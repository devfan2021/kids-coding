# 用户账号与角色设计文档

> 状态：已实现（2026-12-31；公开注册与找回密码不在范围内）
> 日期：2026-12-31
> 范围：从「单用户固定本机用户」演进到「账号分配制的多用户基础」——管理者分配账号、暂不支持公开注册；角色最简 learner / parent / admin；家长只读查看关联孩子。
> 关联文档：[architecture-hardening-design.md](architecture-hardening-design.md)、[architecture-review-2026-12-31.md](architecture-review-2026-12-31.md)、[review.md](review.md)、[plan.md](plan.md)、[feature-backlog.md](feature-backlog.md)

---

## 1. 背景与目标

现状：最初 `lib/auth.ts` 固定返回 `CURRENT_USER = { id: "local", nickname: "本机用户" }`，所有作答数据都以同一个 `userId` 落库。当前实现以账号分配制身份替代固定用户，并在仓储入口校验作答归属。

目标：

1. 建立真实用户身份，作为归属校验（P0）的**根基**：先设计用户/角色，再在其上实现归属校验，避免「固定 local + 后续替换」的补丁式方案。
2. 一期采用**账号分配制**：由管理者创建账号并分配角色，**不开放公开注册**（避免开放注册带来的安全与运营成本）。
3. 角色最简三档，覆盖「孩子做题、家长看进度、维护者管理」三类视角：**普通用户（learner）/ 家长（parent）/ 管理者（admin）**。
4. 保持 SQLite 与现有 `Attempt` / `Favorite` 等已带 `userId` 的数据模型，不引入 Postgres（遵守硬约束 #8）。

---

## 2. 角色与能力

| 角色 | `role` 值 | 核心能力 | 备注 |
|---|---|---|---|
| 普通用户 | `learner` | 做题、错题本、收藏、练习记录、在线编程（仅本人资源） | 默认角色 |
| 家长 | `parent` | 只读：查看**所关联孩子**的练习记录、成绩、备赛规划 | 不答题、不产生 Attempt |
| 管理者 | `admin` | 账号分配、题库纠错写回、数据备份/清理、纠错反馈处理 | 对应现有 `/settings` |

能力互斥、向下不继承：`admin` 不自动拥有孩子数据读权（除非显式关联或走全局管理接口）；`parent` 必须通过关联关系访问孩子数据。

### 2.1 游客态（未登录）

| 能力 | 游客（未登录） | learner（登录） |
|---|---|---|
| 浏览首页 / 试卷列表 / 题目预览（题干、选项，**不含答案与解析**） | ✅ | ✅ |
| 做题 / 交卷 / 保存进度 / 成绩 | ❌ | ✅ |
| 错题本 / 收藏 / 练习记录 | ❌ | ✅ |
| 在线编程草稿 / 提交 | ❌ | ✅ |

- 游客**只读**：可浏览与预览题目，不落库、不产生 `Attempt`。
- **不做「游客试做 + 登录后合并」**：游客不持久化任何做题数据，登录前的内容不迁移、不合并。
- 登录后即可完整做题；管理员预先分配账号，避免游客为「体验而做」的脏数据进入正式记录。

---

## 3. 数据模型变更

现有 `User` 表基本够用，做最小增量：

```prisma
model User {
  id           String   @id @default(cuid())
  username     String   @unique @default("local") // 登录账号，不要求邮箱
  email        String?  @unique
  nickname     String
  role         String   @default("learner") // learner | parent | admin
  passwordHash String?                        // 新增：账号分配制，管理者设初始密码
  isActive     Boolean  @default(true)       // 新增：停用账号
  authVersion  Int      @default(0)          // 密码/角色/状态变更时使旧会话失效
  createdAt    DateTime @default(now())
  updatedAt    DateTime @default(now()) @updatedAt
  // 关系：attempts / favorites / drafts / submissions / questionReports 保持不变
  guardianOf   GuardianLink[] @relation("guardian")
  childrenOf   GuardianLink[] @relation("child")
}

model GuardianLink {
  id         String   @id @default(cuid())
  guardianId String   // parent 账号 id
  childId    String   // learner 账号 id
  createdAt  DateTime @default(now())
  guardian   User     @relation("guardian", fields: [guardianId], references: [id], onDelete: Cascade)
  child      User     @relation("child", fields: [childId], references: [id], onDelete: Cascade)

  @@unique([guardianId, childId])
  @@index([childId])
}
```

变更点：

1. `role` 增加 `parent`（现有 `learner` / `admin` 保留）。
2. 新增 `passwordHash`（可空，兼容现有无密码数据）。
3. 新增 `isActive`（停用账号，登录校验时拦截）。
4. 新增 `GuardianLink` 表达家长-孩子多对多关联。

---

## 4. 认证与会话

1. **认证边界集中 `lib/auth.ts`（唯一入口）**：
   - `getCurrentUser()`：从 httpOnly signed cookie 会话读当前用户；未登录返回 `null`。
   - `requireUser()` / `requireLearner()`：未登录或角色不符时拒绝操作。
   - `requireMaintainer()`：`role === "admin"`。
   - `requireParentOf(childId)`：`role === "parent"` 且存在对应 `GuardianLink`。
2. **会话方案**：轻量 httpOnly + HMAC 签名 cookie（存 userId、过期时间与 authVersion），服务端每次校验账号状态；不引入完整 Auth.js。
3. **密码**：管理者创建账号时设置初始密码，用户登录后可修改；使用 Node `crypto.scrypt`、随机盐和恒时比较。
4. **登录入口**：`/login` 账号 + 密码登录，首页提供登出与密码修改；learner 与 parent 共用入口，按角色路由。
5. **账号维护**：`/settings/users` 由 admin 创建账号、分配角色、停用账号与维护家长关联；不提供公开注册。

---

## 5. 归属校验（与 P0 的衔接）

归属校验落在用户模型之上，替代 `architecture-hardening-design.md` §3.1 中「固定 local 用户」的描述：

- 仓储方法统一用服务端解析的当前 userId；作答资源按 `{ id: attemptId, userId }` 条件读取。
- 家长只读接口用 `requireParentOf(childId)` 校验关联，不靠 userId 前缀推断。
- 管理者全局能力用 `requireMaintainer()`，不依赖「仅 PC 隐藏入口」。

---

## 6. 现有数据迁移

当前所有 `Attempt` / `Favorite` / 草稿 / 提交 / 纠错反馈的 `userId` 均为 `"local"`。迁移策略：

1. `npm run user:bootstrap` 首次初始化 admin；设置 `BOOTSTRAP_ADMIN_USERNAME`、`BOOTSTRAP_ADMIN_NICKNAME`、`BOOTSTRAP_ADMIN_PASSWORD` 后运行，脚本拒绝覆盖已有启用 admin。
2. 初始 admin 沿用历史用户 id `local`，提升该 User 记录角色并设置用户名/密码，因此所有 `userId = "local"` 记录仍保持原关系，不执行全表重写。
3. 之后新建的 learner / parent 账号均由 `/settings/users` 创建。

> 若未来决定更换初始用户 id，迁移脚本必须覆盖全部含 `userId` 的表：`Attempt`、`Favorite`、`ScratchDraft`、`ScratchSubmission`、`PythonDraft`、`PythonSubmission`、`QuestionReport`。

---

## 7. 设计决策

| 编号 | 决策 | 结论 | 理由 |
|---|---|---|---|
| U1 | 是否开放注册 | 否，账号分配制 | 一期用户是自家孩子/家长，管理者分配即可；避免开放注册的安全/运营成本 |
| U2 | 角色范围 | `learner` / `parent` / `admin` 三档 | 覆盖「做题 / 看进度 / 维护」三类视角；后续可加 `teacher` |
| U3 | 存储 | 继续 SQLite，不引入 Postgres | 账号量小，硬约束 #8 |
| U4 | 会话方案 | httpOnly signed cookie，不接 Auth.js | 场景简单；`lib/auth.ts` 保持唯一边界，后续可替换 |
| U5 | 家长-孩子关联 | `GuardianLink` 显式关联 | 不靠 id 前缀推断，可审计、支持多孩/多家长 |
| U6 | 历史 `local` 数据 | bulk 迁移到初始 admin 账号 | 一次性、迁移前备份、失败回滚 |
| U7 | 与 P0 归属校验的顺序 | 先落用户/角色模型，再在其上实现归属校验 | 归属校验的「当前用户」必须来自真实身份，而非补丁 |
| U8 | 登录名 | 单独的唯一 `username`，邮箱保持可选 | 家庭账号不一定有邮箱；昵称也不应承担唯一性 |
| U9 | 密码哈希 | Node `crypto.scrypt`，随机盐与内存上限、恒时比较 | 无原生依赖，使用标准库密码 KDF |
| G1 | 游客能否看题 | 可只读浏览与预览（题干/选项，不含答案/解析） | 降低体验门槛，不泄露判分口径 |
| G2 | 游客能否做题 | 首期不能；完整做题需登录 | 避免游客试做产生的判分快照/错题/计时一致性成本 |
| G3 | 游客做题数据是否本地保存并在登录后合并 | 不保存、不合并 | 判分快照/错题/收藏/计时依赖服务端一致性，localStorage 合并易脏数据、回归成本高 |
| G4 | 游客试做（可选增强） | 留待 v2；若做则走服务端匿名判分接口（不落库、不下发标准答案） | 保持判分收敛，不破坏「exam 不下发答案」约束 |

---

## 8. 验收标准

- [x] 管理者可创建/停用账号、分配角色、设置初始密码；无公开注册入口。
- [x] learner 登录后只能读写自己的 Attempt / 收藏 / 草稿 / 提交；伪造他人 attemptId 在服务端被统一拒绝或按不存在处理。
- [x] parent 登录后只读查看所关联孩子练习记录与成绩汇总，不能访问未关联孩子或答题。
- [x] admin 可访问 `/settings` 全部能力；非 admin 的页面、动作与备份下载由服务端拒绝。
- [x] 游客可浏览试卷列表与题目预览（题干/选项），不可见答案/解析，不产生做题数据。
- [ ] 初始管理员提升及历史数据保留需按部署文档在目标数据库演练；本地类型检查、构建与题库校验通过。

---

## 9. 非目标（本期不做）

- 开放注册、自助找回密码、邮箱验证、验证码。
- Postgres / 权限后台完整 UI（一期账号分配可用 CLI 或 `/settings` 内管理页）。
- 组织/班级/学校等更复杂的层级关系。
- 把 `parent` 做成可答题角色（家长只读，不产生 Attempt）。
- 游客做题数据本地保存与登录后合并。
