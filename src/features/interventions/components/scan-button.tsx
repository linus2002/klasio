"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { runInterventionScanAction } from "../actions";

export function ScanButton() {
  const { run, pending } = useServerAction(runInterventionScanAction);
  return (
    <Button variant="outline" onClick={() => run({})} disabled={pending}>
      <RefreshCw className={pending ? "animate-spin" : undefined} /> {pending ? "Scanning…" : "Scan now"}
    </Button>
  );
}
