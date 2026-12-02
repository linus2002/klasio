"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type FormAction = (state: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;
const FieldErrorsContext = createContext<Record<string, string[] | undefined>>({});

/**
 * Form bound to a server action. Shows field errors inline, toasts the
 * outcome, and optionally resets / refreshes / calls back on success.
 */
export function ActionForm({
  action,
  children,
  className,
  successMessage,
  resetOnSuccess,
  refresh = true,
  onSuccess,
  ...rest
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
  successMessage?: string | false;
  resetOnSuccess?: boolean;
  refresh?: boolean;
  onSuccess?: (data: unknown) => void;
} & Omit<React.ComponentProps<"form">, "action" | "onSubmit">) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const last = useRef<typeof state>(null);

  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.ok) {
      const msg = state.message ?? successMessage;
      if (msg) toast.success(msg);
      if (resetOnSuccess) ref.current?.reset();
      if (refresh) router.refresh();
      onSuccess?.(state.data);
    } else {
      toast.error(state.error);
    }
  }, [state, successMessage, resetOnSuccess, refresh, router, onSuccess]);

  return (
    <FieldErrorsContext.Provider value={state && !state.ok ? (state.fieldErrors ?? {}) : {}}>
      <form ref={ref} action={formAction} className={className} noValidate {...rest}>
        {children}
      </form>
    </FieldErrorsContext.Provider>
  );
}

export function Field({
  label,
  name,
  hint,
  children,
  className,
  optional,
}: {
  label: React.ReactNode;
  name: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  optional?: boolean;
}) {
  const errors = useContext(FieldErrorsContext)[name];
  return (
    <div className={cn("grid gap-1.5", className)} data-invalid={errors ? "" : undefined}>
      <Label htmlFor={name} className="font-medium">
        {label}
        {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children}
      {hint && !errors && <p className="text-xs text-muted-foreground">{hint}</p>}
      {errors && (
        <p className="text-xs text-destructive" role="alert" id={`${name}-error`}>
          {errors[0]}
        </p>
      )}
    </div>
  );
}

export function SubmitButton({
  children,
  pendingLabel,
  className,
  variant,
  size,
  disabled,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || disabled} className={className} variant={variant} size={size} aria-busy={pending}>
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}

/** Styled native select — accessible, works with FormData and on mobile. */
export function NativeSelect({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

/**
 * Date-time picker that submits an ISO-8601 timestamp computed in the
 * browser's time zone (a raw datetime-local value has no zone and would be
 * misread by the server).
 */
export function DateTimeField({
  name,
  id,
  defaultValue,
  dateOnly,
  className,
  required,
  onChange,
}: {
  name: string;
  id?: string;
  defaultValue?: Date | string | null;
  dateOnly?: boolean;
  className?: string;
  required?: boolean;
  onChange?: (iso: string) => void;
}) {
  const toLocal = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const s = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return dateOnly ? s.slice(0, 10) : s;
  };
  const initial = defaultValue ? toLocal(new Date(defaultValue)) : "";
  const [local, setLocal] = useState(initial);
  const toIso = (v: string) => {
    const d = v ? new Date(dateOnly ? `${v}T00:00` : v) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toISOString() : "";
  };
  const iso = toIso(local);
  return (
    <>
      <input
        id={id ?? name}
        type={dateOnly ? "date" : "datetime-local"}
        value={local}
        required={required}
        onChange={(e) => {
          setLocal(e.target.value);
          onChange?.(toIso(e.target.value));
        }}
        className={cn(
          "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30",
          className,
        )}
      />
      <input type="hidden" name={name} value={iso} />
    </>
  );
}

export function CheckboxField({ name, label, description, defaultChecked }: { name: string; label: string; description?: string; defaultChecked?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg py-1">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 rounded border-input accent-[var(--primary)]" />
      <span className="grid gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && <span className="text-xs text-muted-foreground">{description}</span>}
      </span>
    </label>
  );
}
