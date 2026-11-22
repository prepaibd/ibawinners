"use client";
import katex from "katex";
import { Fragment, type ReactNode } from "react";

/**
 * Renders the small Markdown subset the tutor is told to use: paragraphs, "- " bullets,
 * "1." / "১." numbered steps, **bold** and inline $LaTeX$. Everything else is plain text
 * (React escapes it); only KaTeX output is injected as HTML.
 */
function inline(text: string, key = ""): ReactNode[] {
  return text.split(/(\$[^$\n]+\$|\*\*[^*\n]+\*\*)/g).filter(Boolean).map((part, i) => {
    const k = `${key}${i}`;
    if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) {
      const html = katex.renderToString(part.slice(1, -1), { throwOnError: false, output: "htmlAndMathml" });
      return <span key={k} dangerouslySetInnerHTML={{ __html: html }} />;
    }
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
      return <strong key={k}>{inline(part.slice(2, -2), `${k}-`)}</strong>;
    }
    return <Fragment key={k}>{part.replace(/`([^`]+)`/g, "$1")}</Fragment>;
  });
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*([0-9০-৯]+)[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

export function AiReply({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { kind: "ul" | "ol"; items: { marker?: string; text: string }[] } | null = null;
  const flush = () => {
    if (!list) return;
    const l = list;
    blocks.push(
      <ul key={blocks.length} className="space-y-1.5">
        {l.items.map((it, i) => (
          <li key={i} className="flex gap-2">
            <span className="shrink-0 font-semibold text-muted tabular" aria-hidden="true">{l.kind === "ul" ? "•" : `${it.marker}.`}</span>
            <span className="min-w-0 flex-1">{inline(it.text)}</span>
          </li>
        ))}
      </ul>,
    );
    list = null;
  };

  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push(<p key={blocks.length}>{inline(para.join(" "))}</p>);
    para = [];
  };

  for (const line of text.replace(/\r/g, "").split("\n")) {
    const b = BULLET.exec(line);
    const n = NUMBERED.exec(line);
    if (b || n) {
      flushPara();
      const kind = b ? "ul" : "ol";
      if (list && list.kind !== kind) flush();
      list ??= { kind, items: [] };
      list.items.push(b ? { text: b[1] } : { marker: n![1], text: n![2] });
    } else if (!line.trim()) {
      flushPara();
      flush();
    } else {
      flush();
      const h = HEADING.exec(line);
      para.push(h ? `**${h[1].replace(/\*\*/g, "")}**` : line.trim());
    }
  }
  flushPara();
  flush();
  return <div className="space-y-2.5 break-words leading-relaxed">{blocks}</div>;
}

/** One line of text with **bold** and inline $math$ (for question stems and options). */
export function AiInline({ text }: { text: string }) {
  return <>{inline(text)}</>;
}
