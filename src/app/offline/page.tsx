import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { SavedList } from "./saved-list";

export const metadata: Metadata = { title: "Offline" };

/** Shown by the service worker when a page isn't available offline. */
export default function OfflinePage() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-12">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold">You&apos;re offline</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This page hasn&apos;t been saved on this device. Pages you opened recently and files you saved for offline use are listed below. Unsent drafts stay on this
        device and sync when you reconnect.
      </p>
      <SavedList />
      <Link href="/dashboard" className="mt-6 inline-block text-sm text-primary hover:underline">
        Try again
      </Link>
    </main>
  );
}
