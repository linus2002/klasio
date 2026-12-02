import { Fragment } from "react";

/** Highlight case-insensitive occurrences of `query` in `text` (text is never parsed as HTML). */
export function Highlight({ text, query, max = 240 }: { text: string; query: string; max?: number }) {
  const q = query.trim();
  let snippet = text;
  if (q && text.length > max) {
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    const start = Math.max(0, idx - Math.floor(max / 3));
    snippet = (start > 0 ? "…" : "") + text.slice(start, start + max) + (start + max < text.length ? "…" : "");
  } else if (text.length > max) {
    snippet = text.slice(0, max) + "…";
  }
  if (!q) return <>{snippet}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = snippet.split(new RegExp(`(${escaped})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        p.toLowerCase() === q.toLowerCase() ? (
          <mark key={i} className="rounded bg-warning/25 px-0.5 text-foreground">
            {p}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}
