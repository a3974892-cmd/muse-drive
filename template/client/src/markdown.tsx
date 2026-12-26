// Safe local text preview rendering (V6): Markdown and CSV are
// rendered as React text nodes only — uploaded HTML/scripts are
// never executed, raw HTML in Markdown stays visible as text,
// and links are limited to http/https/mailto.

import type { ReactNode } from "react";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(`[^`]+`)|\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const key = `${keyPrefix}-${index++}`;
    if (match[1]) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-[var(--panel-2)] px-1 py-px font-mono text-[12px]"
        >
          {match[1].slice(1, -1)}
        </code>,
      );
    } else if (match[2] && match[3]) {
      nodes.push(
        <a
          key={key}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--accent)] underline"
        >
          {match[2]}
        </a>,
      );
    } else if (match[4]) {
      nodes.push(<strong key={key}>{match[4]}</strong>);
    } else if (match[5]) {
      nodes.push(<em key={key}>{match[5]}</em>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

// Minimal, safe Markdown subset: headings, paragraphs, lists,
// blockquotes, fenced code, rules. Anything else is plain text.
export function MarkdownPreview({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let ordered = false;
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const joined = paragraph.join(" ");
    blocks.push(
      <p key={`p-${blocks.length}`} className="my-2 leading-7">
        {renderInline(joined, `p-${blocks.length}`)}
      </p>,
    );
    paragraph = [];
  };
  const flushList = () => {
    if (list.length === 0) return;
    const items = list;
    const Tag = ordered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`l-${blocks.length}`}
        className={`my-2 space-y-1 pl-6 leading-7 ${ordered ? "list-decimal" : "list-disc"}`}
      >
        {items.map((item, index) => (
          <li key={index}>{renderInline(item, `li-${blocks.length}-${index}`)}</li>
        ))}
      </Tag>,
    );
    list = [];
  };

  for (const line of lines) {
    if (code !== null) {
      if (/^```/.test(line)) {
        blocks.push(
          <pre
            key={`c-${blocks.length}`}
            className="my-2 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--panel)] p-3 font-mono text-[12px] leading-5"
          >
            {code.join("\n")}
          </pre>,
        );
        code = null;
      } else {
        code.push(line);
      }
      continue;
    }
    if (/^```/.test(line)) {
      flushParagraph();
      flushList();
      code = [];
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1]?.length ?? 1;
      const content = heading[2] ?? "";
      const className =
        level === 1
          ? "mb-2 mt-4 text-xl font-semibold"
          : level === 2
            ? "mb-2 mt-4 text-lg font-semibold"
            : "mb-1 mt-3 font-semibold";
      blocks.push(
        <div key={`h-${blocks.length}`} className={className} role="heading" aria-level={level}>
          {renderInline(content, `h-${blocks.length}`)}
        </div>,
      );
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push(<hr key={`hr-${blocks.length}`} className="my-3 border-[var(--border)]" />);
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flushParagraph();
      flushList();
      blocks.push(
        <blockquote
          key={`q-${blocks.length}`}
          className="my-2 border-l-[3px] border-[var(--border-strong)] pl-3 text-[var(--dim)]"
        >
          {renderInline(quote[1] ?? "", `q-${blocks.length}`)}
        </blockquote>,
      );
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flushParagraph();
      const isOrdered = numbered !== null;
      if (list.length > 0 && ordered !== isOrdered) flushList();
      ordered = isOrdered;
      list.push((bullet?.[1] ?? numbered?.[1] ?? "").trim());
      continue;
    }
    if (line.trim() === "") {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  if (code !== null) {
    blocks.push(
      <pre
        key={`c-${blocks.length}`}
        className="my-2 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--panel)] p-3 font-mono text-[12px] leading-5"
      >
        {code.join("\n")}
      </pre>,
    );
  }
  flushParagraph();
  flushList();
  return <div className="text-sm">{blocks}</div>;
}

function parseCsv(text: string, maxRows: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const ch = text[i] ?? "";
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (rows.length < maxRows && (cell.length > 0 || row.length > 0)) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function CsvPreview({ text }: { text: string }) {
  const maxRows = 200;
  const rows = parseCsv(text, maxRows + 1);
  const shown = rows.slice(0, maxRows);
  const columns = Math.min(
    30,
    shown.reduce((max, row) => Math.max(max, row.length), 0),
  );
  if (shown.length === 0 || columns === 0) {
    return <p className="py-8 text-center text-[var(--dim)]">表格为空。</p>;
  }
  const [head, ...body] = shown;
  return (
    <div>
      {rows.length > maxRows && (
        <p className="mb-2 text-xs text-[var(--dim)]">
          仅显示前 {maxRows} 行，完整内容请下载查看。
        </p>
      )}
      <div className="overflow-auto rounded-lg border border-[var(--border)]">
        <table className="min-w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="bg-[var(--panel)]">
              {(head ?? []).slice(0, columns).map((cell, index) => (
                <th
                  key={index}
                  className="whitespace-nowrap border-b border-[var(--border)] px-3 py-2 font-medium"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-[var(--border)] last:border-0">
                {Array.from({ length: columns }, (_, colIndex) => (
                  <td key={colIndex} className="whitespace-nowrap px-3 py-1.5">
                    {row[colIndex] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
