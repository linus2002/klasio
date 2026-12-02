"use client";

import { useEffect, useState } from "react";
import { readSavedIndex, type SavedItem } from "@/components/app/offline";
import { formatDateTime } from "@/lib/format";

export function SavedList() {
  const [items, setItems] = useState<SavedItem[] | null>(null);
  useEffect(() => setItems(readSavedIndex()), []);
  if (items === null) return null;
  if (items.length === 0) return <p className="mt-6 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No files saved for offline use on this device yet.</p>;
  return (
    <ul className="mt-6 divide-y rounded-lg border">
      {items.map((i) => (
        <li key={i.url} className="px-4 py-2.5">
          <a href={i.url} target="_blank" rel="noreferrer" className="text-sm font-medium hover:underline">
            {i.title}
          </a>
          <p className="text-xs text-muted-foreground">Saved {formatDateTime(i.savedAt)}</p>
          {i.page && (
            <a href={i.page} className="text-xs text-primary hover:underline">
              Open lesson page
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
