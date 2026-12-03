import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Colourful dashboard stat card: solid colour panel, bold label and number,
 * a short description, a pill call to action, and an illustrated "icon tile"
 * in the top-right corner that floats up slightly on hover.
 */
export type HeroTone = "blue" | "yellow" | "sky" | "mint";
export type HeroArt = "review" | "missing" | "attendance" | "alerts" | "chart" | "people" | "calendar" | "classes";

const TONES: Record<HeroTone, { card: string; label: string; value: string; text: string; pill: string; spark: string }> = {
  blue: {
    card: "bg-[#2e8bf7] ring-[#2a7fe2]",
    label: "text-white",
    value: "text-white",
    text: "text-white/85",
    pill: "bg-white text-[#1f6fd6] hover:bg-white/90",
    spark: "#ffffff",
  },
  yellow: {
    card: "bg-[#ffe135] ring-[#f2d22a]",
    label: "text-[#191919]",
    value: "text-[#191919]",
    text: "text-[#191919]/75",
    pill: "bg-[#191919] text-white hover:bg-[#191919]/85",
    spark: "#191919",
  },
  sky: {
    card: "bg-[#d3eaff] ring-[#bcdcfb]",
    label: "text-[#191919]",
    value: "text-[#191919]",
    text: "text-[#191919]/70",
    pill: "bg-[#2e8bf7] text-white hover:bg-[#2a7fe2]",
    spark: "#2e8bf7",
  },
  mint: {
    card: "bg-[#d6f5e3] ring-[#bfeccf]",
    label: "text-[#191919]",
    value: "text-[#191919]",
    text: "text-[#191919]/70",
    pill: "bg-[#12a150] text-white hover:bg-[#0f8c45]",
    spark: "#12a150",
  },
};

export function HeroStat({
  tone,
  art,
  label,
  value,
  description,
  href,
  cta,
  className,
}: {
  tone: HeroTone;
  art: HeroArt;
  label: string;
  value: React.ReactNode;
  description?: React.ReactNode;
  href?: string;
  cta?: string;
  className?: string;
}) {
  const t = TONES[tone];
  return (
    <article
      className={cn(
        "group relative isolate flex min-h-[184px] flex-col overflow-hidden rounded-lg p-5 ring-1 transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-1 hover:shadow-lg",
        t.card,
        className,
      )}
    >
      {/* Label + number share the top row with the illustration, so text below gets the full width. */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={cn("text-[15px] leading-snug font-semibold", t.label)}>{label}</h3>
          <p className={cn("mt-1.5 text-[2.25rem] leading-none font-semibold tabular-nums", t.value)}>{value}</p>
        </div>
        <div
          className="pointer-events-none -mt-1 -mr-1 size-[84px] shrink-0 transition-transform duration-500 ease-out group-hover:-translate-y-1 group-hover:rotate-[4deg]"
          aria-hidden
        >
          <HeroArtwork art={art} spark={t.spark} />
        </div>
      </div>
      {description && <p className={cn("mt-2.5 text-[13px] leading-relaxed", t.text)}>{description}</p>}
      {href && cta && (
        <div className="mt-auto pt-3">
          <Link
            href={href}
            className={cn(
              "inline-flex w-fit items-center gap-1 rounded-full py-1.5 pr-2.5 pl-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors",
              t.pill,
            )}
          >
            {cta}
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      )}
    </article>
  );
}

export function HeroStatGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4", className)}>{children}</div>;
}

/* ── Illustrations: tilted white "icon tiles" with a bold two-colour symbol ──
 * Every artwork shares the same tile, soft ground shadow and floating sparkles;
 * only the symbol changes, so the set reads as one family and stays legible
 * at small sizes.                                                            */
const BLUE = "#2e8bf7";
const NAVY = "#1d3f8f";
const SOFT = "#dcebff";
const YELLOW = "#ffc21a";
const GREEN = "#22b35e";
const CORAL = "#ff6a3d";

function Tile({ children, spark, tilt = -8 }: { children: React.ReactNode; spark: string; tilt?: number }) {
  return (
    <svg viewBox="0 0 120 120" className="size-full overflow-visible">
      <ellipse cx="62" cy="110" rx="36" ry="6" fill="#000" opacity="0.14" />
      <g transform={`rotate(${tilt} 60 60)`}>
        <rect x="18" y="16" width="86" height="86" rx="22" fill="#000" opacity="0.08" transform="translate(3 5)" />
        <rect x="18" y="16" width="86" height="86" rx="22" fill="#fff" />
        <rect x="18" y="16" width="86" height="86" rx="22" fill="none" stroke="#000" strokeOpacity="0.06" strokeWidth="1.5" />
        {children}
      </g>
      {/* floating sparkles */}
      <path d="M106 18 l2.6 6.4 l6.4 2.6 l-6.4 2.6 l-2.6 6.4 l-2.6 -6.4 l-6.4 -2.6 l6.4 -2.6 z" fill={spark} opacity="0.9" />
      <circle cx="10" cy="34" r="3.5" fill={spark} opacity="0.55" />
      <circle cx="14" cy="92" r="2.5" fill={spark} opacity="0.4" />
    </svg>
  );
}

