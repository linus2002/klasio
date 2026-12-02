"use client";

import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { summarizeResourceAction } from "../actions";

export function SummarizeResourceButton({ resourceId, hasSummary }: { resourceId: string; hasSummary: boolean }) {
  const { run, pending } = useServerAction(summarizeResourceAction);
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => run({ resourceId })}>
      {pending ? <Loader2 className="animate-spin" /> : <Sparkles />}
      {pending ? "Summarising…" : hasSummary ? "Regenerate summary" : "Generate summary"}
    </Button>
  );
}
