"use client";

import { useState } from "react";
import { Check, Copy, Maximize2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/** "Class code" card shown beside the stream. */
export function ClassCodeCard({ code, className }: { code: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <section className={`rounded-lg border bg-card p-4 ${className ?? ""}`}>
      <h2 className="text-sm font-medium">Class code</h2>
      <div className="mt-1 flex items-center gap-1">
        <span className="font-mono text-2xl font-medium tracking-wide text-primary">{code}</span>
        <button
          type="button"
          className="ml-auto rounded-full p-2 text-muted-foreground hover:bg-accent"
          aria-label="Copy class code"
          onClick={async () => {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            toast.success("Class code copied.");
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
        <button type="button" className="rounded-full p-2 text-muted-foreground hover:bg-accent" aria-label="Display class code full screen" onClick={() => setOpen(true)}>
          <Maximize2 className="size-4" />
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogTitle className="text-center text-muted-foreground">Class code</DialogTitle>
          <p className="py-12 text-center font-mono text-6xl font-semibold tracking-[0.2em] text-primary sm:text-8xl">{code}</p>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Backwards-compatible inline chip (used on banners). */
export const ClassCodeChip = ClassCodeCard;
