import Link from "next/link";
import { BookOpen, FileSpreadsheet, FileText, Film, Headphones, Image as ImageIcon, Link2, NotebookPen, Presentation, Library, type LucideIcon } from "lucide-react";
import type { ResourceType } from "@prisma/client";
import { Pill } from "@/components/app/status-badge";
import { relativeTime } from "@/lib/format";
import type { ResourceListItem } from "../queries";
import { APPROVAL_LABELS, RESOURCE_TYPE_LABELS, SCOPE_LABELS } from "./labels";
import { FavoriteButton } from "./resource-dialogs";

export const TYPE_ICONS: Record<ResourceType, LucideIcon> = {
  DOCUMENT: FileText,
  PRESENTATION: Presentation,
  SPREADSHEET: FileSpreadsheet,
  IMAGE: ImageIcon,
  VIDEO: Film,
  AUDIO: Headphones,
  LINK: Link2,
  EBOOK: BookOpen,
  STUDY_GUIDE: NotebookPen,
  WORKSHEET: NotebookPen,
  REFERENCE: Library,
  OTHER: FileText,
};

export function ResourceCard({ r }: { r: ResourceListItem }) {
  const Icon = TYPE_ICONS[r.type];
  const file = r.latest?.file;
  const isImage = file?.mimeType.startsWith("image/");
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border bg-card">
      <Link href={`/resources/${r.id}`} className="group flex flex-1 flex-col">
        {isImage && file ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/files/${file.id}`} alt="" className="h-32 w-full border-b object-cover" loading="lazy" />
        ) : (
          <div className="flex h-20 items-center justify-center border-b bg-surface">
            <Icon className="size-7 text-muted-foreground" aria-hidden />
          </div>
        )}
        <div className="flex flex-1 flex-col gap-1 p-3">
          <h3 className="line-clamp-2 text-sm font-medium group-hover:underline">{r.title}</h3>
          <p className="text-xs text-muted-foreground">
            {RESOURCE_TYPE_LABELS[r.type]} · {r.owner.name}
          </p>
          {r.description && <p className="line-clamp-2 text-xs text-muted-foreground">{r.description}</p>}
          <div className="mt-auto flex flex-wrap gap-1 pt-2">
            {r.scope !== "PERSONAL" && <Pill>{r.scope === "CLASSROOM" ? (r.classroom?.name ?? "Class") : r.scope === "DEPARTMENT" ? (r.department?.name ?? SCOPE_LABELS.DEPARTMENT) : SCOPE_LABELS[r.scope]}</Pill>}
            {r.approvalStatus !== "APPROVED" && <Pill tone={r.approvalStatus === "REJECTED" ? "danger" : "warning"}>{APPROVAL_LABELS[r.approvalStatus]}</Pill>}
            {r.tags.slice(0, 3).map((t) => (
              <Pill key={t} tone="info">
                {t}
              </Pill>
            ))}
          </div>
        </div>
      </Link>
      <footer className="flex items-center justify-between border-t px-3 py-1.5 text-xs text-muted-foreground">
        <span>Updated {relativeTime(r.updatedAt)}</span>
        <FavoriteButton id={r.id} favorite={r.favorite} />
      </footer>
    </li>
  );
}
