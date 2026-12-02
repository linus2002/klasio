"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useRealtime } from "@/hooks/use-realtime";

/**
 * Refreshes the current server-rendered page when a matching real-time event
 * arrives (debounced so bursts of activity cause a single refresh).
 */
export function LiveRefresh({ types, classroomId, conversationId }: { types: string[]; classroomId?: string; conversationId?: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useRealtime((e) => {
    if (!types.includes(e.type)) return;
    if (classroomId && e.classroomId !== classroomId) return;
    if (conversationId && e.conversationId !== conversationId) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 400);
  });
  return null;
}
