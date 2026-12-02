import type { InstitutionRole } from "@prisma/client";
import type { Permission } from "@/server/authz/permissions";

/** Icon keys resolved to lucide icons in the client sidebar. */
export type NavIcon =
  | "home"
  | "classes"
  | "todo"
  | "review"
  | "calendar"
  | "messages"
  | "resources"
  | "grades"
  | "assistant"
  | "analytics"
  | "paths"
  | "portfolio"
  | "banks"
  | "children"
  | "admin"
  | "people"
  | "academics"
  | "enrollment"
  | "reports"
  | "automation"
  | "audit"
  | "settings"
  | "system"
  | "alerts";

export type NavItem = { href: string; label: string; icon: NavIcon };
export type NavGroup = { label?: string; items: NavItem[] };

type NavViewer = {
  roles: InstitutionRole[];
  can: (p: Permission) => boolean;
  isSystemAdmin: boolean;
  hasInstitution: boolean;
  aiStudent: boolean;
  aiTeacher: boolean;
};

export function buildNavigation(v: NavViewer): NavGroup[] {
  const has = (...r: InstitutionRole[]) => r.some((x) => v.roles.includes(x));
  const teaches = has("TEACHER", "TEACHING_ASSISTANT");
  const learns = has("STUDENT");
  const parent = has("PARENT");
  const groups: NavGroup[] = [];

  if (v.hasInstitution) {
    const main: NavItem[] = [{ href: "/dashboard", label: "Dashboard", icon: "home" }];
    if (teaches || learns || v.can("classrooms.oversee")) main.push({ href: "/classes", label: "Classes", icon: "classes" });
    if (learns) main.push({ href: "/todo", label: "To-do", icon: "todo" });
    if (teaches) main.push({ href: "/review", label: "To review", icon: "review" });
    if (parent) main.push({ href: "/children", label: "My children", icon: "children" });
    main.push({ href: "/calendar", label: "Calendar", icon: "calendar" });
    main.push({ href: "/messages", label: "Messages", icon: "messages" });
    groups.push({ items: main });

    const learning: NavItem[] = [];
    if (learns) learning.push({ href: "/grades", label: "Grades", icon: "grades" });
    if (teaches || learns) learning.push({ href: "/resources", label: "Library", icon: "resources" });
    if (learns || teaches) learning.push({ href: "/paths", label: "Learning paths", icon: "paths" });
    if (learns) learning.push({ href: "/portfolio", label: "Portfolio", icon: "portfolio" });
    if (has("TEACHER")) learning.push({ href: "/question-banks", label: "Question banks", icon: "banks" });
    if ((learns && v.aiStudent) || (teaches && v.aiTeacher)) learning.push({ href: "/assistant", label: "Assistant", icon: "assistant" });
    if (teaches || learns) learning.push({ href: "/insights", label: teaches ? "Insights" : "My progress", icon: "analytics" });
    if (learning.length) groups.push({ label: "Learning", items: learning });

    const admin: NavItem[] = [];
    if (v.can("analytics.view") || v.can("users.manage")) admin.push({ href: "/admin", label: "Overview", icon: "admin" });
    if (v.can("users.manage")) admin.push({ href: "/admin/people", label: "People", icon: "people" });
    if (v.can("academics.manage")) admin.push({ href: "/admin/academics", label: "Academics", icon: "academics" });
    if (v.can("enrollment.manage")) admin.push({ href: "/admin/enrollment", label: "Enrollment", icon: "enrollment" });
    if (v.can("interventions.view")) admin.push({ href: "/admin/interventions", label: "Interventions", icon: "alerts" });
    if (v.can("reports.view")) admin.push({ href: "/admin/reports", label: "Reports", icon: "reports" });
    if (v.can("automations.manage")) admin.push({ href: "/admin/automations", label: "Automations", icon: "automation" });
    if (v.can("audit.view")) admin.push({ href: "/admin/audit", label: "Audit log", icon: "audit" });
    if (v.can("institution.settings")) admin.push({ href: "/admin/settings", label: "Institution settings", icon: "settings" });
    if (admin.length) groups.push({ label: "Administration", items: admin });
  }

  if (v.isSystemAdmin) groups.push({ label: "Platform", items: [{ href: "/system", label: "System console", icon: "system" }] });
  return groups;
}
