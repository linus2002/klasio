"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { actionViewer } from "@/server/authz/viewer";
import { enforceRateLimit } from "@/server/rate-limit";
import { runSearch, SEARCH_TYPES } from "./server";
import { emptySchema, suggestSchema } from "./schemas";

/** Top matches while typing (debounced on the client). */
export const suggestAction = defineAction(suggestSchema, async ({ q }) => {
  const viewer = await actionViewer();
  const query = q.trim();
  if (query.length < 2) return ok([]);
  await enforceRateLimit(`suggest:${viewer.user.id}`, 120, 60);
  const results = await runSearch(viewer, query, ["classes", "people", "classwork", "resources", "events"], 3);
  return ok(SEARCH_TYPES.flatMap((t) => results[t]).slice(0, 8));
});

export const clearSearchHistoryAction = defineAction(emptySchema, async () => {
  const viewer = await actionViewer();
  await db.searchHistory.deleteMany({ where: { userId: viewer.user.id } });
  return ok(null, "Search history cleared.");
});
