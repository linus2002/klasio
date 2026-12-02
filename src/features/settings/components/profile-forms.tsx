"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { UserAvatar } from "@/components/app/user-avatar";
import { uploadFile } from "@/components/app/attachments";
import { useServerAction } from "@/components/app/use-action";
import { updateAvatarAction, updateLocaleAction, updateProfileAction } from "../actions";

export function ProfileForm({ user }: { user: { name: string; bio: string; phone: string; pronouns: string } }) {
  return (
    <ActionForm action={updateProfileAction} className="grid gap-4" successMessage="Profile saved.">
      <Field label="Full name" name="name">
        <Input id="name" name="name" defaultValue={user.name} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Pronouns" name="pronouns" optional>
          <Input id="pronouns" name="pronouns" defaultValue={user.pronouns} />
        </Field>
        <Field label="Phone" name="phone" optional hint="Visible to school staff only.">
          <Input id="phone" name="phone" type="tel" defaultValue={user.phone} />
        </Field>
      </div>
      <Field label="About you" name="bio" optional>
        <Textarea id="bio" name="bio" rows={3} defaultValue={user.bio} />
      </Field>
      <div>
        <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function AvatarForm({ user }: { user: { id: string; name: string; avatarKey: string | null } }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const save = useServerAction(updateAvatarAction);
  return (
    <div className="flex items-center gap-4">
      <UserAvatar name={user.name} id={user.id} size="lg" avatarUrl={user.avatarKey ? `/api/files/${user.avatarKey}` : null} />
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept=".png,.jpg,.jpeg,.gif,.webp"
          className="sr-only"
          aria-label="Choose a profile photo"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            try {
              const up = await uploadFile(file);
              await save.run({ fileId: up.id });
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Upload failed.");
            } finally {
              setBusy(false);
              e.target.value = "";
            }
          }}
        />
        <Button variant="outline" onClick={() => input.current?.click()} disabled={busy || save.pending}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />} Upload photo
        </Button>
        {user.avatarKey && (
          <Button variant="ghost" onClick={() => save.run({ fileId: null })} disabled={save.pending}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}

export function LanguageForm({ locale }: { locale: string }) {
  return (
    <ActionForm action={updateLocaleAction} className="grid max-w-sm gap-3">
      <Field label="Interface language" name="locale" hint="Klasio is currently available in English only. More languages are planned; your choice is saved for when they arrive.">
        <NativeSelect id="locale" name="locale" defaultValue={locale}>
          <option value="en">English</option>
        </NativeSelect>
      </Field>
      <div>
        <SubmitButton variant="outline">Save language</SubmitButton>
      </div>
    </ActionForm>
  );
}
