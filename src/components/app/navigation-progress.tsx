"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Thin progress bar at the top of the window that starts the moment an
 * internal link is clicked and completes when the new route has rendered.
 * Gives immediate feedback on every page switch.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [progress, setProgress] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Route changed → finish the bar.
  useEffect(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setProgress((p) => (p === null ? null : 100));
    const done = setTimeout(() => setProgress(null), 250);
    return () => clearTimeout(done);
  }, [pathname, search]);

  useEffect(() => {
    const start = () => {
      if (timer.current) clearInterval(timer.current);
      setProgress(8);
      timer.current = setInterval(() => setProgress((p) => (p === null || p >= 90 ? p : p + (90 - p) * 0.12)), 120);
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      start();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("klasio:navigate", start);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("klasio:navigate", start);
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  if (progress === null) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]" role="progressbar" aria-label="Loading page" aria-valuenow={Math.round(progress)}>
      <div className="h-full bg-primary shadow-[0_0_8px_var(--primary)] transition-[width,opacity] duration-200 ease-out" style={{ width: `${progress}%`, opacity: progress >= 100 ? 0 : 1 }} />
    </div>
  );
}
