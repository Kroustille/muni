import type { ReactNode } from "react";

/**
 * A toast's text with its « title » on one line at most, cut with « … » when it is long (026
 * SC-007). The cut is only drawn: the text stays whole for screen readers. A text that does not
 * quote the title comes back as it is.
 */
export function withClampedTitle(text: string, title: string): ReactNode {
  const start = text.indexOf(`« ${title} »`);
  if (start === -1) return text;
  const titleStart = start + 2;
  const titleEnd = titleStart + title.length;
  // « ». » keeps its full stop: it never starts a line alone.
  const end = text[titleEnd + 2] === "." ? titleEnd + 3 : titleEnd + 2;
  return (
    <>
      {text.slice(0, start)}
      <span className="inline-flex max-w-full align-bottom whitespace-pre">
        <span className="shrink-0">{text.slice(start, titleStart)}</span>
        <span className="truncate">{title}</span>
        <span className="shrink-0">{text.slice(titleEnd, end)}</span>
      </span>
      {text.slice(end)}
    </>
  );
}
