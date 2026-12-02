"use client";

import { useEffect, useState } from "react";
import { CloudOff, Download, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const INDEX_KEY = "klasio:offline-index";
export type SavedItem = { url: string; title: string; savedAt: string; page?: string };

/** Registers the service worker once per tab (production and development). */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("Service worker registration failed", e));
  }, []);
  return null;
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="flex items-center gap-2 border-b border-warning/30 bg-warning/10 px-5 py-1.5 text-sm" role="status">
      <CloudOff className="size-4" aria-hidden /> You&apos;re offline. Pages you&apos;ve opened and files you saved are still available; drafts will sync when you reconnect.
    </div>
  );
}

export function readSavedIndex(): SavedItem[] {
  try {
    return JSON.parse(localStorage.getItem(INDEX_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function writeSavedIndex(items: SavedItem[]) {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(items));
  } catch {
    /* storage unavailable */
  }
}

/** Save a file (and optionally the page it lives on) for offline reading. */
export function SaveOffline({ url, title, page }: { url: string; title: string; page?: string }) {
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  useEffect(() => {
    if (readSavedIndex().some((i) => i.url === url)) setState("saved");
  }, [url]);
  if (typeof window !== "undefined" && !("caches" in window)) return null;
  return (
    <Button
      variant="ghost"
      size="xs"
      disabled={state === "saving"}
      onClick={async () => {
        setState("saving");
        try {
          const cache = await caches.open("klasio-saved");
          await cache.add(url);
          if (page) await cache.add(page).catch(() => {});
          writeSavedIndex([...readSavedIndex().filter((i) => i.url !== url), { url, title, page, savedAt: new Date().toISOString() }]);
          setState("saved");
          toast.success("Saved for offline use on this device.");
        } catch {
          setState("idle");
          toast.error("Couldn't save this file for offline use.");
        }
      }}
    >
      {state === "saving" ? <Loader2 className="animate-spin" /> : state === "saved" ? <Check /> : <Download />}
      {state === "saved" ? "Saved offline" : "Save offline"}
    </Button>
  );
}

/**
 * Number of assignment drafts stored on this device that haven't synced yet.
 * Draft entries ("klasio:draft:<classwork>:<user>") carry `dirty: true` until
 * the server confirms the save.
 */
export function unsyncedDraftCount(): number {
  try {
    return Object.keys(localStorage).filter((k) => {
      if (!k.startsWith("klasio:draft:")) return false;
      try {
        return (JSON.parse(localStorage.getItem(k) ?? "{}") as { dirty?: boolean }).dirty === true;
      } catch {
        return false;
      }
    }).length;
  } catch {
    return 0;
  }
}

/** Clear offline caches and indexes — called on sign-out so data doesn't linger on shared devices. */
export async function clearOfflineData() {
  try {
    localStorage.removeItem(INDEX_KEY);
    for (const k of Object.keys(localStorage)) if (k.startsWith("klasio:")) localStorage.removeItem(k);
    sessionStorage.clear();
    if ("caches" in window) for (const k of await caches.keys()) if (k.startsWith("klasio-")) await caches.delete(k);
    navigator.serviceWorker?.controller?.postMessage({ type: "clear" });
  } catch {
    /* best effort */
  }
}
