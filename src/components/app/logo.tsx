import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Klasio brand logo: the owl mark (public/images/klasio-mark.png, cropped from
 * finallogo.png) with the "Klasio" wordmark set in Poppins medium beside it.
 */
export function Logo({ className, showText = true, size = "md" }: { className?: string; showText?: boolean; size?: "sm" | "md" | "lg" }) {
  const icon = { sm: 28, md: 36, lg: 46 }[size];
  const text = { sm: "text-lg", md: "text-[1.4rem]", lg: "text-[1.75rem]" }[size];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2", className)}>
      <Image src="/images/klasio-mark.png" alt={showText ? "" : "Klasio"} width={icon} height={icon} priority className="shrink-0" />
      {showText && <span className={cn("leading-none font-medium tracking-tight text-foreground", text)}>Klasio</span>}
    </span>
  );
}
