"use client";

import { useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";

/**
 * Run a server action imperatively (buttons, menus, toggles) with pending
 * state, toasts and a router refresh on success.
 */
export function useServerAction<I, R>(
  action: (input: I) => Promise<ActionResult<R>>,
  opts: { success?: string; refresh?: boolean; onSuccess?: (data: R) => void } = {},
) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { success, refresh = true, onSuccess } = opts;
  const run = useCallback(
    (input: I) =>
      new Promise<ActionResult<R>>((resolve) => {
        start(async () => {
          const res = await action(input);
          if (res.ok) {
            if (res.message ?? success) toast.success(res.message ?? success);
            if (refresh) router.refresh();
            onSuccess?.(res.data);
          } else {
            toast.error(res.error);
          }
          resolve(res);
        });
      }),
    [action, success, refresh, router, onSuccess],
  );
  return { run, pending };
}
