"use client";

import { useRef, useState } from "react";
import { FolderInput, History, Loader2, Pencil, Share2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { ResourceType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { ACCEPT, uploadFile } from "@/components/app/attachments";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { formatDateTime, fileSize } from "@/lib/format";
import {
  addVersionAction,
  deleteResourceAction,
  moveResourceAction,
  publishResourceAction,
  restoreVersionAction,
  reviewResourceAction,
  updateResourceAction,
} from "../actions";
import { RESOURCE_TYPE_LABELS } from "./labels";
import { ScopeFields, type Targets } from "./resource-dialogs";

type ResourceInfo = {
  id: string;
  title: string;
  description: string | null;
  type: ResourceType;
  tags: string[];
  category: string | null;
  allowDownload: boolean;
  scope: string;
  classroomId: string | null;
  departmentId: string | null;
  folderId: string | null;
  isLink: boolean;
};

export function ResourceManageBar({ r, targets, folders }: { r: ResourceInfo; targets: Targets; folders: { id: string; name: string }[] }) {
  const [dialog, setDialog] = useState<null | "edit" | "share" | "version" | "move">(null);
  const del = useServerAction(deleteResourceAction, { refresh: false });
  const close = () => setDialog(null);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => setDialog("edit")}>
        <Pencil /> Edit details
      </Button>
      <Button variant="outline" onClick={() => setDialog("share")}>
        <Share2 /> Share
      </Button>
      <Button variant="outline" onClick={() => setDialog("version")}>
        <Upload /> New version
      </Button>
      {folders.length > 0 && (
        <Button variant="outline" onClick={() => setDialog("move")}>
          <FolderInput /> Move
        </Button>
      )}
      <Confirm
        title="Delete this resource?"
        description="It will be removed from every library it's shared to. Classwork that linked to it keeps working only for its attachments."
        confirmLabel="Delete"
        onConfirm={() => del.run({ id: r.id })}
        trigger={(open) => (
          <Button variant="destructive" onClick={open}>
            <Trash2 /> Delete
          </Button>
        )}
      />

      <Dialog open={dialog === "edit"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit details</DialogTitle>
          </DialogHeader>
          <ActionForm action={updateResourceAction} className="grid gap-4" onSuccess={close}>
            <input type="hidden" name="id" value={r.id} />
            <Field label="Title" name="title">
              <Input id="title" name="title" defaultValue={r.title} required />
            </Field>
            <Field label="Description" name="description" optional>
              <Textarea id="description" name="description" defaultValue={r.description ?? ""} rows={3} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type" name="type">
                <NativeSelect id="type" name="type" defaultValue={r.type}>
                  {Object.entries(RESOURCE_TYPE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Category" name="category" optional>
                <Input id="category" name="category" defaultValue={r.category ?? ""} />
              </Field>
            </div>
            <Field label="Tags" name="tags" optional hint="Separate with commas.">
              <Input id="tags" name="tags" defaultValue={r.tags.join(", ")} />
            </Field>
            <CheckboxField name="allowDownload" label="Allow downloads" description="When off, people can view the file in the browser but the download button is hidden." defaultChecked={r.allowDownload} />
            <DialogFooter>
              <SubmitButton>Save</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "share"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share</DialogTitle>
            <DialogDescription>Move this resource to a class or a shared library. Shared libraries may require approval by your institution.</DialogDescription>
          </DialogHeader>
          <ActionForm action={publishResourceAction} className="grid gap-4" onSuccess={close}>
            <input type="hidden" name="id" value={r.id} />
            <ScopeFields targets={targets} defaultScope={r.scope} defaultClassroomId={r.classroomId ?? undefined} defaultDepartmentId={r.departmentId ?? undefined} />
            <DialogFooter>
              <SubmitButton>Save sharing</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "version"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload a new version</DialogTitle>
            <DialogDescription>Earlier versions stay in the history and can be restored.</DialogDescription>
          </DialogHeader>
          <NewVersionForm resourceId={r.id} isLink={r.isLink} onDone={close} />
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "move"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move to folder</DialogTitle>
          </DialogHeader>
          <ActionForm action={moveResourceAction} className="grid gap-4" onSuccess={close}>
            <input type="hidden" name="id" value={r.id} />
            <Field label="Folder" name="folderId">
              <NativeSelect id="folderId" name="folderId" defaultValue={r.folderId ?? ""}>
                <option value="">No folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <SubmitButton>Move</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NewVersionForm({ resourceId, isLink, onDone }: { resourceId: string; isLink: boolean; onDone: () => void }) {
  const [file, setFile] = useState<{ id: string; name: string; size: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [mode, setMode] = useState<"file" | "link">(isLink ? "link" : "file");
  const ref = useRef<HTMLInputElement>(null);
  return (
    <ActionForm action={addVersionAction} className="grid gap-4" onSuccess={onDone}>
      <input type="hidden" name="resourceId" value={resourceId} />
      <NativeSelect value={mode} onChange={(e) => setMode(e.target.value as "file" | "link")} aria-label="Version source">
        <option value="file">Upload a file</option>
        <option value="link">Use a link</option>
      </NativeSelect>
      {mode === "file" ? (
        <Field label="File" name="url">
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
          <Button type="button" variant="outline" onClick={() => ref.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 className="animate-spin" /> : <Upload />}
            {file ? `${file.name} (${fileSize(file.size)})` : uploading ? "Uploading…" : "Choose file"}
          </Button>
        </Field>
      ) : (
        <Field label="Link" name="url">
          <Input id="url" name="url" type="url" placeholder="https://" required />
        </Field>
      )}
      <Field label="What changed?" name="note" optional>
        <Input id="note" name="note" maxLength={300} />
      </Field>
      <DialogFooter>
        <SubmitButton disabled={uploading || (mode === "file" && !file)}>Save version</SubmitButton>
      </DialogFooter>
    </ActionForm>
  );
}

type Version = { id: string; version: number; note: string | null; createdAt: Date; url: string | null; file: { id: string; originalName: string; size: number } | null };

export function VersionHistory({ versions, canManage, allowDownload }: { versions: Version[]; canManage: boolean; allowDownload: boolean }) {
  const restore = useServerAction(restoreVersionAction);
  return (
    <ol className="grid gap-2">
      {versions.map((v, i) => (
        <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <History className="size-4 text-muted-foreground" aria-hidden />
          <span className="font-medium">Version {v.version}</span>
          {i === 0 && <span className="text-xs text-primary">Current</span>}
          <span className="text-xs text-muted-foreground">{formatDateTime(v.createdAt)}</span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{v.note}</span>
          {v.file && (allowDownload || canManage) && (
            <a className="text-xs text-primary hover:underline" href={`/api/files/${v.file.id}`} target="_blank" rel="noreferrer">
              View {v.file.originalName}
            </a>
          )}
          {v.url && (
            <a className="max-w-48 truncate text-xs text-primary hover:underline" href={v.url} target="_blank" rel="noreferrer noopener">
              {v.url}
            </a>
          )}
          {canManage && i > 0 && (
            <Button size="xs" variant="outline" disabled={restore.pending} onClick={() => restore.run({ versionId: v.id })}>
              Restore
            </Button>
          )}
        </li>
      ))}
    </ol>
  );
}

export function ReviewPanel({ id }: { id: string }) {
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  return (
    <ActionForm action={reviewResourceAction} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <Field label="Note to the author" name="note" optional={decision === "APPROVED"}>
        <Textarea id="note" name="note" rows={2} placeholder={decision === "REJECTED" ? "What needs to change?" : "Optional"} />
      </Field>
      <div className="flex gap-2">
        <SubmitButton>{decision === "APPROVED" ? "Approve and publish" : "Request changes"}</SubmitButton>
        <Button type="button" variant="outline" onClick={() => setDecision(decision === "APPROVED" ? "REJECTED" : "APPROVED")}>
          {decision === "APPROVED" ? "Request changes instead" : "Approve instead"}
        </Button>
      </div>
    </ActionForm>
  );
}
