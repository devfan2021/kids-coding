import Link from "next/link";
import { BOARDS, findBoard, findSubject } from "@/config/exams";

type Search = { board?: string; subject?: string; level?: string };

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  const board = findBoard(sp.board);
  const subject = findSubject(board, sp.subject);
  const level = Number(sp.level) || subject.levels[0];

  const href = `/papers?board=${board.code}&subject=${subject.code}&level=${level}`;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 md:max-w-4xl md:px-6 md:pt-12">
      <header>
        <p className="text-xs tracking-wide text-muted">少儿编程等级考试</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">真题练习</h1>
        <p className="mt-2 text-sm text-muted">
          选定主办方、科目与等级，进入对应考期的真题卷。
        </p>
      </header>

      <section className="mt-6 rounded-2xl border border-line bg-white p-5 md:p-6">
        <FilterRow label="主办方">
          {BOARDS.map((b) => (
            <Chip
              key={b.code}
              href={`/?board=${b.code}`}
              active={b.code === board.code}
              text={b.name}
            />
          ))}
        </FilterRow>

        <FilterRow label="考试科目">
          {board.subjects.map((s) => (
            <Chip
              key={s.code}
              href={`/?board=${board.code}&subject=${s.code}`}
              active={s.code === subject.code}
              text={s.name}
            />
          ))}
        </FilterRow>

        <FilterRow label="考试等级">
          {subject.levels.map((lv) => (
            <Chip
              key={lv}
              href={`/?board=${board.code}&subject=${subject.code}&level=${lv}`}
              active={lv === level}
              text={`${lv}级`}
            />
          ))}
        </FilterRow>
      </section>

      <Link
        href={href}
        className="mt-4 flex min-h-12 items-center justify-between rounded-xl bg-brand px-5 text-white transition-opacity hover:opacity-90"
      >
        <span className="text-sm">
          {board.short} · {subject.name} · {level}级 真题
        </span>
        <span aria-hidden className="text-lg">
          →
        </span>
      </Link>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Link
          href="/me"
          className="col-span-2 flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px]"
        >
          练习记录 <span className="text-muted">→</span>
        </Link>
        <Link
          href="/wrong"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px]"
        >
          错题本 <span className="text-muted">→</span>
        </Link>
        <Link
          href="/favorites"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 text-[13px]"
        >
          收藏夹 <span className="text-muted">→</span>
        </Link>
      </div>

      <p className="mt-6 text-xs leading-5 text-muted">
        一期只上线了电子学会 Scratch 一级部分考期；其余分类暂无真题，进入后为空列表。
      </p>
    </main>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
      <span className="mt-2 w-14 shrink-0 text-xs text-muted">{label}</span>
      <div className="flex flex-1 flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ href, active, text }: { href: string; active: boolean; text: string }) {
  return (
    <Link
      href={href}
      className={[
        "inline-flex min-h-9 items-center rounded-full px-3.5 text-[13px] transition-colors",
        active
          ? "bg-brand text-white"
          : "border border-line bg-white text-ink hover:bg-brand-soft",
      ].join(" ")}
    >
      {text}
    </Link>
  );
}
