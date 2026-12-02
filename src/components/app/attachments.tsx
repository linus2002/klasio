"use client";

import { useRef, useState } from "react";
import { FileText, Image as ImageIcon, Link2, Loader2, Paperclip, PlayCircle, X, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AttachmentInput, AttachmentView } from "@/lib/attachments";
import { youtubeId } from "@/lib/attachments";
import { fileSize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SaveOffline } from "./offline";

type Item = AttachmentInput & { key: string; size?: number };

export const ACCEPT =
  ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.epub,.txt,.md,.csv,.png,.jpg,.jpeg,.gif,.webp,.mp4,.webm,.mp3,.wav,.ogg,.zip";

export async function uploadFile(file: File): Promise<{ id: string; name: string; size: number; mimeType: string }> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/uploads", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Upload failed.");
  return json;
}

/**
 * Collects files and links; serialises them into a hidden "attachments"
 * input for the surrounding server-action form.
 */
export function AttachmentPicker({ name = "attachments", initial = [], compact }: { name?: string; initial?: Item[]; compact?: boolean }) {
  const [items, setItems] = useState<Item[]>(initial);
  const [uploading, setUploading] = useState(0);
  const [link, setLink] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      setUploading((n) => n + 1);
      try {
        const up = await uploadFile(file);
        setItems((prev) => [...prev, { kind: "FILE", fileId: up.id, title: up.name, size: up.size, key: up.id }]);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Upload failed.");
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  function addLink() {
    const url = link.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(url)) {
      toast.error("Enter a full link starting with https://");
      return;
    }
    setItems((prev) => [...prev, { kind: "LINK", url, key: url + prev.length }]);
    setLink("");
    setLinkOpen(false);
  }

  const payload = items.map((i) => {
    const { key, size, ...rest } = i;
    void key;
    void size;
    return rest;
  });
  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={JSON.stringify(payload)} />
      {items.length > 0 && (
        <ul className="grid gap-1.5">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
              {i.kind === "FILE" ? <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <span className="min-w-0 flex-1 truncate">{i.kind === "FILE" ? i.title : i.url}</span>
              {i.size !== undefined && <span className="text-xs text-muted-foreground">{fileSize(i.size)}</span>}
              <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove attachment" onClick={() => setItems((prev) => prev.filter((x) => x.key !== i.key))}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <input ref={fileInput} type="file" multiple accept={ACCEPT} className="sr-only" id={`${name}-file`} onChange={(e) => onFiles(e.target.files)} />
        <Button type="button" variant="outline" size={compact ? "sm" : "default"} onClick={() => fileInput.current?.click()} disabled={uploading > 0}>
          {uploading > 0 ? <Loader2 className="animate-spin" /> : <Paperclip />}
          {uploading > 0 ? "Uploading…" : "Upload file"}
        </Button>
        <Popover open={linkOpen} onOpenChange={setLinkOpen}>
          <PopoverTrigger render={<Button type="button" variant="outline" size={compact ? "sm" : "default"} />}>
            <Link2 /> Add link
          </PopoverTrigger>
          <PopoverContent className="w-80">
            <div className="grid gap-2">
              <label htmlFor={`${name}-link`} className="text-sm font-medium">
                Link or video URL
              </label>
              <Input
                id={`${name}-link`}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLink();
                  }
                }}
              />
              <Button type="button" onClick={addLink}>
                Add
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

/** Read-only list of attachments with previews for images and embedded YouTube videos. */
export function AttachmentList({ items, className }: { items: AttachmentView[]; className?: string }) {
  if (!items.length) return null;
  return (
    <ul className={cn("grid gap-2 sm:grid-cols-2", className)}>
      {items.map((a) => {
        if (a.file) {
          const isImage = a.file.mimeType.startsWith("image/");
          const href = `/api/files/${a.file.id}`;
          return (
            <li key={a.id} className="flex items-center gap-3 overflow-hidden rounded-lg border">
              <a href={href} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-3 p-2 hover:bg-accent">
                {isImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={href} alt="" className="size-10 shrink-0 rounded object-cover" />
                ) : (
                  <span className="flex size-10 shrink-0 items-center justify-center rounded bg-muted">
                    {a.file.mimeType.startsWith("image/") ? <ImageIcon className="size-5" /> : <FileText className="size-5 text-muted-foreground" />}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{a.title}</span>
                  <span className="block text-xs text-muted-foreground">{fileSize(a.file.size)}</span>
                </span>
              </a>
              <SaveOffline url={href} title={a.title} page={typeof window !== "undefined" ? window.location.pathname : undefined} />
              <a href={`${href}?download=1`} className="mr-2 rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Download ${a.title}`}>
                <Download className="size-4" />
              </a>
            </li>
          );
        }
        const yt = a.url ? youtubeId(a.url) : null;
        if (yt) {
          return (
            <li key={a.id} className="overflow-hidden rounded-lg border sm:col-span-2">
              <div className="aspect-video w-full bg-muted">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${yt}`}
                  title={a.title}
                  className="size-full"
                  allow="accelerometer; encrypted-media; picture-in-picture"
                  allowFullScreen
                  loading="lazy"
                />
              </div>
              <p className="truncate px-3 py-2 text-sm font-medium">{a.title}</p>
            </li>
          );
        }
        return (
          <li key={a.id}>
            <a href={a.url ?? "#"} target="_blank" rel="noreferrer noopener" className="flex items-center gap-3 rounded-lg border p-2 hover:bg-accent">
              <span className="flex size-10 shrink-0 items-center justify-center rounded bg-muted">
                {a.kind === "VIDEO" ? <PlayCircle className="size-5 text-muted-foreground" /> : <Link2 className="size-5 text-muted-foreground" />}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{a.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{a.url}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
