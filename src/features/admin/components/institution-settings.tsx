"use client";

import { useState } from "react";
import type { InstitutionRole } from "@prisma/client";
import { Input } from "@/components/ui/input";
import { ActionForm, CheckboxField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { useServerAction } from "@/components/app/use-action";
import type { InstitutionPolicy } from "@/config/policies";
import { PERMISSIONS, ROLE_LABELS, ROLE_PERMISSIONS, type Permission } from "@/server/authz/permissions";
import { cn } from "@/lib/utils";
import { setPermissionOverrideAction, updateInstitutionProfileAction, updatePoliciesAction } from "../settings-actions";

type Profile = { name: string; type: string; country: string | null; timezone: string; address: string | null; email: string | null; phone: string | null };

export function InstitutionProfileForm({ profile, zones }: { profile: Profile; zones: string[] }) {
  const [tz, setTz] = useState(profile.timezone);
  return (
    <ActionForm action={updateInstitutionProfileAction} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" name="name">
          <Input id="i-name" name="name" defaultValue={profile.name} required />
        </Field>
        <Field label="Type" name="type">
          <NativeSelect id="i-type" name="type" defaultValue={profile.type}>
            <option value="K12">School (K–12)</option>
            <option value="HIGHER_ED">College or university</option>
            <option value="TRAINING">Training organisation</option>
          </NativeSelect>
        </Field>
        <Field label="Country" name="country" optional>
          <Input id="i-country" name="country" defaultValue={profile.country ?? ""} />
        </Field>
        <Field label="Time zone" name="timezone">
          <NativeSelect id="i-timezone" name="timezone" value={tz} onChange={(e) => setTz(e.target.value)}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Contact email" name="email" optional>
          <Input id="i-email" name="email" type="email" defaultValue={profile.email ?? ""} />
        </Field>
        <Field label="Phone" name="phone" optional>
          <Input id="i-phone" name="phone" defaultValue={profile.phone ?? ""} />
        </Field>
      </div>
      <Field label="Address" name="address" optional>
        <Input id="i-address" name="address" defaultValue={profile.address ?? ""} />
      </Field>
      <div>
        <SubmitButton>Save profile</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function PoliciesForm({ policy }: { policy: InstitutionPolicy }) {
  return (
    <ActionForm action={updatePoliciesAction} className="grid gap-6">
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Artificial intelligence</legend>
        <CheckboxField name="aiStudentAssistant" label="Learning assistant for students" defaultChecked={policy.aiStudentAssistant} description="Teachers can still turn it off per class." />
        <CheckboxField name="aiTeacherAssistant" label="Teacher assistant" defaultChecked={policy.aiTeacherAssistant} description="Drafts are always reviewed and edited by teachers." />
        <Field label="Student assistant mode" name="aiStudentMode" className="max-w-sm">
          <NativeSelect id="aiStudentMode" name="aiStudentMode" defaultValue={policy.aiStudentMode}>
            <option value="guided">Guided — hints and questions, never answers to graded work</option>
            <option value="open">Open — full explanations of practice material</option>
          </NativeSelect>
        </Field>
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Engagement</legend>
        <CheckboxField name="gamification" label="Badges, streaks and achievements" defaultChecked={policy.gamification} />
        <CheckboxField name="leaderboards" label="Allow class leaderboards" defaultChecked={policy.leaderboards} description="Competitive features stay off unless a teacher also enables them." />
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Attendance</legend>
        <CheckboxField name="attendanceLocation" label="Allow optional location checks for self check-in" defaultChecked={policy.attendanceLocation} description="Location is only requested when a teacher turns it on for a session; it is not proof of attendance on its own." />
        <CheckboxField name="attendanceAffectsGrades" label="Attendance may count toward grades" defaultChecked={policy.attendanceAffectsGrades} />
        <CheckboxField name="parentAttendanceAlerts" label="Notify guardians about absences" defaultChecked={policy.parentAttendanceAlerts} />
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Communication and content</legend>
        <CheckboxField name="studentToStudentMessaging" label="Students can message each other" defaultChecked={policy.studentToStudentMessaging} />
        <CheckboxField name="parentTeacherMessaging" label="Guardians can message their children's teachers" defaultChecked={policy.parentTeacherMessaging} />
        <CheckboxField name="resourceApprovalRequired" label="Library resources need approval before sharing institution-wide" defaultChecked={policy.resourceApprovalRequired} />
        <CheckboxField name="minorProtections" label="Safeguarding for student conversations" defaultChecked={policy.minorProtections} description="Every conversation that includes a student must also include a teacher or staff member." />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-semibold">Early intervention thresholds</legend>
        <Field label="Absences in 30 days before a signal" name="absenceAlertThreshold">
          <Input id="absenceAlertThreshold" name="absenceAlertThreshold" type="number" min={1} max={50} defaultValue={policy.absenceAlertThreshold} />
        </Field>
        <Field label="Missing assignments before a signal" name="missingWorkAlertThreshold">
          <Input id="missingWorkAlertThreshold" name="missingWorkAlertThreshold" type="number" min={1} max={50} defaultValue={policy.missingWorkAlertThreshold} />
        </Field>
      </fieldset>
      <div>
        <SubmitButton>Save policies</SubmitButton>
      </div>
    </ActionForm>
  );
}

const ROLES = Object.keys(ROLE_LABELS) as InstitutionRole[];

export function PermissionMatrix({ overrides }: { overrides: { role: InstitutionRole; permission: string; allowed: boolean }[] }) {
  const { run, pending } = useServerAction(setPermissionOverrideAction);
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-left">
          <tr>
            <th className="sticky left-0 bg-muted/40 px-3 py-2 font-medium">Permission</th>
            {ROLES.map((r) => (
              <th key={r} className="px-2 py-2 text-center text-xs font-medium whitespace-nowrap">
                {ROLE_LABELS[r]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {(Object.keys(PERMISSIONS) as Permission[]).map((p) => (
            <tr key={p}>
              <td className="sticky left-0 bg-card px-3 py-2">
                <p className="text-sm">{PERMISSIONS[p]}</p>
                <code className="text-[11px] text-muted-foreground">{p}</code>
              </td>
              {ROLES.map((r) => {
                const o = overrides.find((x) => x.role === r && x.permission === p);
                const def = ROLE_PERMISSIONS[r].includes(p);
                const value = o ? (o.allowed ? "allow" : "deny") : "default";
                const effective = o ? o.allowed : def;
                return (
                  <td key={r} className="px-2 py-2 text-center">
                    <select
                      aria-label={`${PERMISSIONS[p]} for ${ROLE_LABELS[r]}`}
                      value={value}
                      disabled={pending}
                      onChange={(e) => run({ role: r, permission: p, state: e.target.value as "default" | "allow" | "deny" })}
                      className={cn("rounded-md border bg-transparent px-1 py-0.5 text-xs", effective ? "text-success" : "text-muted-foreground", o && "border-primary")}
                    >
                      <option value="default">{def ? "Default: yes" : "Default: no"}</option>
                      <option value="allow">Allow</option>
                      <option value="deny">Deny</option>
                    </select>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
