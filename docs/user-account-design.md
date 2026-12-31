# 用户账号与角色设计文档

> 状态：设计中（待评审）
> 日期：2026-12-31
> 范围：从「单用户固定本机用户」演进到「账号分配制的多用户基础」——管理者分配账号、暂不支持公开注册；角色最简 learner / parent / admin；家长只读查看关联孩子。
> 关联文档：[architecture-hardening-design.md](architecture-hardening-design.md)、[architecture-review-2026-12-31.md](architecture-review-2026-12-31.md)、[review.md](review.md)、[plan.md](plan.md)、[feature-backlog.md](feature-backlog.md)

---

## 1. 背景与目标

现状：`lib/auth.ts` 固定返回 `CURRENT_USER = { id: "local", nickname: "本机用户" }`，`User.role` 只有 `learner | admin` 且未被真正使用。工程架构评审 P0 指出「固定本机用户掩盖了资源归属越权」——所有做题数据都以同一个 `userId` 落库，无法区分是谁做的。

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
  email        String?  @unique
  nickname     String
  role         String   @default("learner") // learner | parent | admin
  passwordHash String?                        // 新增：账号分配制，管理者设初始密码
  isActive     Boolean  @default(true)       // 新增：停用账号
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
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
   - `getCurrentUserId()`：从 httpOnly signed cookie 会话读用户 id；未登录返回 `null`（不再是固定 `"local"`）。
   - `requireUser()`：未登录抛 `FORBIDDEN`。
   - `requireMaintainer()`：`role === "admin"`。
   - `requireParentOf(childId)`：`role === "parent"` 且存在对应 `GuardianLink`。
2. **会话方案**：轻量 httpOnly + signed cookie（存 userId + 过期时间），服务端校验；**不引入完整 Auth.js**（后续可平滑替换）。
3. **密码**：管理者创建账号时设置初始密码（或生成临时密码），用户登录后可修改；密码用 bcrypt/argon2 哈希存储。
4. **登录入口**：新增 `/login`（账号 + 密码登录、登出）；learner 与 parent 共用同一登录入口，按角色路由到各自首页。

---

## 5. 归属校验（与 P0 的衔接）

归属校验落在用户模型之上，替代 `architecture-hardening-design.md` §3.1 中「固定 local 用户」的描述：

- 仓储方法统一 `findFirst({ where: { id: xxx, userId: getCurrentUserId() } })`。
- 家长只读接口用 `requireParentOf(childId)` 校验关联，不靠 userId 前缀推断。
- 管理者全局能力用 `requireMaintainer()`，不依赖「仅 PC 隐藏入口」。

---

## 6. 现有数据迁移

当前所有 `Attempt` / `Favorite` / 草稿 / 提交 / 纠错反馈的 `userId` 均为 `"local"`。迁移策略：

1. 首次初始化时创建初始 `admin` 账号（nickname 取「管理员」，初始密码由环境变量或首次启动引导设置）。
2. 历史 `userId = "local"` 的数据一次性 bulk 更新到初始 admin 账号 id（迁移前自动热备份，失败可回滚）。
3. 之后新建的 learner / parent 账号均走账号分配流程。

> 迁移脚本需覆盖全部含 `userId` 的表：`Attempt`、`Favorite`、`ScratchDraft`、`ScratchSubmission`、`PythonDraft`、`PythonSubmission`、`QuestionReport`。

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
| G1 | 游客能否看题 | 可只读浏览与预览（题干/选项，不含答案/解析） | 降低体验门槛，不泄露判分口径 |
| G2 | 游客能否做题 | 首期不能；完整做题需登录 | 避免游客试做产生的判分快照/错题/计时一致性成本 |
| G3 | 游客做题数据是否本地保存并在登录后合并 | 不保存、不合并 | 判分快照/错题/收藏/计时依赖服务端一致性，localStorage 合并易脏数据、回归成本高 |
| G4 | 游客试做（可选增强） | 留待 v2；若做则走服务端匿名判分接口（不落库、不下发标准答案） | 保持判分收敛，不破坏「exam 不下发答案」约束 |

---

## 8. 验收标准

- [ ] 管理者可创建/停用账号、分配角色、设置初始密码；无公开注册入口。
- [ ] learner 登录后只能读写自己的 Attempt / 收藏 / 草稿 / 提交；伪造他人 attemptId 被拒绝（返回 FORBIDDEN，不泄露资源是否存在）。
- [ ] parent 登录后可只读查看所关联孩子的练习记录与成绩，不能看未关联孩子，不能答题。
- [ ] admin 可访问 `/settings` 全部能力；非 admin 访问被拒绝（服务端校验，非仅前端隐藏）。
- [ ] 游客可浏览试卷列表与题目预览（题干/选项），不可见答案/解析，无做题/交卷/错题/收藏/记录入口。
- [ ] 历史 `local` 数据迁移后归属初始 admin，且 `npx prisma db push`、`npx tsc --noEmit`、`npm run build`、`npm run validate:data`、`vitest run` 通过。

---

## 9. 非目标（本期不做）

- 开放注册、自助找回密码、邮箱验证、验证码。
- Postgres / 权限后台完整 UI（一期账号分配可用 CLI 或 `/settings` 内管理页）。
- 组织/班级/学校等更复杂的层级关系。
- 把 `parent` 做成可答题角色（家长只读，不产生 Attempt）。
- 游客做题数据本地保存与登录后合并。
