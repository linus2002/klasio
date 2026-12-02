"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { THEME_OPTIONS, type A11yPrefs, type ThemeName } from "@/config/appearance";
import { cn } from "@/lib/utils";
import { setAccessibilityAction, setThemeAction } from "../appearance-actions";

const PREVIEW: Record<ThemeName, { sidebar: string; main: string; line: string }> = {
  default: { sidebar: "bg-[oklch(0.19_0.006_260)]", main: "bg-white", line: "bg-neutral-200" },
  light: { sidebar: "bg-white border-r border-neutral-200", main: "bg-white", line: "bg-neutral-200" },
  dark: { sidebar: "bg-[oklch(0.165_0.006_260)]", main: "bg-[oklch(0.2_0.006_260)]", line: "bg-white/10" },
};

export function ThemePicker({ current }: { current: ThemeName }) {
  const [theme, setTheme] = useState(current);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Theme">
      {THEME_OPTIONS.map((t) => {
        const p = PREVIEW[t.value];
        const selected = theme === t.value;
        return (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={pending}
            onClick={() =>
              start(async () => {
                setTheme(t.value);
                document.documentElement.dataset.theme = t.value;
                const res = await setThemeAction({ theme: t.value });
                if (!res.ok) toast.error(res.error);
                router.refresh();
              })
            }
            className={cn("overflow-hidden rounded-xl border text-left transition-colors hover:bg-accent", selected && "ring-2 ring-primary")}
          >
            <div className="flex h-20 border-b" aria-hidden>
              <div className={cn("w-1/3", p.sidebar)} />
              <div className={cn("flex flex-1 flex-col gap-1.5 p-2", p.main)}>
                <div className={cn("h-2 w-2/3 rounded", p.line)} />
                <div className={cn("h-2 w-1/2 rounded", p.line)} />
                <div className="mt-auto h-2 w-1/4 rounded bg-blue-600" />
              </div>
            </div>
            <div className="flex items-start gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.label}</p>
                <p className="text-xs text-muted-foreground">{t.description}</p>
              </div>
              {selected && <Check className="size-4 text-primary" aria-hidden />}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function AccessibilityForm({ initial }: { initial: A11yPrefs }) {
  const [prefs, setPrefs] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();

  const apply = (p: A11yPrefs) => {
    const html = document.documentElement;
    html.style.setProperty("--font-scale", String(p.fontScale / 100));
    if (p.highContrast) html.dataset.contrast = "high";
    else delete html.dataset.contrast;
    if (p.reducedMotion) html.dataset.motion = "reduce";
    else delete html.dataset.motion;
  };

  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await setAccessibilityAction(prefs);
          if (res.ok) {
            toast.success("Accessibility preferences saved.");
            router.refresh();
          } else toast.error(res.error);
        });
      }}
    >
      <div className="grid gap-2">
        <label htmlFor="fontScale" className="text-sm font-medium">
          Text size <span className="font-normal text-muted-foreground">({prefs.fontScale}%)</span>
        </label>
        <input
          id="fontScale"
          type="range"
          min={85}
          max={150}
          step={5}
          value={prefs.fontScale}
          onChange={(e) => {
            const next = { ...prefs, fontScale: Number(e.target.value) };
            setPrefs(next);
            apply(next);
          }}
          className="w-full max-w-md accent-[var(--primary)]"
        />
      </div>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={prefs.highContrast}
          onChange={(e) => {
            const next = { ...prefs, highContrast: e.target.checked };
            setPrefs(next);
            apply(next);
          }}
          className="mt-0.5 size-4 accent-[var(--primary)]"
        />
        <span>
          <span className="block text-sm font-medium">High contrast</span>
          <span className="block text-xs text-muted-foreground">Stronger borders and darker secondary text.</span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={prefs.reducedMotion}
          onChange={(e) => {
            const next = { ...prefs, reducedMotion: e.target.checked };
            setPrefs(next);
            apply(next);
          }}
          className="mt-0.5 size-4 accent-[var(--primary)]"
        />
        <span>
          <span className="block text-sm font-medium">Reduce motion</span>
          <span className="block text-xs text-muted-foreground">Turns off animations and transitions. Your device&apos;s reduced-motion setting is always respected.</span>
        </span>
      </label>
      <div>
        <Button type="submit" disabled={pending}>
          Save accessibility preferences
        </Button>
      </div>
    </form>
  );
}
