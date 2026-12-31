import Link from "next/link";
import { BOARDS, findBoard, findSubject } from "@/config/exams";
import { Icon, type IconName } from "@/components/Icon";

type Search = { board?: string; subject?: string; level?: string };

export default async function ExamPage({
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
      <header className="flex items-start gap-3">
        <Link
          href="/"
          aria-label="返回"
          className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted"
        >
          <Icon name="chevron-left" size={18} />
        </Link>
        <div>
          <p className="text-xs tracking-wide text-muted">少儿编程等级考试</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">真题练习</h1>
          <p className="mt-2 text-sm text-muted">
            选定主办方、科目与等级，进入对应考期的真题卷。
          </p>
        </div>
      </header>

      <section className="mt-6 rounded-2xl border border-line bg-white p-5 md:p-6">
        <FilterRow label="主办方">
          {BOARDS.map((b) => (
            <Chip
              key={b.code}
              href={`/exam?board=${b.code}`}
              active={b.code === board.code}
              text={b.name}
            />
          ))}
        </FilterRow>

        <FilterRow label="考试科目">
          {board.subjects.map((s) => (
            <Chip
              key={s.code}
              href={`/exam?board=${board.code}&subject=${s.code}`}
              active={s.code === subject.code}
              text={s.name}
              icon={s.icon}
              color={s.color}
            />
          ))}
        </FilterRow>

        <FilterRow label="考试等级">
          {subject.levels.map((lv) => (
            <Chip
              key={lv}
              href={`/exam?board=${board.code}&subject=${subject.code}&level=${lv}`}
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
        <Icon name="arrow-right" size={18} />
      </Link>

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

function Chip({
  href,
  active,
  text,
  icon,
  color,
}: {
  href: string;
  active: boolean;
  text: string;
  icon?: IconName;
  color?: string;
}) {
  return (
    <Link
      href={href}
      className={[
        "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition-colors",
        active
          ? color
            ? "text-white"
            : "bg-brand text-white"
          : "border border-line bg-white text-ink hover:bg-brand-soft",
      ].join(" ")}
      style={active && color ? { backgroundColor: color } : undefined}
    >
      {icon && (
        <Icon name={icon} size={15} style={active ? undefined : { color }} />
      )}
      {text}
    </Link>
  );
}
