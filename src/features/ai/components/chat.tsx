"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Send, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/app/form";
import { RichText } from "@/components/app/rich-text";
import { cn } from "@/lib/utils";

type Turn = { role: "user" | "assistant"; content: string };
type ClassOption = { id: string; name: string };

const STORAGE_PREFIX = "klasio:chat:";

/**
 * Streaming chat with the learning or teacher assistant. The conversation is
 * kept in this browser tab's sessionStorage only (not on the server beyond
 * the per-message usage log).
 */
export function AssistantChat({ mode, classes, suggestions }: { mode: "student_tutor" | "teacher_assistant"; classes: ClassOption[]; suggestions: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [classroomId, setClassroomId] = useState("");
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const key = STORAGE_PREFIX + mode;

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) setTurns(JSON.parse(saved));
    } catch {
      /* storage unavailable */
    }
  }, [key]);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(turns.slice(-40)));
    } catch {
      /* ignore */
    }
    bottom.current?.scrollIntoView({ block: "end" });
  }, [turns, key]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const history: Turn[] = [...turns, { role: "user", content }];
    setTurns([...history, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, classroomId: classroomId || null, messages: history.slice(-20) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "The assistant is unavailable." }));
        setTurns([...history, { role: "assistant", content: `⚠ ${err.error}` }]);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setTurns([...history, { role: "assistant", content: acc }]);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setTurns([...history, { role: "assistant", content: "⚠ Connection lost. Please try again." }]);
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  return (
    <div className="flex h-[min(70vh,720px)] flex-col rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <label htmlFor="chat-class" className="text-sm text-muted-foreground">
          Class
        </label>
        <NativeSelect id="chat-class" value={classroomId} onChange={(e) => setClassroomId(e.target.value)} className="h-8 w-auto max-w-56">
          <option value="">General</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <Button variant="ghost" size="sm" className="ml-auto" disabled={busy || turns.length === 0} onClick={() => setTurns([])}>
          <Trash2 /> Clear
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite" aria-busy={busy}>
        {turns.length === 0 ? (
          <div className="mx-auto max-w-md py-8 text-center">
            <p className="font-medium">{mode === "student_tutor" ? "What would you like to understand better?" : "What can I help you prepare?"}</p>
            <div className="mt-4 grid gap-2">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="rounded-lg border px-3 py-2 text-left text-sm hover:bg-accent">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="grid gap-4">
            {turns.map((t, i) => (
              <li key={i} className={cn("flex", t.role === "user" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2.5", t.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted")}>
                  {t.content ? <RichText text={t.content} /> : <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Thinking" />}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div ref={bottom} />
      </div>
      <form
        className="flex items-end gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <label htmlFor="chat-input" className="sr-only">
          Message the assistant
        </label>
        <Textarea
          id="chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          rows={2}
          maxLength={12000}
          placeholder={mode === "student_tutor" ? "Ask about a concept, or paste your attempt for feedback…" : "Ask for ideas, explanations or drafts…"}
          className="min-h-11 resize-none"
        />
        {busy ? (
          <Button type="button" variant="outline" onClick={() => abort.current?.abort()} aria-label="Stop">
            <Square />
          </Button>
        ) : (
          <Button type="submit" disabled={!input.trim()} aria-label="Send">
            <Send />
          </Button>
        )}
      </form>
    </div>
  );
}
