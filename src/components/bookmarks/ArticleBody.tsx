"use client";

import { memo, useState } from "react";

import type { Article, ArticlePart, ArticleRun } from "@/lib/bookmarks/article";
import { cn } from "@/lib/shared/utils";

function Runs({ runs }: { runs: ArticleRun[] }) {
  return runs.map(({ text, bold, italic, code, href }, index) => {
    const className = cn(bold && "font-semibold", italic && "italic", code && "rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]");
    return href ? (
      <a key={index} href={href} target="_blank" rel="noopener noreferrer" className={cn("rounded text-app underline decoration-app/40 underline-offset-[3px] outline-none hover:decoration-app focus-visible:ring-2 focus-visible:ring-ring", className)}>
        {text}
      </a>
    ) : className ? (
      <span key={index} className={className}>{text}</span>
    ) : (
      text
    );
  });
}

/** Only the text is kept, so a picture needs a connection. Without one it leaves no gap. */
function Picture({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src.replace(/^http:/, "https:")}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="mx-auto my-6 h-auto max-h-[80vh] max-w-full rounded-[14px]"
    />
  );
}

function Part({ part }: { part: ArticlePart }) {
  if (part.kind === "picture") return <Picture src={part.src} alt={part.alt} />;
  const text = <Runs runs={part.runs} />;
  switch (part.kind) {
    case "heading":
      return <h2 className="mt-9 mb-3 font-heading text-[22px] leading-tight font-bold sm:text-2xl">{text}</h2>;
    case "quote":
      return <blockquote className="my-4 border-l-[3px] border-app/50 pl-4 whitespace-pre-line text-foreground/80 italic">{text}</blockquote>;
    case "caption":
      return <p className="-mt-3 mb-6 text-center font-sans text-sm text-muted-foreground">{text}</p>;
    case "code":
      return <pre data-no-swipe className="my-5 overflow-x-auto rounded-[14px] bg-muted p-4 font-mono text-[13px] leading-relaxed">{text}</pre>;
    case "item":
      return (
        <div className="my-1.5 flex gap-2.5" style={{ marginLeft: `${Math.min(part.depth, 4) * 1.25}rem` }}>
          <span className="min-w-4 shrink-0 text-right text-app select-none" aria-hidden>{part.marker ?? "•"}</span>
          <p className="min-w-0 whitespace-pre-line">{text}</p>
        </div>
      );
    default:
      return <p className="my-4 whitespace-pre-line">{text}</p>;
  }
}

/** A saved article's text. Memoized: a long one is thousands of elements. */
export const ArticleBody = memo(function ArticleBody({ article }: { article: Article }) {
  return (
    <div className="font-serif text-[18px] leading-[1.7] break-words text-foreground sm:text-[19px]">
      {article.parts.map((part, index) => (
        <Part key={index} part={part} />
      ))}
    </div>
  );
});
