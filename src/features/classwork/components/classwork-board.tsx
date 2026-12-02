"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, GripVertical, MoreVertical } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ActionForm, Field, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { StatusBadge, Pill } from "@/components/app/status-badge";
import { useServerAction } from "@/components/app/use-action";
import { dueLabel, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteTopicAction, renameTopicAction, reorderTopicsAction } from "@/features/classrooms/actions";
import { deleteClassworkAction, duplicateClassworkAction, moveClassworkAction, reorderClassworkAction } from "../actions";
import type { ClassworkListItem } from "../queries";
import { TypeIcon } from "./type-icon";

type Topic = { id: string; name: string };
const NONE = "__none";

export function ClassworkBoard({
  classroomId,
  topics: initialTopics,
  items: initialItems,
  canEdit,
  staff,
}: {
  classroomId: string;
  topics: Topic[];
  items: ClassworkListItem[];
  canEdit: boolean;
  staff: boolean;
}) {
  const router = useRouter();
  const [topics, setTopics] = useState(initialTopics);
  const [items, setItems] = useState(initialItems);
  const [filter, setFilter] = useState<string>("all");
  const [dragItem, setDragItem] = useState<string | null>(null);
  const [dragTopic, setDragTopic] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  useEffect(() => setTopics(initialTopics), [initialTopics]);
  useEffect(() => setItems(initialItems), [initialItems]);

  const sections = useMemo(() => {
    const list = [...topics.map((t) => ({ id: t.id, name: t.name })), { id: NONE, name: "No topic" }];
    return list
      .map((s) => ({ ...s, items: items.filter((i) => (i.topicId ?? NONE) === s.id) }))
      .filter((s) => (s.id === NONE ? s.items.length > 0 : true))
      .filter((s) => filter === "all" || s.id === filter);
  }, [topics, items, filter]);

  async function saveOrder(topicId: string, ids: string[]) {
    const res = await reorderClassworkAction({ classroomId, topicId: topicId === NONE ? null : topicId, classworkIds: ids });
    if (!res.ok) toast.error(res.error);
    router.refresh();
  }

  function moveItem(itemId: string, targetTopic: string, beforeId: string | null) {
    const moving = items.find((i) => i.id === itemId);
    if (!moving) return;
    const rest = items.filter((i) => i.id !== itemId);
    const updated = { ...moving, topicId: targetTopic === NONE ? null : targetTopic };
    const targetList = rest.filter((i) => (i.topicId ?? NONE) === targetTopic);
    const idx = beforeId ? targetList.findIndex((i) => i.id === beforeId) : targetList.length;
    targetList.splice(idx < 0 ? targetList.length : idx, 0, updated);
    setItems([...rest.filter((i) => (i.topicId ?? NONE) !== targetTopic), ...targetList]);
    void saveOrder(targetTopic, targetList.map((i) => i.id));
  }

  function nudgeItem(itemId: string, dir: -1 | 1) {
    const item = items.find((i) => i.id === itemId)!;
    const key = item.topicId ?? NONE;
    const list = items.filter((i) => (i.topicId ?? NONE) === key);
    const idx = list.findIndex((i) => i.id === itemId);
    const swap = idx + dir;
    if (swap < 0 || swap >= list.length) return;
    [list[idx], list[swap]] = [list[swap]!, list[idx]!];
    setItems([...items.filter((i) => (i.topicId ?? NONE) !== key), ...list]);
    void saveOrder(key, list.map((i) => i.id));
  }

  async function reorderTopics(next: Topic[]) {
    setTopics(next);
    const res = await reorderTopicsAction({ classroomId, topicIds: next.map((t) => t.id) });
    if (!res.ok) toast.error(res.error);
    router.refresh();
  }

  function nudgeTopic(topicId: string, dir: -1 | 1) {
    const idx = topics.findIndex((t) => t.id === topicId);
    const swap = idx + dir;
    if (swap < 0 || swap >= topics.length) return;
    const next = [...topics];
    [next[idx], next[swap]] = [next[swap]!, next[idx]!];
    void reorderTopics(next);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
      <nav aria-label="Filter by topic" className="flex gap-1 overflow-x-auto lg:flex-col">
        {[{ id: "all", name: "All topics" }, ...topics, ...(items.some((i) => !i.topicId) ? [{ id: NONE, name: "No topic" }] : [])].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            aria-pressed={filter === t.id}
            className={cn("shrink-0 truncate rounded-full px-4 py-2 text-left text-sm transition-colors", filter === t.id ? "bg-primary-soft font-medium text-primary" : "text-muted-foreground hover:bg-accent")}
          >
            {t.name}
          </button>
        ))}
      </nav>

      <div className="grid min-w-0 content-start gap-8">
        {sections.map((section) => {
          const topicIndex = topics.findIndex((t) => t.id === section.id);
          const isTopic = section.id !== NONE;
          return (
            <section
              key={section.id}
              aria-label={section.name}
              onDragOver={(e) => {
                if (!canEdit) return;
                if (dragItem || (dragTopic && isTopic)) {
                  e.preventDefault();
                  setOverKey(`section:${section.id}`);
                }
              }}
              onDragLeave={() => setOverKey(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOverKey(null);
                if (dragItem) moveItem(dragItem, section.id, null);
                if (dragTopic && isTopic && dragTopic !== section.id) {
                  const next = topics.filter((t) => t.id !== dragTopic);
                  const at = next.findIndex((t) => t.id === section.id);
                  next.splice(at, 0, topics.find((t) => t.id === dragTopic)!);
                  void reorderTopics(next);
                }
                setDragItem(null);
                setDragTopic(null);
              }}
              className={cn("rounded-xl transition-colors", overKey === `section:${section.id}` && "bg-primary-soft/40 outline-2 outline-dashed outline-primary/40")}
            >
              <header
                className="mb-1 flex items-center gap-2 border-b border-primary pb-3"
                draggable={canEdit && isTopic}
                onDragStart={(e) => {
                  if (!isTopic) return;
                  e.dataTransfer.effectAllowed = "move";
                  setDragTopic(section.id);
                }}
                onDragEnd={() => setDragTopic(null)}
              >
                {canEdit && isTopic && <GripVertical className="size-4 cursor-grab text-muted-foreground" aria-hidden />}
                <h2 className="min-w-0 flex-1 truncate text-[1.75rem] leading-tight font-normal text-primary">{section.name}</h2>
                {canEdit && isTopic && (
                  <TopicMenu
                    topic={{ id: section.id, name: section.name }}
                    canUp={topicIndex > 0}
                    canDown={topicIndex < topics.length - 1}
                    onUp={() => nudgeTopic(section.id, -1)}
                    onDown={() => nudgeTopic(section.id, 1)}
                  />
                )}
              </header>
              {section.items.length === 0 ? (
                <p className="rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">{canEdit ? "Drag classwork here or use the item menu to move it." : "Nothing here yet."}</p>
              ) : (
                <ul className="grid divide-y">
                  {section.items.map((item, idx) => (
                    <li
                      key={item.id}
                      draggable={canEdit}
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = "move";
                        setDragItem(item.id);
                      }}
                      onDragEnd={() => setDragItem(null)}
                      onDragOver={(e) => {
                        if (!dragItem || dragItem === item.id) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setOverKey(`item:${item.id}`);
                      }}
                      onDrop={(e) => {
                        if (!dragItem) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setOverKey(null);
                        if (dragItem !== item.id) moveItem(dragItem, section.id, item.id);
                        setDragItem(null);
                      }}
                      className={cn("group flex items-center gap-2 pr-1 transition-colors hover:bg-accent/70", overKey === `item:${item.id}` && "border-t-2 border-primary", dragItem === item.id && "opacity-50")}
                    >
                      {canEdit && <GripVertical className="ml-1 size-4 shrink-0 cursor-grab text-muted-foreground opacity-0 group-hover:opacity-100" aria-hidden />}
                      <Link href={`/classes/${classroomId}/classwork/${item.id}`} className="flex min-w-0 flex-1 items-center gap-4 py-3.5 pl-2">
                        <TypeIcon type={item.type} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{item.title}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {item.status === "DRAFT" && "Draft"}
                            {item.status === "SCHEDULED" && `Scheduled for ${formatDateTime(item.publishAt)}`}
                            {item.status === "PUBLISHED" && (item.dueAt ? dueLabel(item.dueAt) : item.type === "MATERIAL" ? "Material" : "No due date")}
                            {staff && !item.assignToAll && ` · ${item.assigneeCount} students`}
                          </span>
                        </span>
                        {item.myStatus && <StatusBadge status={item.myStatus} />}
                        {staff && item.toReview > 0 && <Pill tone="info">{item.toReview} to review</Pill>}
                        {staff && item.status !== "PUBLISHED" && <Pill>{item.status === "DRAFT" ? "Draft" : "Scheduled"}</Pill>}
                      </Link>
                      {canEdit && (
                        <ItemMenu
                          item={item}
                          classroomId={classroomId}
                          topics={topics}
                          canUp={idx > 0}
                          canDown={idx < section.items.length - 1}
                          onUp={() => nudgeItem(item.id, -1)}
                          onDown={() => nudgeItem(item.id, 1)}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function TopicMenu({ topic, canUp, canDown, onUp, onDown }: { topic: Topic; canUp: boolean; canDown: boolean; onUp: () => void; onDown: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const del = useServerAction(deleteTopicAction);
  return (
    <>
      <Button variant="ghost" size="icon-sm" onClick={onUp} disabled={!canUp} aria-label={`Move topic ${topic.name} up`}>
        <ArrowUp />
      </Button>
      <Button variant="ghost" size="icon-sm" onClick={onDown} disabled={!canDown} aria-label={`Move topic ${topic.name} down`}>
        <ArrowDown />
      </Button>
      <Confirm
        title={`Delete topic "${topic.name}"?`}
        description="Classwork in this topic is kept and moves to “No topic”."
        confirmLabel="Delete topic"
        onConfirm={() => del.run({ id: topic.id })}
        trigger={(open) => (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Options for topic ${topic.name}`} />}>
              <MoreVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setRenaming(true)}>Rename</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={open}>
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      />
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename topic</DialogTitle>
          </DialogHeader>
          <ActionForm action={renameTopicAction} className="grid gap-4" onSuccess={() => setRenaming(false)} successMessage="Topic renamed.">
            <input type="hidden" name="topicId" value={topic.id} />
            <Field label="Topic name" name="name">
              <Input id="name" name="name" defaultValue={topic.name} required autoFocus maxLength={80} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
              <SubmitButton>Save</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ItemMenu({
  item,
  classroomId,
  topics,
  canUp,
  canDown,
  onUp,
  onDown,
}: {
  item: ClassworkListItem;
  classroomId: string;
  topics: Topic[];
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
}) {
  const router = useRouter();
  const del = useServerAction(deleteClassworkAction);
  const dup = useServerAction(duplicateClassworkAction);
  const move = useServerAction(moveClassworkAction);
  return (
    <Confirm
      title={`Delete "${item.title}"?`}
      description="Student work and grades for this item will no longer be shown. This can't be undone from the class."
      confirmLabel="Delete"
      onConfirm={() => del.run({ classworkId: item.id })}
      trigger={(open) => (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Options for ${item.title}`} />}>
            <MoreVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => router.push(`/classes/${classroomId}/classwork/${item.id}/edit`)}>Edit</DropdownMenuItem>
            <DropdownMenuItem onClick={() => dup.run({ classworkId: item.id })}>Duplicate</DropdownMenuItem>
            <DropdownMenuItem disabled={!canUp} onClick={onUp}>
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canDown} onClick={onDown}>
              Move down
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Move to topic</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem disabled={!item.topicId} onClick={() => move.run({ classworkId: item.id, topicId: null })}>
                  No topic
                </DropdownMenuItem>
                {topics.map((t) => (
                  <DropdownMenuItem key={t.id} disabled={item.topicId === t.id} onClick={() => move.run({ classworkId: item.id, topicId: t.id })}>
                    {t.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={open}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    />
  );
}
