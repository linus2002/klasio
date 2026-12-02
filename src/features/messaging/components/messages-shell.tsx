import { cn } from "@/lib/utils";

/** Two-pane messaging layout. On small screens only one pane is shown. */
export function MessagesShell({ list, children, showDetailOnMobile }: { list: React.ReactNode; children: React.ReactNode; showDetailOnMobile: boolean }) {
  return (
    <div className="-my-2 grid h-[calc(100dvh-7.5rem)] min-h-[480px] overflow-hidden rounded-xl border bg-card md:grid-cols-[320px_1fr]">
      <aside className={cn("min-h-0 border-r", showDetailOnMobile ? "hidden md:block" : "block")}>{list}</aside>
      <section className={cn("min-h-0 min-w-0", showDetailOnMobile ? "block" : "hidden md:block")}>{children}</section>
    </div>
  );
}
