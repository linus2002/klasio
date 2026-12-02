import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { AuditFilters } from "../audit-queries";

/** Plain GET form so filters live in the URL and are shareable. */
export function AuditFilterForm({ f, hidden }: { f: AuditFilters; hidden?: Record<string, string> }) {
  const fields = [
    { name: "q", label: "Person", placeholder: "Name or email", type: "text" },
    { name: "action", label: "Action", placeholder: "e.g. people.", type: "text" },
    { name: "entity", label: "Record type", placeholder: "e.g. Classroom", type: "text" },
    { name: "from", label: "From", placeholder: "", type: "date" },
    { name: "to", label: "To", placeholder: "", type: "date" },
  ] as const;
  return (
    <form className="mb-4 flex flex-wrap items-end gap-2">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {fields.map((x) => (
        <div key={x.name} className="grid gap-1">
          <label htmlFor={`audit-${x.name}`} className="text-xs text-muted-foreground">
            {x.label}
          </label>
          <Input id={`audit-${x.name}`} name={x.name} type={x.type} defaultValue={f[x.name] ?? ""} placeholder={x.placeholder} className="w-40" />
        </div>
      ))}
      <Button type="submit" variant="outline">
        Filter
      </Button>
    </form>
  );
}
