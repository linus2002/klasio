"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkInAction } from "../actions";

type Coords = { latitude: number; longitude: number; accuracy: number };

function getPosition(): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser can't share its location."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => reject(new Error("Location access was denied. Allow it in your browser settings, or ask your teacher to mark you.")),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}

/** Student self check-in: enter the code (or arrive from a QR link with it prefilled). */
export function CheckInForm({ sessionId, initialCode }: { sessionId?: string; initialCode?: string }) {
  const [code, setCode] = useState(initialCode ?? "");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ message: string; status: string } | null>(null);
  const [pending, start] = useTransition();
  const [locating, setLocating] = useState(false);

  function submit(coords?: Coords) {
    setError(null);
    start(async () => {
      const res = await checkInAction({ code, sessionId, latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null, accuracy: coords?.accuracy ?? null });
      if (res.ok) {
        setDone({ message: res.message ?? "Checked in.", status: res.data.status });
        return;
      }
      if (res.fieldErrors?.location?.[0] === "required" && !coords) {
        setLocating(true);
        try {
          const pos = await getPosition();
          setLocating(false);
          submit(pos);
        } catch (e) {
          setLocating(false);
          setError(e instanceof Error ? e.message : "Couldn't get your location.");
        }
        return;
      }
      setError(res.error);
    });
  }

  if (done) {
    return (
      <div className="grid justify-items-center gap-3 rounded-xl border bg-card p-8 text-center" role="status">
        <CheckCircle2 className={done.status === "LATE" ? "size-10 text-warning" : "size-10 text-success"} aria-hidden />
        <p className="text-lg font-semibold">{done.message}</p>
        <Link href="/dashboard" className="text-sm text-primary hover:underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <form
      className="grid gap-4 rounded-xl border bg-card p-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor="checkin-code" className="text-sm font-medium">
          Check-in code
        </label>
        <Input
          id="checkin-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoFocus={!initialCode}
          maxLength={12}
          className="h-12 text-center font-mono text-2xl tracking-[0.3em]"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "checkin-error" : undefined}
        />
      </div>
      {error && (
        <p id="checkin-error" className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" className="h-10" disabled={pending || locating || code.trim().length < 4}>
        {(pending || locating) && <Loader2 className="animate-spin" />}
        {locating ? "Getting your location…" : pending ? "Checking in…" : "Check in"}
      </Button>
    </form>
  );
}
