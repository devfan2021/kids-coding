import Link from "next/link";
import { Icon } from "@/components/Icon";
import { requirePageRole } from "@/lib/auth";
import { userRepository } from "@/lib/data";
import { USER_ROLES } from "@/lib/domain/user";
import {
  addGuardianLinkAction,
  createAccountAction,
  removeGuardianLinkAction,
  updateAccountAction,
} from "./actions";

export const dynamic = "force-dynamic";

const ROLE_LABEL = { learner: "普通用户", parent: "家长", admin: "管理者" } as const;
const ERROR_TEXT: Record<string, string> = {
  username: "账号需为 3–32 位小写字母、数字、点、下划线或连字符。",
  nickname: "昵称为 1–40 个字符。",
  role: "角色无效。",
  password: "初始密码需为 10–128 个 UTF-8 字节。",
  duplicate: "账号已存在。",
  account: "账号信息无效。",
  self: "不能停用自己或移除自己的管理者角色。",
  "last-admin": "至少需要保留一个有效管理者。",
  "linked-role": "该账号已有家长关系，请先解除关联后再更改角色。",
  link: "请选择家长和孩子账号。",
  "duplicate-link": "该家长与孩子已关联。",
};

export default async function UserManagementPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; updated?: string }>;
}) {
  await requirePageRole(["admin"], "/settings/users");
  const [accounts, links, search] = await Promise.all([
    userRepository.listAccounts(),
    userRepository.listGuardianLinks(),
    searchParams,
  ]);
  const parents = accounts.filter((account) => account.role === "parent" && account.isActive);
  const learners = accounts.filter((account) => account.role === "learner" && account.isActive);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-6">
      <header className="flex items-center gap-3">
        <Link href="/settings" aria-label="返回设置" className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-muted">
          <Icon name="chevron-left" size={18} />
        </Link>
        <div>
          <p className="text-xs tracking-wide text-muted">管理者</p>
          <h1 className="text-base font-medium">账号与家长关联</h1>
        </div>
      </header>

      {search.error && ERROR_TEXT[search.error] && (
        <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {ERROR_TEXT[search.error]}
        </p>
      )}
      {search.updated === "1" && (
        <p className="mt-4 rounded-lg bg-good/10 px-3 py-2 text-sm text-good">已保存。</p>
      )}

      <section className="mt-5 rounded-2xl border border-line bg-white p-4 md:p-5">
        <h2 className="text-sm font-medium">分配新账号</h2>
        <form action={createAccountAction} className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="登录账号" name="username" minLength={3} maxLength={32} />
          <Field label="昵称" name="nickname" maxLength={40} />
          <label className="block text-xs font-medium text-ink">
            角色
            <select name="role" className="mt-1.5 min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm">
              {USER_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
            </select>
          </label>
          <Field label="初始密码（至少 10 字节）" name="password" type="password" minLength={10} autoComplete="new-password" />
          <button className="min-h-10 rounded-full bg-brand px-5 text-sm font-medium text-white sm:col-span-2 sm:justify-self-start">
            创建账号
          </button>
        </form>
        <p className="mt-3 text-xs leading-5 text-muted">请通过可信渠道把初始账号和密码交给用户；用户登录后可在账号页修改密码。</p>
      </section>

      <section className="mt-5">
        <h2 className="px-1 text-sm font-medium">现有账号</h2>
        <div className="mt-2 space-y-2">
          {accounts.map((account) => (
            <article key={account.id} className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium">{account.nickname}</h3>
                  <p className="mt-0.5 text-xs text-muted">@{account.username} · {ROLE_LABEL[account.role]}</p>
                </div>
                <span className={`text-xs ${account.isActive ? "text-good" : "text-muted"}`}>
                  {account.isActive ? "启用中" : "已停用"}
                </span>
              </div>
              <form action={updateAccountAction} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={account.id} />
                <select name="role" defaultValue={account.role} className="min-h-9 rounded-lg border border-line bg-white px-2 text-xs">
                  {USER_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <input type="checkbox" name="isActive" defaultChecked={account.isActive} />
                  启用
                </label>
                <button className="min-h-9 rounded-full border border-line px-3 text-xs hover:border-brand/50">保存</button>
                <Link href="/account/password" className="text-xs text-brand">修改密码入口</Link>
              </form>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-white p-4 md:p-5">
        <h2 className="text-sm font-medium">家长与孩子</h2>
        {parents.length && learners.length ? (
          <form action={addGuardianLinkAction} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="min-w-40 flex-1 text-xs text-muted">
              家长
              <select name="guardianId" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-2 text-sm">
                {parents.map((parent) => <option key={parent.id} value={parent.id}>{parent.nickname} (@{parent.username})</option>)}
              </select>
            </label>
            <label className="min-w-40 flex-1 text-xs text-muted">
              孩子
              <select name="childId" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-2 text-sm">
                {learners.map((learner) => <option key={learner.id} value={learner.id}>{learner.nickname} (@{learner.username})</option>)}
              </select>
            </label>
            <button className="min-h-10 rounded-full bg-brand px-4 text-xs font-medium text-white">建立关联</button>
          </form>
        ) : (
          <p className="mt-2 text-xs text-muted">需要先有启用中的家长账号和普通用户账号。</p>
        )}
        {links.length > 0 && (
          <div className="mt-4 divide-y divide-line border-t border-line">
            {links.map((link) => (
              <form key={link.id} action={removeGuardianLinkAction} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <input type="hidden" name="guardianId" value={link.guardianId} />
                <input type="hidden" name="childId" value={link.childId} />
                <span>{link.guardianNickname} → {link.childNickname}</span>
                <button className="text-rose-600">解除</button>
              </form>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function Field({
  label,
  name,
  type = "text",
  ...props
}: {
  label: string;
  name: string;
  type?: string;
  minLength?: number;
  maxLength?: number;
  autoComplete?: string;
}) {
  return (
    <label className="block text-xs font-medium text-ink">
      {label}
      <input name={name} type={type} required {...props} className="mt-1.5 min-h-11 w-full rounded-lg border border-line px-3 text-sm outline-none focus:border-brand" />
    </label>
  );
}
