import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireViewer } from "@/server/authz/viewer";
import { StudentDashboard } from "@/features/dashboard/student-dashboard";
import { TeacherDashboard } from "@/features/dashboard/teacher-dashboard";
import { ParentDashboard } from "@/features/dashboard/parent-dashboard";
import { AdminDashboard } from "@/features/dashboard/admin-dashboard";

export const metadata: Metadata = { title: "Dashboard" };

/** Each role gets its own dashboard; users with several roles see the highest-priority one. */
export default async function DashboardPage() {
  const viewer = await requireViewer();
  if (!viewer.institution) redirect(viewer.isSystemAdmin ? "/system" : "/onboarding");
  const v = viewer as typeof viewer & { institution: NonNullable<typeof viewer.institution> };
  switch (viewer.primaryRole) {
    case "INSTITUTION_ADMIN":
    case "REGISTRAR":
      return <AdminDashboard viewer={v} />;
    case "TEACHER":
    case "TEACHING_ASSISTANT":
      return <TeacherDashboard viewer={v} />;
    case "PARENT":
      return <ParentDashboard viewer={v} />;
    default:
      return <StudentDashboard viewer={v} />;
  }
}
