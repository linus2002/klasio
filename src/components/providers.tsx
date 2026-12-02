"use client";

import { Suspense } from "react";
import { MotionConfig } from "motion/react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NavigationProgress } from "@/components/app/navigation-progress";

export function Providers({ children, reducedMotion }: { children: React.ReactNode; reducedMotion: boolean }) {
  return (
    <MotionConfig reducedMotion={reducedMotion ? "always" : "user"}>
      <TooltipProvider delay={300}>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        {children}
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </MotionConfig>
  );
}
