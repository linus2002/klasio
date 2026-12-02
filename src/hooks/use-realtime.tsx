"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type Listener = (event: { type: string; [k: string]: unknown }) => void;
type Ctx = { subscribe: (fn: Listener) => () => void; connected: boolean };

const RealtimeContext = createContext<Ctx>({ subscribe: () => () => {}, connected: false });

/** One EventSource per tab, shared by every component that needs live updates. */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const listeners = useRef(new Set<Listener>());
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const connect = () => {
      source = new EventSource("/api/realtime");
      source.onopen = () => {
        attempts = 0;
        setConnected(true);
      };
      source.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          listeners.current.forEach((fn) => fn(data));
        } catch {
          /* ignore */
        }
      };
      source.onerror = () => {
        setConnected(false);
        source?.close();
        attempts++;
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts));
      };
    };
    connect();
    return () => {
      clearTimeout(retry);
      source?.close();
    };
  }, []);

  const subscribe = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  return <RealtimeContext.Provider value={{ subscribe, connected }}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(handler: Listener) {
  const { subscribe } = useContext(RealtimeContext);
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}

export function useRealtimeStatus() {
  return useContext(RealtimeContext).connected;
}
