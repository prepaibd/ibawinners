import katex from "katex";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Safely renders question/solution text containing inline $LaTeX$, Markdown bold,
 * and the small allowlist of inline HTML tags present in the IBA dataset
 * (`<u>`, `<em>`, `<i>`, `<strong>`, `<b>`, `<sup>`, `<sub>`, `<br>`).
 *
 * Works identically in both Server Components and Client Components.
 * Untrusted HTML tags are never passed to `innerHTML` — only KaTeX's own output uses
 * `dangerouslySetInnerHTML`, while allowlisted inline tags are rendered as React elements.
 */

const INLINE_TOKEN_SOURCE =
  "(\\$[^$\\n]+?\\$|<br\\s*\\/?>|<(u|em|i|strong|b|sup|sub|mark)>([\\s\\S]*?)<\\/\\2>|\\*\\*([^*\\n]+?)\\*\\*)";

function renderInline(input: string, keyPrefix: string, depth = 0): ReactNode[] {
  if (!input || depth > 6) return input ? [input] : [];

  // Fresh RegExp per call frame so recursive calls never clobber an outer frame's `lastIndex`.
  const re = new RegExp(INLINE_TOKEN_SOURCE, "gi");
  const out: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = re.exec(input)) !== null) {
    if (match.index > lastIndex) {
      out.push(input.slice(lastIndex, match.index));
    }

    const full = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (full.startsWith("$") && full.endsWith("$") && full.length > 2) {
      const html = katex.renderToString(full.slice(1, -1), {
        throwOnError: false,
        output: "htmlAndMathml",
      });
      out.push(<span key={key} dangerouslySetInnerHTML={{ __html: html }} />);
    } else if (/^<br\s*\/?>$/i.test(full)) {
      out.push(<br key={key} />);
    } else if (match[2]) {
      const tag = match[2].toLowerCase();
      const inner = renderInline(match[3] ?? "", key, depth + 1);
      switch (tag) {
        case "u":
          out.push(
            <u key={key} className="underline decoration-foreground/70 underline-offset-4">
              {inner}
            </u>,
          );
          break;
        case "strong":
        case "b":
          out.push(<strong key={key}>{inner}</strong>);
          break;
        case "em":
        case "i":
          out.push(<em key={key}>{inner}</em>);
          break;
        case "sup":
          out.push(<sup key={key}>{inner}</sup>);
          break;
        case "sub":
          out.push(<sub key={key}>{inner}</sub>);
          break;
        case "mark":
          out.push(
            <mark
              key={key}
              className="rounded-md bg-primary-tint px-1.5 py-0.5 font-semibold text-primary ring-1 ring-primary/35"
            >
              {inner}
            </mark>,
          );
          break;
        default:
          out.push(<Fragment key={key}>{inner}</Fragment>);
      }
    } else if (match[4] !== undefined) {
      out.push(<strong key={key}>{renderInline(match[4], key, depth + 1)}</strong>);
    } else {
      out.push(full);
    }

    lastIndex = re.lastIndex;
  }

  if (lastIndex < input.length) {
    out.push(input.slice(lastIndex));
  }
  return out;
}

export function RichMathText({
  text,
  className,
  as: Tag = "span",
}: {
  text: string;
  className?: string;
  as?: "span" | "p" | "div";
}) {
  if (!text) return null;
  return <Tag className={cn("whitespace-pre-line", className)}>{renderInline(text, "m")}</Tag>;
}
