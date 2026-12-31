import Link from "next/link";
import { MODULES } from "@/config/modules";
import { Icon } from "@/components/Icon";
import { getCurrentUser } from "@/lib/auth";
import { logoutAction } from "@/app/login/actions";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 md:max-w-4xl md:px-6 md:pt-12">
      <header>
        <div className="flex items-center justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] tracking-wide text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
            个人备赛 · 少儿编程与信息素养
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {user?.role === "parent" && (
              <Link
                href="/parent"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-brand/40 hover:text-brand"
              >
                <Icon name="users" size={13} />
                家长入口
              </Link>
            )}
            {user?.role === "admin" && (
              <Link
                href="/settings"
                aria-label="设置"
                title="设置"
                className="hidden h-7 w-7 items-center justify-center rounded-full border border-line bg-white text-muted transition-colors hover:border-brand/40 hover:text-brand lg:inline-flex"
              >
                <Icon name="settings" size={15} />
              </Link>
            )}
            {user ? (
              <>
                <Link href="/account/password" className="hidden text-[11px] text-muted hover:text-brand sm:inline">
                  {user.nickname}
                </Link>
                <form action={logoutAction}>
                  <button className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] text-muted hover:text-brand">
                    退出
                  </button>
                </form>
              </>
            ) : (
              <Link href="/login" className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] text-muted hover:text-brand">
                登录
              </Link>
            )}
          </div>
        </div>
        <h1 className="mt-3 text-2xl font-semibold md:text-3xl">选考试，开始刷题</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
          电子学会编程考级、信息素养大赛的真题、专项刷题与模拟题，按目标考试进入。
        </p>
      </header>

      <section className="mt-6 grid gap-3 md:grid-cols-2">
        {MODULES.map((m) => (
          <Link
            key={m.code}
            href={m.entryPath}
            className="group flex min-h-36 flex-col justify-between rounded-2xl border border-line bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-sm"
          >
            <div>
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ backgroundColor: `${m.color}14`, color: m.color }}
                >
                  <Icon name={m.icon} size={20} />
                </span>
                <p className="text-xs text-muted">{m.tagline}</p>
              </div>
              <h2 className="mt-3 text-lg font-semibold">{m.name}</h2>
              <p className="mt-2 text-xs leading-5 text-muted">{m.description}</p>
            </div>
            <span
              className="mt-4 inline-flex items-center gap-1 text-sm"
              style={{ color: m.color }}
            >
              进入{m.short} <Icon name="arrow-right" size={14} />
            </span>
          </Link>
        ))}
      </section>

      {user?.role === "learner" && <div className="mt-4 grid grid-cols-2 gap-3">
        <Link
          href="/me"
          className="col-span-2 flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px] transition-colors hover:border-brand/40"
        >
          <span className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Icon name="history" size={15} />
            </span>
            练习记录
          </span>
          <Icon name="arrow-right" size={14} className="text-muted" />
        </Link>
        <Link
          href="/wrong"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px] transition-colors hover:border-brand/40"
        >
          <span className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/10 text-rose-500">
              <Icon name="x-circle" size={15} />
            </span>
            错题本
          </span>
          <Icon name="arrow-right" size={14} className="text-muted" />
        </Link>
        <Link
          href="/favorites"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px] transition-colors hover:border-brand/40"
        >
          <span className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-warn/10 text-warn">
              <Icon name="star" size={15} />
            </span>
            收藏夹
          </span>
          <Icon name="arrow-right" size={14} className="text-muted" />
        </Link>
      </div>}

      <section
        aria-label="免责声明"
        className="mt-5 rounded-xl border border-line bg-white p-4 text-[11px] leading-5 text-muted"
      >
        <h2 className="flex items-center gap-1.5 text-xs font-medium text-ink">
          <Icon name="shield" size={13} className="text-muted" />
          免责声明
        </h2>
        <p className="mt-1.5">
          本站为个人自用学习工具，非官方站点，不用于任何商业用途或盈利。题目、图片、视频及相关资料均来源于公开渠道，仅供个人学习与复习参考；如相关权利方认为内容存在侵权或利益冲突，请联系网站维护者，我们将及时核实并下架相关内容。
        </p>
      </section>
    </main>
  );
}
