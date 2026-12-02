"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, Field, SubmitButton } from "@/components/app/form";
import { AttachmentPicker } from "@/components/app/attachments";
import { UserAvatar } from "@/components/app/user-avatar";
import { searchRecipientsAction, startConversationAction } from "../actions";

type Person = { id: string; name: string; email?: string; roles?: string[] };

const ROLE: Record<string, string> = {
  INSTITUTION_ADMIN: "Admin",
  REGISTRAR: "Registrar",
  TEACHER: "Teacher",
  TEACHING_ASSISTANT: "Teaching assistant",
  STUDENT: "Student",
  PARENT: "Parent",
};

export function ComposeMessage({ preset, classroom }: { preset?: Person | null; classroom?: { id: string; name: string; students: number } | null }) {
  const [selected, setSelected] = useState<Person[]>(preset ? [preset] : []);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Person[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (classroom) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await searchRecipientsAction({ q });
      if (res.ok) setResults(res.data);
    }, 200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [q, classroom]);

  const add = (p: Person) => {
    setSelected((s) => (s.some((x) => x.id === p.id) ? s : [...s, p]));
    setQ("");
    setOpen(false);
  };
  const choices = results.filter((r) => !selected.some((s) => s.id === r.id));

  return (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <h2 className="mb-4 text-lg font-semibold">New message</h2>
      <ActionForm action={startConversationAction} className="grid gap-4" refresh={false}>
        {classroom ? (
          <>
            <input type="hidden" name="classroomId" value={classroom.id} />
            <p className="rounded-lg border bg-surface px-3 py-2 text-sm">
              To all {classroom.students} students in <span className="font-medium">{classroom.name}</span>
            </p>
          </>
        ) : (
          <Field label="To" name="recipientIds">
            <div className="relative">
              <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40">
                {selected.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-primary-soft py-0.5 pr-1 pl-2 text-xs">
                    <input type="hidden" name="recipientIds[]" value={p.id} />
                    {p.name}
                    <button type="button" className="rounded-full p-0.5 hover:bg-background/60" aria-label={`Remove ${p.name}`} onClick={() => setSelected((s) => s.filter((x) => x.id !== p.id))}>
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                <input
                  id="recipientIds"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setOpen(true);
                  }}
                  onFocus={() => setOpen(true)}
                  onBlur={() => setTimeout(() => setOpen(false), 150)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (choices[0]) add(choices[0]);
                    }
                    if (e.key === "Backspace" && !q && selected.length) setSelected((s) => s.slice(0, -1));
                  }}
                  placeholder={selected.length ? "" : "Search people you can message"}
                  className="h-7 min-w-32 flex-1 bg-transparent text-sm outline-none"
                  role="combobox"
                  aria-expanded={open}
                  aria-controls="recipient-options"
                  autoComplete="off"
                />
              </div>
              {open && choices.length > 0 && (
                <ul id="recipient-options" role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border bg-popover p-1 shadow-md">
                  {choices.map((p) => (
                    <li key={p.id} role="option" aria-selected={false}>
                      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(p)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent">
                        <UserAvatar name={p.name} id={p.id} size="xs" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{p.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{p.roles?.map((r) => ROLE[r] ?? r).join(", ")}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {open && q && choices.length === 0 && (
                <p className="absolute z-20 mt-1 w-full rounded-lg border bg-popover p-3 text-sm text-muted-foreground shadow-md">No one you can message matches “{q}”.</p>
              )}
            </div>
          </Field>
        )}
        {!classroom && selected.length > 1 && (
          <Field label="Group name" name="title" optional>
            <Input id="title" name="title" maxLength={120} />
          </Field>
        )}
        <Field label="Message" name="body">
          <Textarea id="body" name="body" rows={5} required />
        </Field>
        <AttachmentPicker compact />
        <div className="flex justify-end">
          <SubmitButton pendingLabel="Sending…">Send</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