function HeroArtwork({ art, spark }: { art: HeroArt; spark: string }) {
  switch (art) {
    case "review":
      return (
        <Tile spark={spark}>
          <rect x="36" y="30" width="40" height="52" rx="6" fill={SOFT} />
          <rect x="43" y="40" width="22" height="5" rx="2.5" fill={BLUE} />
          <rect x="43" y="51" width="26" height="4" rx="2" fill={BLUE} opacity="0.35" />
          <rect x="43" y="60" width="18" height="4" rx="2" fill={BLUE} opacity="0.35" />
          <circle cx="76" cy="76" r="14" fill={GREEN} />
          <path d="M69 76 l5 5 l9 -10" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M78 30 l10 10 l-20 20 l-12 2 l2 -12 z" fill={YELLOW} />
          <path d="M84 36 l4 4" stroke={NAVY} strokeWidth="3" strokeLinecap="round" />
        </Tile>
      );
    case "missing":
      return (
        <Tile spark={spark} tilt={7}>
          <rect x="36" y="30" width="44" height="54" rx="7" fill="none" stroke={BLUE} strokeWidth="3.5" strokeDasharray="7 6" />
          <path d="M50 52 h16 M50 62 h10" stroke={BLUE} strokeOpacity="0.3" strokeWidth="4" strokeLinecap="round" />
          <circle cx="78" cy="38" r="15" fill={CORAL} />
          <rect x="75.5" y="28" width="5" height="12" rx="2.5" fill="#fff" />
          <circle cx="78" cy="45.5" r="3" fill="#fff" />
        </Tile>
      );
    case "attendance":
      return (
        <Tile spark={spark}>
          <rect x="32" y="34" width="56" height="50" rx="8" fill={SOFT} />
          <path d="M32 42 a8 8 0 0 1 8 -8 h40 a8 8 0 0 1 8 8 v6 h-56 z" fill={BLUE} />
          <rect x="44" y="27" width="5" height="12" rx="2.5" fill={NAVY} />
          <rect x="71" y="27" width="5" height="12" rx="2.5" fill={NAVY} />
          <path d="M47 66 l8 8 l17 -17" fill="none" stroke={GREEN} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </Tile>
      );
    case "calendar":
      return (
        <Tile spark={spark}>
          <rect x="30" y="34" width="52" height="48" rx="8" fill={SOFT} />
          <path d="M30 42 a8 8 0 0 1 8 -8 h36 a8 8 0 0 1 8 8 v6 h-52 z" fill={BLUE} />
          <rect x="41" y="27" width="5" height="12" rx="2.5" fill={NAVY} />
          <rect x="66" y="27" width="5" height="12" rx="2.5" fill={NAVY} />
          <rect x="39" y="56" width="8" height="7" rx="2" fill={BLUE} opacity="0.4" />
          <rect x="52" y="56" width="8" height="7" rx="2" fill={BLUE} opacity="0.4" />
          <rect x="39" y="67" width="8" height="7" rx="2" fill={BLUE} opacity="0.4" />
          <circle cx="80" cy="76" r="15" fill={YELLOW} />
          <circle cx="80" cy="76" r="10.5" fill="#fff" />
          <path d="M80 70 v6.5 l4.5 3" fill="none" stroke={NAVY} strokeWidth="3" strokeLinecap="round" />
        </Tile>
      );
    case "alerts":
      return (
        <Tile spark={spark} tilt={6}>
          <circle cx="61" cy="59" r="27" fill={CORAL} />
          <circle cx="61" cy="59" r="13" fill="#fff" />
          <path d="M61 32 a27 27 0 0 1 19.1 7.9 l-9.9 9.9 a13 13 0 0 0 -9.2 -3.8 z" fill="#fff" />
          <path d="M88 59 a27 27 0 0 1 -7.9 19.1 l-9.9 -9.9 a13 13 0 0 0 3.8 -9.2 z" fill="#fff" />
          <path d="M61 86 a27 27 0 0 1 -19.1 -7.9 l9.9 -9.9 a13 13 0 0 0 9.2 3.8 z" fill="#fff" />
          <path d="M34 59 a27 27 0 0 1 7.9 -19.1 l9.9 9.9 a13 13 0 0 0 -3.8 9.2 z" fill="#fff" />
          <circle cx="61" cy="59" r="27" fill="none" stroke={NAVY} strokeOpacity="0.15" strokeWidth="1.5" />
        </Tile>
      );
    case "chart":
      return (
        <Tile spark={spark}>
          <rect x="34" y="62" width="11" height="20" rx="3" fill={BLUE} opacity="0.4" />
          <rect x="50" y="50" width="11" height="32" rx="3" fill={BLUE} opacity="0.7" />
          <rect x="66" y="38" width="11" height="44" rx="3" fill={BLUE} />
          <path d="M34 50 L52 36 L62 42 L84 26" fill="none" stroke={GREEN} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M76 25 h9 v9" fill="none" stroke={GREEN} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </Tile>
      );
    case "people":
      return (
        <Tile spark={spark}>
          <circle cx="47" cy="47" r="10" fill={BLUE} opacity="0.45" />
          <path d="M29 80 c0 -14 8 -22 18 -22 s18 8 18 22 z" fill={BLUE} opacity="0.45" />
          <circle cx="70" cy="44" r="12" fill={BLUE} />
          <path d="M49 84 c0 -17 9 -26 21 -26 s21 9 21 26 z" fill={BLUE} />
          <circle cx="82" cy="34" r="7" fill={YELLOW} />
        </Tile>
      );
    case "classes":
      return (
        <Tile spark={spark} tilt={-6}>
          <path d="M60 44 c-8 -6 -20 -8 -30 -6 v38 c10 -2 22 0 30 6 z" fill={BLUE} />
          <path d="M60 44 c8 -6 20 -8 30 -6 v38 c-10 -2 -22 0 -30 6 z" fill={BLUE} opacity="0.6" />
          <path d="M36 48 c7 -1 14 0 19 3 M36 57 c7 -1 14 0 19 3" stroke="#fff" strokeOpacity="0.7" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M60 22 l18 7 l-18 7 l-18 -7 z" fill={NAVY} />
          <path d="M74 31 v9" stroke={NAVY} strokeWidth="2.5" />
          <circle cx="74" cy="42" r="3" fill={YELLOW} />
        </Tile>
      );
  }
}
