import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { getCurrentUser } from "@/lib/auth";
import { loginAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "admin" ? "/settings" : user.role === "parent" ? "/parent" : "/");

  const search = await searchParams;
  const next =
    typeof search.next === "string" &&
    search.next.startsWith("/") &&
    !search.next.startsWith("//") &&
    !search.next.includes("\\")
      ? search.next
      : "";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4 py-12">
      <section className="w-full rounded-2xl border border-line bg-white p-6 shadow-sm">
        <Link href="/" className="inline-flex items-center gap-1 text-xs text-muted">
          <Icon name="chevron-left" size={14} />
          返回首页
        </Link>
        <h1 className="mt-5 text-xl font-semibold">账号登录</h1>
        <p className="mt-1 text-sm leading-6 text-muted">账号由管理员分配，请使用收到的账号和密码。</p>
        {search.error === "1" && (
          <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            账号或密码错误，或账号已停用。
          </p>
        )}
        <form action={loginAction} className="mt-5 space-y-3">
          <input type="hidden" name="next" value={next} />
          <label className="block text-xs font-medium text-ink">
            账号
            <input
              name="username"
              autoComplete="username"
              required
              maxLength={32}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-line px-3 text-sm outline-none focus:border-brand"
            />
          </label>
          <label className="block text-xs font-medium text-ink">
            密码
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="mt-1.5 min-h-11 w-full rounded-lg border border-line px-3 text-sm outline-none focus:border-brand"
            />
          </label>
          <button className="mt-2 min-h-11 w-full rounded-full bg-brand text-sm font-medium text-white">
            登录
          </button>
        </form>
      </section>
    </main>
  );
}
