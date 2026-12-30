import Link from "next/link";
import type { ReactNode } from "react";

/** 轻量 Markdown 渲染：只覆盖赛事介绍/大纲用到的标题、列表、表格、引用、加粗、链接与行内代码 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("**")) {
      out.push(
        <strong key={`${keyPrefix}-b${i}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (link) {
        const [, label, href] = link;
        out.push(
          href.startsWith("/") ? (
            <Link key={`${keyPrefix}-l${i}`} href={href} className="text-brand underline underline-offset-2">
              {label}
            </Link>
          ) : (
            <a
              key={`${keyPrefix}-l${i}`}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-brand underline underline-offset-2"
            >
              {label}
            </a>
          ),
        );
      }
    } else {
      out.push(
        <code key={`${keyPrefix}-c${i}`} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[13px]">
          {token.slice(1, -1)}
        </code>,
      );
    }
    last = m.index + token.length;
    i += 1;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function isTableSep(line: string): boolean {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line);
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

export function ContestMarkdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (trimmed === "---") {
      nodes.push(<hr key={key++} className="my-5 border-line" />);
      i += 1;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const content = renderInline(heading[2], `h${key}`);
      if (level === 1) {
        nodes.push(<h1 key={key++} className="text-xl font-semibold md:text-2xl">{content}</h1>);
      } else if (level === 2) {
        nodes.push(<h2 key={key++} className="pt-2 text-base font-semibold md:text-lg">{content}</h2>);
      } else {
        nodes.push(<h3 key={key++} className="pt-1 text-[15px] font-semibold">{content}</h3>);
      }
      i += 1;
      continue;
    }
    if (trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quote.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      nodes.push(
        <blockquote key={key++} className="rounded-r-lg border-l-4 border-brand/50 bg-brand-soft/40 px-3 py-2 text-[13px] leading-6 text-muted">
          {quote.map((q, idx) => (
            <p key={idx}>{renderInline(q, `q${key}-${idx}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }
    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableSep(lines[i + 1].trim())) {
      const header = splitRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      nodes.push(
        <div key={key++} className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
            <thead className="bg-slate-50 text-xs text-muted">
              <tr>
                {header.map((cell, idx) => (
                  <th key={idx} className="border-b border-line px-3 py-2 font-medium">
                    {renderInline(cell, `th${key}-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-line last:border-b-0">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top leading-6">
                      {renderInline(cell, `td${key}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items: string[] = [];
      while (
        i < lines.length &&
        (ordered ? /^\d+\.\s+/.test(lines[i].trim()) : /^[-*]\s+/.test(lines[i].trim()))
      ) {
        items.push(lines[i].trim().replace(/^(?:[-*]|\d+\.)\s+/, ""));
        i += 1;
      }
      const ListTag = ordered ? "ol" : "ul";
      nodes.push(
        <ListTag
          key={key++}
          className={`space-y-1.5 pl-5 text-[15px] leading-7 ${ordered ? "list-decimal" : "list-disc"}`}
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `li${key}-${idx}`)}</li>
          ))}
        </ListTag>,
      );
      continue;
    }
    const para: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("|") &&
      !lines[i].trim().startsWith(">") &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    nodes.push(
      <p key={key++} className="text-[15px] leading-7">
        {renderInline(para.join(" "), `p${key}`)}
      </p>,
    );
  }

  return <div className="space-y-3.5">{nodes}</div>;
}
