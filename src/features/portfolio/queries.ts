import "server-only";
import type { PortfolioVisibility } from "@prisma/client";
import { db } from "@/server/db";
import type { PortfolioItemView } from "./components/portfolio-items";

export async function portfolioItems(studentId: string, visibilities: PortfolioVisibility[] | "all"): Promise<PortfolioItemView[]> {
  const items = await db.portfolioItem.findMany({
    where: { studentId, ...(visibilities === "all" ? {} : { visibility: { in: visibilities } }) },
    orderBy: { occurredAt: "desc" },
    include: {
      file: { select: { id: true, originalName: true, mimeType: true, size: true } },
      submission: { select: { classwork: { select: { id: true, title: true, classroom: { select: { id: true, name: true } } } } } },
    },
  });
  return items.map((i) => ({
    id: i.id,
    kind: i.kind,
    title: i.title,
    description: i.description,
    reflection: i.reflection,
    skills: i.skills,
    url: i.url,
    visibility: i.visibility,
    shareToken: visibilities === "all" ? i.shareToken : null,
    occurredAt: i.occurredAt,
    submissionId: i.submissionId,
    submission: i.submission
      ? {
          classworkTitle: i.submission.classwork.title,
          classroomName: i.submission.classwork.classroom.name,
          href: `/classes/${i.submission.classwork.classroom.id}/classwork/${i.submission.classwork.id}`,
        }
      : null,
    file: i.file,
  }));
}

/** The student's returned work, for adding to the portfolio. */
export async function returnedSubmissions(studentId: string) {
  const subs = await db.submission.findMany({
    where: { studentId, returnedAt: { not: null }, classwork: { deletedAt: null } },
    select: { id: true, classwork: { select: { title: true, classroom: { select: { name: true } } } } },
    orderBy: { returnedAt: "desc" },
    take: 100,
  });
  return subs.map((s) => ({ id: s.id, label: `${s.classwork.title} — ${s.classwork.classroom.name}` }));
}
