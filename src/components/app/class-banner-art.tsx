import { cn } from "@/lib/utils";

/**
 * Decorative illustration layered on class banners (original artwork:
 * soft geometric shapes in translucent white). Purely presentational.
 */
export function ClassBannerArt({ className, seed = "" }: { className?: string; seed?: string }) {
  const variant = Array.from(seed).reduce((a, ch) => a + ch.charCodeAt(0), 0) % 3;
  return (
    <svg viewBox="0 0 400 240" preserveAspectRatio="xMaxYMid slice" className={cn("pointer-events-none absolute inset-0 h-full w-full", className)} aria-hidden>
      <g fill="white">
        {variant === 0 && (
          <>
            <circle cx="330" cy="60" r="70" opacity="0.12" />
            <circle cx="390" cy="190" r="90" opacity="0.1" />
            <rect x="250" y="120" width="70" height="70" rx="16" opacity="0.14" transform="rotate(-12 285 155)" />
            <circle cx="235" cy="45" r="10" opacity="0.25" />
          </>
        )}
        {variant === 1 && (
          <>
            <path d="M260 240 L340 90 L420 240 Z" opacity="0.12" />
            <path d="M200 240 L270 140 L340 240 Z" opacity="0.1" />
            <circle cx="350" cy="50" r="28" opacity="0.2" />
            <rect x="225" y="40" width="34" height="34" rx="8" opacity="0.16" transform="rotate(20 242 57)" />
          </>
        )}
        {variant === 2 && (
          <>
            <rect x="270" y="-20" width="150" height="150" rx="36" opacity="0.1" transform="rotate(18 345 55)" />
            <circle cx="300" cy="190" r="52" opacity="0.13" />
            <path d="M210 70 h60 M210 90 h40 M210 110 h50" stroke="white" strokeWidth="8" strokeLinecap="round" opacity="0.18" />
          </>
        )}
      </g>
    </svg>
  );
}
