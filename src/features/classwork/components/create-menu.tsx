"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { ClassworkType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ActionForm, Field, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { formatDate } from "@/lib/format";
import { createTopicAction } from "@/features/classrooms/actions";
import { createFromTemplateAction, deleteTemplateAction } from "../actions";
import { TYPE_LABELS, TypeIcon } from "./type-icon";

type Template = { id: string; title: string; type: ClassworkType; shared: boolean; ownerId: string; createdAt: Date };

export function CreateMenu({ classroomId, templates, viewerId }: { classroomId: string; templates: Template[]; viewerId: string }) {
  const router = useRouter();
  const [topicOpen, setTopicOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const fromTpl = useServerAction(createFromTemplateAction);
  const delTpl = useServerAction(deleteTemplateAction, { success: "Template deleted." });
  const go = (type: ClassworkType) => router.push(`/classes/${classroomId}/classwork/new?type=${type}`);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>
          <Plus /> Create
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          {(["ASSIGNMENT", "QUIZ", "QUESTION", "MATERIAL", "OFFLINE"] as const).map((t) => (
            <DropdownMenuItem key={t} onClick={() => go(t)}>
              {TYPE_LABELS[t]}
              {t === "OFFLINE" && <span className="ml-auto text-xs text-muted-foreground">no submission</span>}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setTplOpen(true)}>Reuse from template</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setTopicOpen(true)}>Topic</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={topicOpen} onOpenChange={setTopicOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add topic</DialogTitle>
            <DialogDescription>Topics group classwork into units or weeks.</DialogDescription>
          </DialogHeader>
          <ActionForm action={createTopicAction} className="grid gap-4" onSuccess={() => setTopicOpen(false)}>
            <input type="hidden" name="classroomId" value={classroomId} />
            <Field label="Topic name" name="name">
              <Input id="name" name="name" required autoFocus maxLength={80} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTopicOpen(false)}>
                Cancel
              </Button>
              <SubmitButton>Add topic</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog open={tplOpen} onOpenChange={setTplOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Reuse from template</DialogTitle>
            <DialogDescription>Creates a draft copy in this class that you can edit before publishing.</DialogDescription>
          </DialogHeader>
          {templates.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No templates yet. Open any classwork and choose “Save as template”.</p>
          ) : (
            <ul className="grid max-h-96 gap-1 overflow-y-auto">
              {templates.map((t) => (
                <li key={t.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                  <TypeIcon type={t.type} className="size-8" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {TYPE_LABELS[t.type]} · {formatDate(t.createdAt)}
                      {t.shared ? " · shared" : ""}
                    </p>
                  </div>
                  <Button size="sm" disabled={fromTpl.pending} onClick={() => fromTpl.run({ classroomId, templateId: t.id })}>
                    Use
                  </Button>
                  {t.ownerId === viewerId && (
                    <Confirm
                      title="Delete template?"
                      description="Classwork already created from it is not affected."
                      confirmLabel="Delete"
                      onConfirm={() => delTpl.run({ templateId: t.id })}
                      trigger={(open) => (
                        <Button size="sm" variant="ghost" onClick={open}>
                          Delete
                        </Button>
                      )}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
