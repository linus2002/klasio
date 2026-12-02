"use client";

import { createContext, useContext, useEffect, useState } from "react";

type CurrentClass = { id: string; name: string; section: string | null } | null;
type Ctx = { current: CurrentClass; set: (c: CurrentClass) => void };

const CurrentClassContext = createContext<Ctx>({ current: null, set: () => {} });

/** Holds the class being viewed so the top bar can show its name for any class (archived, overseen…). */
export function CurrentClassProvider({ children }: { children: React.ReactNode }) {
  const [current, set] = useState<CurrentClass>(null);
  return <CurrentClassContext.Provider value={{ current, set }}>{children}</CurrentClassContext.Provider>;
}

export function useCurrentClass() {
  return useContext(CurrentClassContext).current;
}

/** Rendered by the class layout; registers the class for the breadcrumb while mounted. */
export function SetCurrentClass({ id, name, section }: { id: string; name: string; section: string | null }) {
  const { set } = useContext(CurrentClassContext);
  useEffect(() => {
    set({ id, name, section });
    return () => set(null);
  }, [id, name, section, set]);
  return null;
}

/** Navigate programmatically and start the top progress bar (link clicks start it automatically). */
export function startNavigationProgress() {
  window.dispatchEvent(new Event("klasio:navigate"));
}
