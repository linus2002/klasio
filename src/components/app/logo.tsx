import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Klasio brand logo (public/images/logo.png — full wordmark; logo-mark.png —
 * the cap-and-K symbol without text). In dark theme the image is brightened so
 * the blue stays legible on dark surfaces.
 */
export function Logo({ className, showText = true, size = "md" }: { className?: string; showText?: boolean; size?: "sm" | "md" | "lg" }) {
  const height = { sm: 28, md: 34, lg: 44 }[size];
  if (!showText) {
    return (
      <span className={cn("inline-flex shrink-0", className)}>
        <Image src="/images/logo-mark.png" alt="Klasio" width={height} height={height} priority className="dark:brightness-150" />
      </span>
    );
  }
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)}>
      <Image
        src="/images/logo.png"
        alt="Klasio"
        width={Math.round(height * 3)}
        height={height}
        priority
        className="h-auto w-auto dark:brightness-150"
        style={{ height, width: "auto" }}
      />
    </span>
  );
}
