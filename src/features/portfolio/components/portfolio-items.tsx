"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, FileText, Link2, Loader2, MoreVertical, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ActionForm, DateTimeField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { ACCEPT, uploadFile } from "@/components/app/attachments";
import { Confirm } from "@/components/app/confirm";
import { Pill } from "@/components/app/status-badge";
import { RichText } from "@/components/app/rich-text";
import { useServerAction } from "@/components/app/use-action";
import { fileSize, formatDate } from "@/lib/format";
import { deleteItemAction, regenerateLinkAction, saveItemAction, setVisibilityAction } from "../actions";

export const KIND_LABELS: Record<string, string> = {
  project: "Project",
  submission: "Classwork",
  achievement: "Achievement",
  certificate: "Certificate",
  reflection: "Reflection",
  milestone: "Milestone",
};

export const VIS_LABELS: Record<string, string> = {
  PRIVATE: "Only me",
  TEACHERS: "My teachers and family",
  GUARDIANS: "My family only",
  LINK: "Anyone with the link",
};

export type PortfolioItemView = {
  id: string;
  kind: string;
  title: string;
  description: string | null;
  reflection: string | null;
  skills: string[];
  url: string | null;
  visibility: string;
  shareToken: string | null;
  occurredAt: Date;
  submissionId: string | null;
  submission: { classworkTitle: string; classroomName: string; href: string } | null;
  file: { id: string; originalName: string; mimeType: string; size: number } | null;
};

type SubmissionOption = { id: string; label: string };

