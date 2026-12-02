"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { clearSearchHistoryAction, suggestAction } from "../actions";
import type { SearchResult } from "../server";

const LABEL: Record<string, string> = { classes: "Class", people: "Person", classwork: "Classwork", resources: "Library", events: "Event", posts: "Post", messages: "Message", banks: "Bank" };

export function SearchForm({ initial, type }: { initial: string; type: string | null }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [suggestions, setSuggestions] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2 || query === initial) {
      setSuggestions([]);
      return;
    }
    const id = ++seq.current;
    const t = setTimeout(async () => {
      const res = await suggestAction({ q: query });
      if (id === seq.current && res.ok) {
        setSuggestions(res.data);
        setActive(-1);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, initial]);

  const submit = () => {
    const query = q.trim();
    if (!query) return;
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(query)}${type ? `&type=${type}` : ""}`);
  };

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        if (active >= 0 && suggestions[active]) router.push(suggestions[active]!.href);
        else submit();
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <label htmlFor="search-q" className="sr-only">
        Search
      </label>
      <input
        id="search-q"
        value={q}
        autoFocus={!initial}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(suggestions.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(-1, a - 1));
          } else if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Search classes, people, classwork, library, calendar…"
        className="h-11 w-full rounded-xl border bg-card pr-24 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        role="combobox"
        aria-expanded={open && suggestions.length > 0}
        aria-controls="search-suggestions"
        aria-activedescendant={active >= 0 ? `sugg-${active}` : undefined}
        autoComplete="off"
      />
      <Button type="submit" size="sm" className="absolute top-1/2 right-1.5 -translate-y-1/2">
        Search
      </Button>
      {open && suggestions.length > 0 && (
        <ul id="search-suggestions" role="listbox" className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border bg-popover p-1 shadow-md">
          {suggestions.map((s, i) => (
            <li key={`${s.type}-${s.id}`} id={`sugg-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => router.push(s.href)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === active ? "bg-accent" : "hover:bg-accent"}`}
              >
                <span className="w-20 shrink-0 text-xs text-muted-foreground">{LABEL[s.type] ?? s.type}</span>
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
                {s.meta && <span className="hidden max-w-40 truncate text-xs text-muted-foreground sm:block">{s.meta}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export function ClearHistoryButton() {
  const { run, pending } = useServerAction(clearSearchHistoryAction);
  return (
    <Button variant="ghost" size="sm" disabled={pending} onClick={() => run({})}>
      Clear history
    </Button>
  );
}
