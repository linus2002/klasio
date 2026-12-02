"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Print stylesheet for report pages: hides the app chrome (sidebar, top bar,
 * class banner and tabs) so only the report content is printed.
 */
export function PrintStyles() {
  return (
    <style>{`@media print {
  aside, header, nav, .skip-link, .no-print, [role="status"] { display: none !important; }
  main { padding: 0 !important; max-width: none !important; }
  .lg\\:pl-64 { padding-left: 0 !important; }
  .print-sheet { border: none !important; box-shadow: none !important; }
  table { font-size: 11px; }
  @page { margin: 14mm; }
}`}</style>
  );
}

export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <Button variant="outline" onClick={() => window.print()} className="no-print">
      <Printer /> {label}
    </Button>
  );
}