export function ItemDialog({ submissions, item, trigger }: { submissions: SubmissionOption[]; item?: PortfolioItemView; trigger: (open: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(item?.kind ?? "project");
  const [file, setFile] = useState<{ id: string; name: string; size: number } | null>(item?.file ? { id: item.file.id, name: item.file.originalName, size: item.file.size } : null);
  const [uploading, setUploading] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{item ? "Edit portfolio item" : "Add to your portfolio"}</DialogTitle>
            <DialogDescription>Collect work you&apos;re proud of and reflect on what you learned.</DialogDescription>
          </DialogHeader>
          <ActionForm action={saveItemAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            {item && <input type="hidden" name="id" value={item.id} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Kind" name="kind">
                <NativeSelect id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                  {Object.entries(KIND_LABELS).map(([v, l]) => (
                    <option key={v} value={v} disabled={v === "submission" && submissions.length === 0}>
                      {l}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Date" name="occurredAt" optional>
                <DateTimeField name="occurredAt" dateOnly defaultValue={item?.occurredAt ?? new Date()} />
              </Field>
            </div>
            {kind === "submission" && (
              <Field label="Returned classwork" name="submissionId">
                <NativeSelect id="submissionId" name="submissionId" defaultValue={item?.submissionId ?? ""}>
                  {submissions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            <Field label="Title" name="title">
              <Input id="title" name="title" defaultValue={item?.title} required />
            </Field>
            <Field label="Description" name="description" optional>
              <Textarea id="description" name="description" defaultValue={item?.description ?? ""} rows={2} />
            </Field>
            <Field label="Reflection" name="reflection" optional hint="What did you learn? What would you do differently?">
              <Textarea id="reflection" name="reflection" defaultValue={item?.reflection ?? ""} rows={4} />
            </Field>
            <Field label="Skills" name="skills" optional hint="Separate with commas, e.g. data analysis, teamwork.">
              <Input id="skills" name="skills" defaultValue={item?.skills.join(", ")} />
            </Field>
            <Field label={kind === "certificate" ? "Certificate file" : "File"} name="fileId" optional>
              <input type="hidden" name="fileId" value={file?.id ?? ""} />
              <input
                ref={ref}
                type="file"
                accept={ACCEPT}
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploading(true);
                  try {
                    const up = await uploadFile(f);
                    setFile({ id: up.id, name: up.name, size: up.size });
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Upload failed.");
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              {file ? (
                <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <FileText className="size-4 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="text-xs text-muted-foreground">{fileSize(file.size)}</span>
                  <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove file" onClick={() => setFile(null)}>
                    <X />
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="outline" onClick={() => ref.current?.click()} disabled={uploading}>
                  {uploading ? <Loader2 className="animate-spin" /> : <Upload />}
                  {uploading ? "Uploading…" : "Upload file"}
                </Button>
              )}
            </Field>
            <Field label="Link" name="url" optional>
              <Input id="url" name="url" type="url" defaultValue={item?.url ?? ""} placeholder="https://" />
            </Field>
            <Field label="Who can see this" name="visibility">
              <NativeSelect id="visibility" name="visibility" defaultValue={item?.visibility ?? "PRIVATE"}>
                {Object.entries(VIS_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <SubmitButton disabled={uploading}>{item ? "Save" : "Add item"}</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AddItemButton({ submissions }: { submissions: SubmissionOption[] }) {
  return (
    <ItemDialog
      submissions={submissions}
      trigger={(open) => (
        <Button onClick={open}>
          <Plus /> Add item
        </Button>
      )}
    />
  );
}

export function PortfolioCard({ item, editable, submissions }: { item: PortfolioItemView; editable: boolean; submissions: SubmissionOption[] }) {
  const vis = useServerAction(setVisibilityAction);
  const regen = useServerAction(regenerateLinkAction);
  const del = useServerAction(deleteItemAction);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const shareUrl = item.shareToken && origin ? `${origin}/p/${item.shareToken}` : null;
  return (
    <li className="flex flex-col rounded-xl border bg-card p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Pill>{KIND_LABELS[item.kind] ?? item.kind}</Pill>
            {editable && <Pill tone={item.visibility === "PRIVATE" ? "muted" : "info"}>{VIS_LABELS[item.visibility]}</Pill>}
          </div>
          <h3 className="mt-2 font-medium">{item.title}</h3>
          <p className="text-xs text-muted-foreground">{formatDate(item.occurredAt)}</p>
        </div>
        {editable && (
          <ItemDialog
            item={item}
            submissions={submissions}
            trigger={(openEdit) => (
              <Confirm
                title="Remove this item?"
                description="It will be removed from your portfolio. The original classwork isn't affected."
                confirmLabel="Remove"
                onConfirm={() => del.run({ id: item.id })}
                trigger={(openDel) => (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Options for ${item.title}`} />}>
                      <MoreVertical />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem onClick={openEdit}>Edit</DropdownMenuItem>
                      {item.visibility !== "LINK" ? (
                        <DropdownMenuItem onClick={() => vis.run({ id: item.id, visibility: "LINK" })}>Create share link</DropdownMenuItem>
                      ) : (
                        <>
                          <DropdownMenuItem
                            onClick={async () => {
                              if (!shareUrl) return;
                              await navigator.clipboard.writeText(shareUrl);
                              toast.success("Link copied.");
                            }}
                          >
                            Copy share link
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => regen.run({ id: item.id })}>Create a new link</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => vis.run({ id: item.id, visibility: "TEACHERS" })}>Stop link sharing</DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onClick={openDel}>
                        Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              />
            )}
          />
        )}
      </div>
      {item.description && <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>}
      {item.submission && (
        <a href={item.submission.href} className="mt-2 text-sm text-primary hover:underline">
          {item.submission.classworkTitle} · {item.submission.classroomName}
        </a>
      )}
      {item.reflection && (
        <blockquote className="mt-3 border-l-2 pl-3">
          <p className="mb-1 text-xs text-muted-foreground">Reflection</p>
          <RichText text={item.reflection} />
        </blockquote>
      )}
      {item.skills.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {item.skills.map((s) => (
            <Pill key={s} tone="info">
              {s}
            </Pill>
          ))}
        </div>
      )}
      <div className="mt-auto flex flex-wrap gap-3 pt-3 text-sm">
        {item.file && (
          <a href={`/api/files/${item.file.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
            <FileText className="size-4" aria-hidden /> {item.file.originalName}
          </a>
        )}
        {item.url && (
          <a href={item.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-primary hover:underline">
            <ExternalLink className="size-4" aria-hidden /> Open link
          </a>
        )}
        {editable && item.visibility === "LINK" && shareUrl && (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
            onClick={async () => {
              await navigator.clipboard.writeText(shareUrl);
              toast.success("Link copied.");
            }}
          >
            <Link2 className="size-4" aria-hidden /> <Copy className="size-3" aria-hidden /> Copy link
          </button>
        )}
      </div>
    </li>
  );
}
