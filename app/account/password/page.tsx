import Link from "next/link";
import { requirePageRole } from "@/lib/auth";
import { changePasswordAction } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  current: "当前密码不正确。",
  length: "新密码需为 10–128 个 UTF-8 字节。",
  mismatch: "两次输入的新密码不一致。",
};

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; changed?: string }>;
}) {
  await requirePageRole(["learner", "parent", "admin"], "/account/password");
  const search = await searchParams;
  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-8">
      <Link href="/" className="text-xs text-muted">返回首页</Link>
      <h1 className="mt-4 text-xl font-semibold">修改密码</h1>
      {search.error && ERRORS[search.error] && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {ERRORS[search.error]}
        </p>
      )}
      {search.changed === "1" && (
        <p className="mt-3 rounded-lg bg-good/10 px-3 py-2 text-sm text-good">密码已修改，其他登录会话已失效。</p>
      )}
      <form action={changePasswordAction} className="mt-5 space-y-3 rounded-2xl border border-line bg-white p-5">
        <PasswordField name="currentPassword" label="当前密码" autoComplete="current-password" />
        <PasswordField name="newPassword" label="新密码" autoComplete="new-password" />
        <PasswordField name="confirmation" label="确认新密码" autoComplete="new-password" />
        <button className="min-h-10 rounded-full bg-brand px-5 text-sm font-medium text-white">更新密码</button>
      </form>
    </main>
  );
}

function PasswordField({
  name,
  label,
  autoComplete,
}: {
  name: string;
  label: string;
  autoComplete: string;
}) {
  return (
    <label className="block text-xs font-medium text-ink">
      {label}
      <input
        name={name}
        type="password"
        autoComplete={autoComplete}
        required
        className="mt-1.5 min-h-11 w-full rounded-lg border border-line px-3 text-sm outline-none focus:border-brand"
      />
    </label>
  );
}
