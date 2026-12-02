import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { coverClass } from "@/config/cover";
import { ClassTabs } from "@/features/classrooms/components/class-tabs";

/**
 * Class shell in the classroom-app layout: section tabs centred in a bar
 * directly under the top app bar, and a centred content column.
 * The large banner is rendered by the Stream page only.
 */
export default async function ClassroomLayout({ children, params }: { children: React.ReactNode; params: Promise<{ classroomId: string }> }) {
  const { classroomId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const c = access.classroom;
  const base = `/classes/${c.id}`;
  const tabs = [
    { href: base, label: "Stream", exact: true },
    { href: `${base}/classwork`, label: "Classwork" },
    ...(access.can.seeRoster ? [{ href: `${base}/people`, label: "People" }] : []),
    { href: `${base}/grades`, label: "Grades" },
    { href: `${base}/attendance`, label: "Attendance" },
    ...(access.can.staff ? [{ href: `${base}/insights`, label: "Insights" }] : []),
    ...(access.can.manage ? [{ href: `${base}/settings`, label: "Settings" }] : []),
  ];
  return (
    <div className="-mt-6">
      <div className="sticky top-16 z-10 -mx-4 border-b bg-background sm:-mx-6 lg:-mx-8">
        <ClassTabs tabs={tabs} accent={coverClass(c.coverColor)} />
      </div>
      {(access.archived || access.isGuardian) && (
        <p className="mx-auto mt-4 max-w-5xl rounded-lg border bg-muted/50 px-4 py-2 text-sm text-muted-foreground">
          {access.archived ? "This class is archived. You can view it, but it's read only." : "You're viewing this class as a guardian."}
        </p>
      )}
      <div className="mx-auto max-w-5xl pt-6">{children}</div>
    </div>
  );
}
