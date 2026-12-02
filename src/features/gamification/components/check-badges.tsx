"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { checkMyBadgesAction } from "../actions";

export function CheckBadgesButton() {
  const { run, pending } = useServerAction(checkMyBadgesAction);
  return (
    <Button variant="outline" disabled={pending} onClick={() => run({})}>
      <RefreshCw className={pending ? "animate-spin" : undefined} /> Check for new badges
    </Button>
  );
}
