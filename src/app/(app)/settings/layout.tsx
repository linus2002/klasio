import { requireViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { ClassTabs } from "@/features/classrooms/components/class-tabs";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requireViewer();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Settings" description="Manage your profile, appearance, security and privacy." className="mb-2" />
      <ClassTabs
        tabs={[
          { href: "/settings", label: "Profile", exact: true },
          { href: "/settings/appearance", label: "Appearance" },
          { href: "/settings/security", label: "Security" },
          { href: "/settings/notifications", label: "Notifications" },
          { href: "/settings/privacy", label: "Privacy" },
        ]}
      />
      <div className="pt-6">{children}</div>
    </div>
  );
}
