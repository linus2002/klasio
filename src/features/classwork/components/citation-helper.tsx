"use client";

import { useState } from "react";
import { Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelect } from "@/components/app/form";

type Ref = { author: string; title: string; year: string; source: string; url: string };

/** "Reyes, Ana; Cruz, Mateo" → APA "Reyes, A., & Cruz, M." */
function apaAuthors(raw: string) {
  const people = raw.split(/;|\band\b/).map((p) => p.trim()).filter(Boolean);
  const fmt = people.map((p) => {
    const [last, first] = p.includes(",") ? p.split(",").map((s) => s.trim()) : [p.split(" ").slice(-1)[0]!, p.split(" ").slice(0, -1).join(" ")];
    const initials = (first ?? "").split(/\s+/).filter(Boolean).map((n) => `${n[0]!.toUpperCase()}.`).join(" ");
    return initials ? `${last}, ${initials}` : last!;
  });
  if (fmt.length <= 1) return fmt[0] ?? "";
  return `${fmt.slice(0, -1).join(", ")}, & ${fmt[fmt.length - 1]}`;
}

function mlaAuthors(raw: string) {
  const people = raw.split(/;|\band\b/).map((p) => p.trim()).filter(Boolean);
  const toLastFirst = (p: string) => (p.includes(",") ? p : `${p.split(" ").slice(-1)[0]}, ${p.split(" ").slice(0, -1).join(" ")}`.replace(/,\s*$/, ""));
  const toFirstLast = (p: string) => (p.includes(",") ? p.split(",").map((s) => s.trim()).reverse().join(" ") : p);
  if (people.length === 0) return "";
  if (people.length === 1) return toLastFirst(people[0]!);
  if (people.length === 2) return `${toLastFirst(people[0]!)}, and ${toFirstLast(people[1]!)}`;
  return `${toLastFirst(people[0]!)}, et al`;
}

export function formatReference(style: "apa" | "mla", r: Ref) {
  const year = r.year.trim() || "n.d.";
  if (style === "apa") {
    const author = apaAuthors(r.author);
    return [author ? `${author} (${year}).` : `${r.title.trim()}. (${year}).`, author ? `${r.title.trim()}.` : "", r.source.trim() ? `${r.source.trim()}.` : "", r.url.trim()].filter(Boolean).join(" ");
  }
  const author = mlaAuthors(r.author);
  return [author ? `${author}.` : "", `"${r.title.trim()}."`, r.source.trim() ? `${r.source.trim()},` : "", `${r.year.trim() || "n.d."}${r.url.trim() ? "," : "."}`, r.url.trim() ? `${r.url.trim().replace(/^https?:\/\//, "")}.` : ""]
    .filter(Boolean)
    .join(" ");
}

export function CitationHelper({ onInsert }: { onInsert: (citation: string) => void }) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<"apa" | "mla">("apa");
  const [ref, setRef] = useState<Ref>({ author: "", title: "", year: "", source: "", url: "" });
  const preview = ref.title.trim() ? formatReference(style, ref) : "";
  const set = (k: keyof Ref) => (e: React.ChangeEvent<HTMLInputElement>) => setRef((r) => ({ ...r, [k]: e.target.value }));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <Quote /> Cite a source
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,360px)]">
        <div className="grid gap-2.5">
          <div className="grid gap-1">
            <Label htmlFor="cite-style">Style</Label>
            <NativeSelect id="cite-style" value={style} onChange={(e) => setStyle(e.target.value as "apa" | "mla")}>
              <option value="apa">APA 7</option>
              <option value="mla">MLA 9</option>
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cite-author">Author(s)</Label>
            <Input id="cite-author" value={ref.author} onChange={set("author")} placeholder="Last, First; Last, First" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cite-title">Title</Label>
            <Input id="cite-title" value={ref.title} onChange={set("title")} />
          </div>
          <div className="grid grid-cols-[90px_1fr] gap-2">
            <div className="grid gap-1">
              <Label htmlFor="cite-year">Year</Label>
              <Input id="cite-year" value={ref.year} onChange={set("year")} inputMode="numeric" maxLength={4} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="cite-source">Publisher or site</Label>
              <Input id="cite-source" value={ref.source} onChange={set("source")} />
            </div>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cite-url">URL</Label>
            <Input id="cite-url" value={ref.url} onChange={set("url")} placeholder="https://" />
          </div>
          {preview && <p className="rounded-md bg-muted p-2 text-xs leading-relaxed">{preview}</p>}
          <Button
            type="button"
            disabled={!preview}
            onClick={() => {
              onInsert(preview);
              setRef({ author: "", title: "", year: "", source: "", url: "" });
              setOpen(false);
            }}
          >
            Add to my response
          </Button>
          <p className="text-xs text-muted-foreground">Always double-check citations against your teacher&apos;s style guide.</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
