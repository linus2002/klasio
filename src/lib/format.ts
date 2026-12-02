/** Formatting helpers shared by server and client components. */

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function relativeTime(date: Date | string | null | undefined, now = new Date()): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = (d.getTime() - now.getTime()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return formatDate(d);
}

export function formatDate(date: Date | string | null | undefined, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) {
  if (!date) return "";
  return new Intl.DateTimeFormat("en", opts).format(typeof date === "string" ? new Date(date) : date);
}

export function formatDateTime(date: Date | string | null | undefined) {
  return formatDate(date, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatTime(date: Date | string | null | undefined) {
  return formatDate(date, { hour: "numeric", minute: "2-digit" });
}

export function dueLabel(due: Date | string | null | undefined, now = new Date()): string {
  if (!due) return "No due date";
  const d = typeof due === "string" ? new Date(due) : due;
  const sameYear = d.getFullYear() === now.getFullYear();
  const day = formatDate(d, sameYear ? { weekday: "short", month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
  return `Due ${day}, ${formatTime(d)}`;
}

/** Value for <input type="datetime-local"> in the browser's local zone. */
export function toDateTimeLocal(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function toDateInput(date: Date | string | null | undefined): string {
  return toDateTimeLocal(date).slice(0, 10);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function percent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function formatScore(score: number | null | undefined, max: number | null | undefined) {
  if (score === null || score === undefined) return max ? `—/${trim(max)}` : "—";
  return max ? `${trim(score)}/${trim(max)}` : trim(score);
}

function trim(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function pluralize(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Sentence-case a SCREAMING_ENUM value: "TURNED_IN_LATE" → "Turned in late" */
export function humanize(value: string) {
  const s = value.toLowerCase().replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
