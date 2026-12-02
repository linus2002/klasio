"use client";

import { useRef, useState } from "react";
import { FileText, FolderPlus, Link2, Loader2, Plus, Star, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { ACCEPT, uploadFile } from "@/components/app/attachments";
import { useServerAction } from "@/components/app/use-action";
import { fileSize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createFolderAction, createResourceAction, toggleFavoriteAction } from "../actions";
import { RESOURCE_TYPE_LABELS } from "./labels";

export type Targets = {
  classes: { id: string; name: string; section: string | null }[];
  departments: { id: string; name: string }[];
  canPublish: boolean;
  isStaff: boolean;
};

export function ScopeFields({ targets, defaultScope = "PERSONAL", defaultClassroomId, defaultDepartmentId }: { targets: Targets; defaultScope?: string; defaultClassroomId?: string; defaultDepartmentId?: string }) {
  const [scope, setScope] = useState(defaultScope);
  if (!targets.isStaff) return <input type="hidden" name="scope" value="PERSONAL" />;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Library" name="scope">
        <NativeSelect id="scope" name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="PERSONAL">My library (private)</option>
          {targets.classes.length > 0 && <option value="CLASSROOM">A class I teach</option>}
          {targets.canPublish && <option value="DEPARTMENT">Department library</option>}
          {targets.canPublish && <option value="INSTITUTION">Institution library</option>}
        </NativeSelect>
      </Field>
      {scope === "CLASSROOM" && (
        <Field label="Class" name="classroomId">
          <NativeSelect id="classroomId" name="classroomId" defaultValue={defaultClassroomId}>
            {targets.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.section ? ` · ${c.section}` : ""}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      {(scope === "DEPARTMENT" || scope === "INSTITUTION") && (
        <Field label="Department" name="departmentId" optional={scope === "INSTITUTION"}>
          <NativeSelect id="departmentId" name="departmentId" defaultValue={defaultDepartmentId ?? ""}>
            {scope === "INSTITUTION" && <option value="">None</option>}
            {targets.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
    </div>
  );
}

export function NewResourceDialog({ targets, folderId, defaultScope }: { targets: Targets; folderId?: string; defaultScope?: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"file" | "link">("file");
  const [file, setFile] = useState<{ id: string; name: string; size: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function onFile(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    try {
      const up = await uploadFile(f);
      setFile({ id: up.id, name: up.name, size: up.size });
      if (!title) setTitle(up.name.replace(/\.[^.]+$/, ""));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }

  function reset() {
    setFile(null);
    setTitle("");
    setMode("file");
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> Add resource
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) reset();
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a resource</DialogTitle>
            <DialogDescription>Upload a file or link to a web page or video.</DialogDescription>
          </DialogHeader>
          <ActionForm action={createResourceAction} className="grid gap-4" refresh={false}>
            {folderId && <input type="hidden" name="folderId" value={folderId} />}
            <div className="flex gap-1 rounded-lg bg-muted p-1" role="tablist" aria-label="Resource source">
              {(["file", "link"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm", mode === m ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}
                >
                  {m === "file" ? <Upload className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
                  {m === "file" ? "Upload file" : "Link"}
                </button>
              ))}
            </div>
            {mode === "file" ? (
              <Field label="File" name="url" hint="PDF, Office documents, images, audio, video, e-books and more.">
                <input type="hidden" name="fileId" value={file?.id ?? ""} />
                <input ref={input} type="file" accept={ACCEPT} className="sr-only" id="resource-file" onChange={(e) => onFile(e.target.files?.[0])} />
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
                  <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={uploading}>
                    {uploading ? <Loader2 className="animate-spin" /> : <Upload />}
                    {uploading ? "Uploading…" : "Choose file"}
                  </Button>
                )}
              </Field>
            ) : (
              <Field label="Link" name="url">
                <Input id="url" name="url" type="url" placeholder="https://" required />
              </Field>
            )}
            <Field label="Title" name="title">
              <Input id="title" name="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </Field>
            <Field label="Description" name="description" optional>
              <Textarea id="description" name="description" rows={3} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type" name="type" hint="Leave on automatic to detect from the file.">
                <NativeSelect id="type" name="type" defaultValue="">
                  <option value="">Automatic</option>
                  {Object.entries(RESOURCE_TYPE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Category" name="category" optional>
                <Input id="category" name="category" placeholder="e.g. Biology" />
              </Field>
            </div>
            <Field label="Tags" name="tags" optional hint="Separate with commas.">
              <Input id="tags" name="tags" placeholder="cells, lab, worksheet" />
            </Field>
            <ScopeFields targets={targets} defaultScope={defaultScope} />
            <CheckboxField name="allowDownload" label="Allow downloads" description="When off, people can only view the file in the browser." defaultChecked />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Saving…" disabled={uploading || (mode === "file" && !file)}>
                Add resource
              </SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function NewFolderDialog({ scope, parentId, departmentId }: { scope: "PERSONAL" | "DEPARTMENT" | "INSTITUTION"; parentId?: string; departmentId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FolderPlus /> New folder
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New folder</DialogTitle>
            <DialogDescription>
              {scope === "PERSONAL" ? "Only you can see folders in your library." : "Shared folders act as collections everyone with access to this library can browse."}
            </DialogDescription>
          </DialogHeader>
          <ActionForm action={createFolderAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            <input type="hidden" name="scope" value={scope} />
            {parentId && <input type="hidden" name="parentId" value={parentId} />}
            {departmentId && <input type="hidden" name="departmentId" value={departmentId} />}
            <Field label="Folder name" name="name">
              <Input id="name" name="name" required autoFocus />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton>Create folder</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function FavoriteButton({ id, favorite, withLabel }: { id: string; favorite: boolean; withLabel?: boolean }) {
  const { run, pending } = useServerAction(toggleFavoriteAction);
  return (
    <Button
      type="button"
      variant={withLabel ? "outline" : "ghost"}
      size={withLabel ? "default" : "icon-sm"}
      disabled={pending}
      aria-pressed={favorite}
      aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
      onClick={() => run({ id })}
    >
      <Star className={cn(favorite && "fill-warning text-warning")} />
      {withLabel && (favorite ? "Favorited" : "Favorite")}
    </Button>
  );
}
