import type { Metadata } from "next";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { getCalendarItems, icsToken } from "@/features/calendar/server";
import { CalendarView, type CalendarViewName } from "@/features/calendar/components/calendar-view";

export const metadata: Metadata = { title: "Calendar" };

const VIEWS: CalendarViewName[] = ["month", "week", "day", "agenda"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string }> }) {
  const sp = await searchParams;
  const viewer = await requireInstitutionViewer();
  const view: CalendarViewName = VIEWS.includes(sp.view as CalendarViewName) ? (sp.view as CalendarViewName) : "month";
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : null;
  const anchor = date ? new Date(`${date}T12:00:00Z`) : new Date();
  // Fetch a generous window around the visible range; the browser lays items
  // out in the user's own time zone.
  const pad = { month: [-45, 45], week: [-9, 9], day: [-2, 2], agenda: [-2, 33] }[view];
  const from = new Date(anchor.getTime() + pad[0]! * 86400_000);
  const to = new Date(anchor.getTime() + pad[1]! * 86400_000);
  const canInstitution = viewer.can("calendar.institution") || viewer.isSystemAdmin;
  const [items, teaching] = await Promise.all([
    getCalendarItems({ userId: viewer.user.id, institutionIds: [viewer.institution.id], canInstitutionEvents: canInstitution }, from, to),
    db.classroom.findMany({
      where: {
        institutionId: viewer.institution.id,
        deletedAt: null,
        archivedAt: null,
        members: { some: { userId: viewer.user.id, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER"] } } },
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const feedUrl = `${env.APP_URL}/api/calendar/ics?u=${viewer.user.id}&token=${icsToken(viewer.user.id)}`;
  return <CalendarView items={items} view={view} date={date} classes={teaching} canInstitution={canInstitution} feedUrl={feedUrl} />;
}
