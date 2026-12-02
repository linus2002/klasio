/**
 * Dependency-free SVG charts. Each chart has a text alternative (aria-label
 * and a visually hidden table) so the data is available to screen readers.
 */
import { cn } from "@/lib/utils";

type Point = { label: string; value: number | null };

export function BarChart({
  data,
  max,
  height = 160,
  suffix = "",
  className,
  label,
}: {
  data: Point[];
  max?: number;
  height?: number;
  suffix?: string;
  className?: string;
  label: string;
}) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value ?? 0));
  return (
    <figure className={cn("w-full", className)} aria-label={label}>
      <div className="flex items-end gap-2" style={{ height }} aria-hidden>
        {data.map((d) => {
          const h = d.value === null ? 0 : Math.max(2, (d.value / top) * (height - 24));
          return (
            <div key={d.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] tabular-nums text-muted-foreground">{d.value === null ? "—" : `${round(d.value)}${suffix}`}</span>
              <div className="w-full max-w-10 rounded-t-md bg-chart-1/85" style={{ height: h }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-2" aria-hidden>
        {data.map((d) => (
          <span key={d.label} className="min-w-0 flex-1 truncate text-center text-[11px] text-muted-foreground" title={d.label}>
            {d.label}
          </span>
        ))}
      </div>
      <SrTable data={data} suffix={suffix} caption={label} />
    </figure>
  );
}

export function LineChart({
  data,
  min = 0,
  max = 100,
  height = 140,
  suffix = "%",
  label,
  className,
}: {
  data: Point[];
  min?: number;
  max?: number;
  height?: number;
  suffix?: string;
  label: string;
  className?: string;
}) {
  const width = 600;
  const pts = data
    .map((d, i) => ({ ...d, i }))
    .filter((d) => d.value !== null) as (Point & { i: number; value: number })[];
  const x = (i: number) => (data.length <= 1 ? width / 2 : (i / (data.length - 1)) * (width - 20) + 10);
  const y = (v: number) => height - 10 - ((v - min) / Math.max(1, max - min)) * (height - 20);
  const path = pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${x(p.i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  return (
    <figure className={cn("w-full", className)} aria-label={label}>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none" aria-hidden>
        {[0.25, 0.5, 0.75].map((t) => (
          <line key={t} x1="0" x2={width} y1={height * t} y2={height * t} className="stroke-border" strokeDasharray="4 4" />
        ))}
        {pts.length > 1 && <path d={path} fill="none" className="stroke-chart-1" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />}
        {pts.map((p) => (
          <circle key={p.i} cx={x(p.i)} cy={y(p.value)} r="3.5" className="fill-chart-1" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground" aria-hidden>
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
      <SrTable data={data} suffix={suffix} caption={label} />
    </figure>
  );
}

/** Horizontal stacked bar for distributions (e.g. attendance status mix). */
export function StackedBar({
  segments,
  label,
}: {
  segments: { label: string; value: number; className: string }[];
  label: string;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <figure aria-label={label}>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        {total > 0 && segments.map((s) => <div key={s.label} className={s.className} style={{ width: `${(s.value / total) * 100}%` }} />)}
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {segments.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", s.className)} aria-hidden />
            {s.label} <span className="tabular-nums text-foreground">{s.value}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function ProgressBar({ value, className, label }: { value: number; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${v}%` }} />
    </div>
  );
}

function SrTable({ data, suffix, caption }: { data: Point[]; suffix: string; caption: string }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <tbody>
        {data.map((d) => (
          <tr key={d.label}>
            <th scope="row">{d.label}</th>
            <td>{d.value === null ? "No data" : `${round(d.value)}${suffix}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function round(n: number) {
  return Number.isInteger(n) ? n : Math.round(n * 10) / 10;
}
