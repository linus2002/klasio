import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { calendarScope, eventVisibilityWhere } from "@/features/calendar/server";
import { searchMessages } from "@/features/messaging/queries";

/**
 * Universal, permission-aware search.
 *
 * Matching uses case-insensitive substring search (Postgres ILIKE via
 * Prisma `contains` + `mode: "insensitive"`), which is fine for institution-
 * sized data. Upgrade path for large deployments: add generated `tsvector`
 * columns with GIN indexes (or pg_trgm indexes for fuzzy matching) on the
 * searched text columns and switch these queries to `$queryRaw` full-text
 * search with ts_rank ordering — the result shape below stays the same.
 *
 * Every result type is filtered with the same visibility rules the rest of
 * the app uses; nothing here relies on client-side filtering.
 */
export const SEARCH_TYPES = ["classes", "people", "classwork", "posts", "resources", "messages", "events", "banks"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const TYPE_LABELS: Record<SearchType, string> = {
  classes: "Classes",
  people: "People",
  classwork: "Classwork",
  posts: "Announcements",
  resources: "Library",
  messages: "Messages",
  events: "Calendar",
  banks: "Question banks",
};

export type SearchResult = { type: SearchType; id: string; title: string; snippet?: string; meta?: string; href: string };

const ci = (q: string) => ({ contains: q, mode: "insensitive" as const });

export async function runSearch(viewer: Viewer, q: string, types: SearchType[], perType = 8): Promise<Record<SearchType, SearchResult[]>> {
  const out = Object.fromEntries(SEARCH_TYPES.map((t) => [t, [] as SearchResult[]])) as Record<SearchType, SearchResult[]>;
  if (!viewer.institution || q.length < 2) return out;
  const institutionId = viewer.institution.id;
  const oversee = viewer.can("classrooms.oversee") || viewer.isSystemAdmin;
  const scope = await calendarScope({ userId: viewer.user.id, institutionIds: [institutionId], canInstitutionEvents: false });
  const memberClassIds = [...scope.staffClassIds, ...scope.studentClassIds];
  const want = (t: SearchType) => types.includes(t);
  const tasks: Promise<void>[] = [];

  if (want("classes")) {
    tasks.push(
      (async () => {
        const rows = await db.classroom.findMany({
          where: {
            institutionId,
            deletedAt: null,
            ...(oversee ? {} : { id: { in: scope.allClassIds } }),
            OR: [{ name: ci(q) }, { section: ci(q) }, { description: ci(q) }, { subject: { name: ci(q) } }],
          },
          select: { id: true, name: true, section: true, archivedAt: true, owner: { select: { name: true } } },
          take: perType,
        });
        out.classes = rows.map((c) => ({ type: "classes", id: c.id, title: c.name, meta: [c.section, c.owner.name, c.archivedAt ? "Archived" : null].filter(Boolean).join(" · "), href: `/classes/${c.id}` }));
      })(),
    );
  }

  if (want("people")) {
    tasks.push(
      (async () => {
        let userFilter: Prisma.UserWhereInput;
        if (viewer.can("users.manage") || viewer.can("records.view") || oversee) {
          userFilter = { memberships: { some: { institutionId, status: "ACTIVE" } } };
        } else {
          // Classmates and teachers from the viewer's own classes; guardians see their children and their children's teachers.
          const ids = new Set<string>();
          if (memberClassIds.length) {
            const m = await db.classroomMember.findMany({ where: { classroomId: { in: memberClassIds }, status: "ACTIVE" }, select: { userId: true } });
            m.forEach((x) => ids.add(x.userId));
          }
          if (scope.guardianClassIds.length) {
            const staff = await db.classroomMember.findMany({ where: { classroomId: { in: scope.guardianClassIds }, status: "ACTIVE", role: { not: "STUDENT" } }, select: { userId: true } });
            staff.forEach((x) => ids.add(x.userId));
            scope.childIds.forEach((id) => ids.add(id));
          }
          ids.delete(viewer.user.id);
          userFilter = { id: { in: Array.from(ids) } };
        }
        const rows = await db.user.findMany({
          where: { deletedAt: null, ...userFilter, OR: [{ name: ci(q) }, { email: ci(q) }] },
          select: { id: true, name: true, email: true, memberships: { where: { institutionId }, select: { role: true } } },
          take: perType,
          orderBy: { name: "asc" },
        });
        const staffView = viewer.hasRole("INSTITUTION_ADMIN", "REGISTRAR", "TEACHER", "TEACHING_ASSISTANT");
        out.people = rows.map((u) => ({
          type: "people",
          id: u.id,
          title: u.name,
          meta: [staffView ? u.email : null, u.memberships.map((m) => m.role.toLowerCase().replace(/_/g, " ")).join(", ")].filter(Boolean).join(" · "),
          href: viewer.can("users.manage") ? `/admin/people?q=${encodeURIComponent(u.email)}` : `/messages?to=${u.id}`,
        }));
      })(),
    );
  }

  if (want("classwork")) {
    tasks.push(
      (async () => {
        const visible: Prisma.ClassworkWhereInput[] = [
          { classroomId: { in: scope.staffClassIds } },
          { classroomId: { in: scope.studentClassIds }, status: "PUBLISHED", OR: [{ assignToAll: true }, { assignees: { some: { userId: viewer.user.id } } }] },
          { classroomId: { in: scope.guardianClassIds }, status: "PUBLISHED", OR: [{ assignToAll: true }, { assignees: { some: { userId: { in: scope.childIds } } } }] },
        ];
        if (oversee) visible.push({ classroom: { institutionId } });
        const rows = await db.classwork.findMany({
          where: { deletedAt: null, AND: [{ OR: visible }, { OR: [{ title: ci(q) }, { instructions: ci(q) }] }] },
          select: { id: true, title: true, instructions: true, type: true, status: true, classroomId: true, classroom: { select: { name: true } } },
          take: perType,
          orderBy: { createdAt: "desc" },
        });
        out.classwork = rows.map((w) => ({
          type: "classwork",
          id: w.id,
          title: w.title,
          snippet: w.instructions || undefined,
          meta: [w.classroom.name, w.type.charAt(0) + w.type.slice(1).toLowerCase(), w.status !== "PUBLISHED" ? w.status.toLowerCase() : null].filter(Boolean).join(" · "),
          href: `/classes/${w.classroomId}/classwork/${w.id}`,
        }));
      })(),
    );
  }

  if (want("posts")) {
    tasks.push(
      (async () => {
        const visible: Prisma.PostWhereInput[] = [
          { classroomId: { in: scope.staffClassIds } },
          { classroomId: { in: scope.studentClassIds }, status: "PUBLISHED", OR: [{ audienceIds: { isEmpty: true } }, { audienceIds: { has: viewer.user.id } }] },
          { classroomId: { in: scope.guardianClassIds }, status: "PUBLISHED", type: "ANNOUNCEMENT", OR: [{ audienceIds: { isEmpty: true } }, { audienceIds: { hasSome: scope.childIds } }] },
        ];
        const rows = await db.post.findMany({
          where: { deletedAt: null, type: { not: "SYSTEM" }, body: ci(q), OR: visible },
          select: { id: true, body: true, classroomId: true, isAnonymous: true, authorId: true, author: { select: { name: true } }, classroom: { select: { name: true } } },
          take: perType,
          orderBy: { createdAt: "desc" },
        });
        out.posts = rows.map((p) => ({
          type: "posts",
          id: p.id,
          title: p.classroom.name,
          snippet: p.body,
          meta: p.isAnonymous && !scope.staffClassIds.includes(p.classroomId) && p.authorId !== viewer.user.id ? "Anonymous" : p.author.name,
          href: `/classes/${p.classroomId}#post-${p.id}`,
        }));
      })(),
    );
  }

  if (want("resources")) {
    tasks.push(
      (async () => {
        const isStaff = viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN", "REGISTRAR");
        const visible: Prisma.ResourceWhereInput[] = [
          { ownerId: viewer.user.id },
          { approvalStatus: "APPROVED", scope: "INSTITUTION" },
          { approvalStatus: "APPROVED", scope: "CLASSROOM", classroomId: { in: scope.allClassIds } },
        ];
        if (isStaff) visible.push({ approvalStatus: "APPROVED", scope: "DEPARTMENT" });
        const rows = await db.resource.findMany({
          where: { institutionId, deletedAt: null, OR: visible, AND: [{ OR: [{ title: ci(q) }, { description: ci(q) }, { category: ci(q) }, { tags: { has: q.toLowerCase() } }, { searchText: ci(q) }] }] },
          select: { id: true, title: true, description: true, type: true, category: true },
          take: perType,
        });
        out.resources = rows.map((r) => ({ type: "resources", id: r.id, title: r.title, snippet: r.description ?? undefined, meta: [r.category, r.type.toLowerCase().replace(/_/g, " ")].filter(Boolean).join(" · "), href: `/resources/${r.id}` }));
      })(),
    );
  }

  if (want("messages")) {
    tasks.push(
      (async () => {
        const rows = await searchMessages(viewer, q);
        out.messages = rows.slice(0, perType).map((m) => ({ type: "messages", id: m.id, title: m.title, snippet: m.body, meta: m.sender, href: `/messages/${m.conversationId}` }));
      })(),
    );
  }

  if (want("events")) {
    tasks.push(
      (async () => {
        const rows = await db.calendarEvent.findMany({
          where: { ...eventVisibilityWhere({ userId: viewer.user.id, institutionIds: [institutionId], canInstitutionEvents: false }, scope.allClassIds), AND: [{ OR: [{ title: ci(q) }, { description: ci(q) }, { location: ci(q) }] }] },
          select: { id: true, title: true, startsAt: true, location: true },
          orderBy: { startsAt: "desc" },
          take: perType,
        });
        out.events = rows.map((e) => ({
          type: "events",
          id: e.id,
          title: e.title,
          meta: [new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(e.startsAt), e.location].filter(Boolean).join(" · "),
          href: `/calendar?view=day&date=${e.startsAt.toISOString().slice(0, 10)}`,
        }));
      })(),
    );
  }

  if (want("banks") && viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN")) {
    tasks.push(
      (async () => {
        const rows = await db.questionBank.findMany({
          where: { institutionId, name: ci(q), OR: [{ ownerId: viewer.user.id }, { visibility: { in: ["DEPARTMENT", "INSTITUTION"] } }] },
          select: { id: true, name: true, description: true, _count: { select: { questions: true } } },
          take: perType,
        });
        out.banks = rows.map((b) => ({ type: "banks", id: b.id, title: b.name, snippet: b.description ?? undefined, meta: `${b._count.questions} questions`, href: `/question-banks/${b.id}` }));
      })(),
    );
  }

  await Promise.all(tasks);
  return out;
}
