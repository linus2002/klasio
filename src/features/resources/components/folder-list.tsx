"use client";

import Link from "next/link";
import { useState } from "react";
import { Folder, MoreVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { deleteFolderAction, moveFolderAction, renameFolderAction } from "../actions";

type FolderItem = { id: string; name: string; count: number; canManage: boolean };

export function FolderList({ folders, allFolders, hrefFor }: { folders: FolderItem[]; allFolders: { id: string; name: string; parentId: string | null }[]; hrefFor: Record<string, string> }) {
  if (!folders.length) return null;
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label="Folders">
      {folders.map((f) => (
        <FolderRow key={f.id} folder={f} href={hrefFor[f.id]!} allFolders={allFolders} />
      ))}
    </ul>
  );
}

function FolderRow({ folder, href, allFolders }: { folder: FolderItem; href: string; allFolders: { id: string; name: string; parentId: string | null }[] }) {
  const [rename, setRename] = useState(false);
  const [move, setMove] = useState(false);
  const del = useServerAction(deleteFolderAction);
  // Exclude this folder and its descendants as move targets.
  const descendants = new Set<string>([folder.id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of allFolders) if (f.parentId && descendants.has(f.parentId) && !descendants.has(f.id)) {
      descendants.add(f.id);
      grew = true;
    }
  }
  return (
    <li className="flex items-center gap-2 rounded-xl border bg-card pr-1">
      <Link href={href} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 hover:underline">
        <Folder className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 truncate text-sm font-medium">{folder.name}</span>
        <span className="ml-auto text-xs text-muted-foreground">{folder.count}</span>
      </Link>
      {folder.canManage && (
        <Confirm
          title={`Delete "${folder.name}"?`}
          description="Subfolders are deleted too. Resources inside stay in the library, outside any folder."
          confirmLabel="Delete folder"
          onConfirm={() => del.run({ id: folder.id })}
          trigger={(open) => (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Options for ${folder.name}`} />}>
                <MoreVertical />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setRename(true)}>Rename</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setMove(true)}>Move</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={open}>
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        />
      )}
      <Dialog open={rename} onOpenChange={setRename}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename folder</DialogTitle>
          </DialogHeader>
          <ActionForm action={renameFolderAction} className="grid gap-4" onSuccess={() => setRename(false)}>
            <input type="hidden" name="id" value={folder.id} />
            <Field label="Folder name" name="name">
              <Input id="name" name="name" defaultValue={folder.name} required autoFocus />
            </Field>
            <DialogFooter>
              <SubmitButton>Save</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
      <Dialog open={move} onOpenChange={setMove}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move folder</DialogTitle>
          </DialogHeader>
          <ActionForm action={moveFolderAction} className="grid gap-4" onSuccess={() => setMove(false)} successMessage="Folder moved.">
            <input type="hidden" name="id" value={folder.id} />
            <Field label="Move into" name="parentId">
              <NativeSelect id="parentId" name="parentId" defaultValue="">
                <option value="">Library root</option>
                {allFolders
                  .filter((f) => !descendants.has(f.id))
                  .map((f) => (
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
    </li>
  );
}
