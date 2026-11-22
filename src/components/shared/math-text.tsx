import katex from "katex";
import { Fragment } from "react";
import { cn } from "@/lib/utils";

/**
 * Renders text that may contain inline $LaTeX$ segments. Works in server components,
 * so KaTeX never ships to the browser; only its CSS does. Newlines are preserved.
 */
export function MathText({ text, className, as: Tag = "span" }: { text: string; className?: string; as?: "span" | "p" | "div" }) {
  const parts = text.split(/(\$[^$]+\$)/g).filter(Boolean);
  return (
    <Tag className={cn("whitespace-pre-line", className)}>
      {parts.map((part, i) => {
        if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) {
          const html = katex.renderToString(part.slice(1, -1), { throwOnError: false, output: "htmlAndMathml" });
          return <span key={i} dangerouslySetInnerHTML={{ __html: html }} />;
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </Tag>
  );
}
