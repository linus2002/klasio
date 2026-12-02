"use client";

import { useState } from "react";
import { Pencil, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { TRIGGER_INFO } from "../constants";
import { deleteRuleAction, runRuleNowAction, saveRuleAction, toggleRuleAction } from "../actions";

type Rule = { id: string; name: string; trigger: string; config: Record<string, number>; classroomId: string | null; enabled: boolean };

export function RuleDialog({ rule, classes }: { rule?: Rule; classes: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState(rule?.trigger ?? "deadline_reminder");
  const info = TRIGGER_INFO[trigger]!;
  return (
    <>
      {rule ? (
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${rule.name}`} onClick={() => setOpen(true)}>
          <Pencil />
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus /> New rule
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{rule ? "Edit automation" : "New automation"}</DialogTitle>
            <DialogDescription>{info.description}</DialogDescription>
          </DialogHeader>
          <ActionForm action={saveRuleAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            {rule && <input type="hidden" name="ruleId" value={rule.id} />}
            <Field label="Name" name="name">
              <Input id="rule-name" name="name" defaultValue={rule?.name ?? info.label} required />
            </Field>
            <Field label="What it does" name="trigger">
              <NativeSelect id="rule-trigger" name="trigger" value={trigger} onChange={(e) => setTrigger(e.target.value)}>
                {Object.entries(TRIGGER_INFO).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {info.fields.map((f) => (
              <Field key={`${trigger}-${f.name}`} label={f.label} name={f.name} hint={`${f.min}–${f.max} ${f.suffix}`}>
                <Input id={`rule-${f.name}`} name={f.name} type="number" min={f.min} max={f.max} defaultValue={rule?.trigger === trigger ? (rule.config[f.name] ?? f.default) : f.default} required />
              </Field>
            ))}
            <Field label="Applies to" name="classroomId">
              <NativeSelect id="rule-classroom" name="classroomId" defaultValue={rule?.classroomId ?? ""}>
                <option value="">All active classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <CheckboxField name="enabled" label="Turned on" defaultChecked={rule?.enabled ?? true} />
            <DialogFooter>
              <SubmitButton>Save rule</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function RuleControls({ rule }: { rule: Rule }) {
  const toggle = useServerAction(toggleRuleAction);
  const runNow = useServerAction(runRuleNowAction);
  const del = useServerAction(deleteRuleAction);
  return (
    <div className="flex items-center gap-1">
      <Switch checked={rule.enabled} onCheckedChange={(v) => toggle.run({ ruleId: rule.id, enabled: v })} disabled={toggle.pending} aria-label={`${rule.name} ${rule.enabled ? "on" : "off"}`} />
      <Button variant="ghost" size="icon-sm" aria-label={`Run ${rule.name} now`} disabled={runNow.pending} onClick={() => runNow.run({ ruleId: rule.id })}>
        <Play />
      </Button>
      <Confirm
        title={`Delete "${rule.name}"?`}
        description="Its run history is deleted too."
        confirmLabel="Delete"
        onConfirm={() => del.run({ ruleId: rule.id })}
        trigger={(open) => (
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${rule.name}`} onClick={open}>
            <Trash2 />
          </Button>
        )}
      />
    </div>
  );
}
