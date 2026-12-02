"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Crosshair, Maximize2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Confirm } from "@/components/app/confirm";
import { closeSessionAction, openCheckInAction, rotateCodeAction } from "../actions";

type Props = {
  sessionId: string;
  isOpen: boolean;
  code: string | null;
  expiresAt: string | null;
  lateAfter: string | null;
  requireLocation: boolean;
  locationAllowed: boolean;
  unmarked: number;
};

const ROTATE_BEFORE_MS = 12_000;

export function CheckInPanel(p: Props) {
  return p.isOpen && p.code && p.expiresAt ? <OpenPanel {...p} code={p.code} expiresAt={p.expiresAt} /> : <OpenForm sessionId={p.sessionId} locationAllowed={p.locationAllowed} />;
}

function OpenForm({ sessionId, locationAllowed }: { sessionId: string; locationAllowed: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [late, setLate] = useState("10");
  const [useLocation, setUseLocation] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [radius, setRadius] = useState("100");
  const [locating, setLocating] = useState(false);

  function locate() {
    if (!navigator.geolocation) {
      toast.error("This browser can't share its location.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
        setLocating(false);
      },
      () => {
        toast.error("Location permission was denied or unavailable.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  function open() {
    start(async () => {
      const res = await openCheckInAction({
        sessionId,
        lateAfterMinutes: late === "" ? null : Math.max(0, Math.min(240, Number(late))),
        requireLocation: useLocation,
        latitude: useLocation ? (coords?.lat ?? null) : null,
        longitude: useLocation ? (coords?.lng ?? null) : null,
        radiusMeters: useLocation ? Math.max(20, Math.min(2000, Number(radius) || 100)) : null,
      });
      if (res.ok) {
        toast.success(res.message ?? "Check-in open.");
        router.refresh();
      } else toast.error(res.error);
    });
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">Let students check themselves in with a short code or QR code that changes every minute and a half.</p>
      <div className="grid gap-1.5">
        <label htmlFor="late-after" className="text-sm font-medium">
          Mark as late after (minutes)
        </label>
        <Input id="late-after" type="number" min={0} max={240} value={late} onChange={(e) => setLate(e.target.value)} className="w-28" />
        <p className="text-xs text-muted-foreground">Leave empty to never mark self check-ins late.</p>
      </div>
      {locationAllowed && (
        <fieldset className="grid gap-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Location check</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={useLocation} onChange={(e) => setUseLocation(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            Require students to be near this location
          </label>
          {useLocation && (
            <>
              <Button type="button" variant="outline" size="sm" onClick={locate} disabled={locating} className="justify-self-start">
                <Crosshair /> {locating ? "Locating…" : coords ? "Update location" : "Use my current location"}
              </Button>
              {coords && <p className="text-xs text-muted-foreground">Location set (accuracy about {Math.round(coords.accuracy)} m).</p>}
              <div className="grid gap-1">
                <label htmlFor="radius" className="text-sm">
                  Allowed distance (metres)
                </label>
                <Input id="radius" type="number" min={20} max={2000} value={radius} onChange={(e) => setRadius(e.target.value)} className="w-28" />
              </div>
              <p className="text-xs text-muted-foreground">Location comes from each student&apos;s device and can be inaccurate or spoofed. Use it as a hint, following your institution&apos;s policy.</p>
            </>
          )}
        </fieldset>
      )}
      <Button onClick={open} disabled={pending || (useLocation && !coords)} className="justify-self-start">
        {pending ? "Opening…" : "Open self check-in"}
      </Button>
    </div>
  );
}

function OpenPanel({ sessionId, code: initialCode, expiresAt: initialExpiry, lateAfter, requireLocation, unmarked }: Props & { code: string; expiresAt: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [expiresAt, setExpiresAt] = useState(initialExpiry);
  const [now, setNow] = useState(() => Date.now());
  const [qr, setQr] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const rotating = useRef(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    setCode(initialCode);
    setExpiresAt(initialExpiry);
  }, [initialCode, initialExpiry]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const url = `${window.location.origin}/attendance/check-in?s=${sessionId}&c=${code}`;
    QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: "M" }).then(setQr, () => setQr(null));
  }, [code, sessionId]);

  const remaining = Math.max(0, new Date(expiresAt).getTime() - now);

  async function rotate(manual = false) {
    if (rotating.current) return;
    rotating.current = true;
    const res = await rotateCodeAction({ sessionId });
    rotating.current = false;
    if (res.ok) {
      setCode(res.data.code);
      setExpiresAt(res.data.expiresAt);
      if (manual) toast.success("New code generated.");
    } else {
      toast.error(res.error);
      router.refresh();
    }
  }

  // Rotate automatically shortly before expiry, only while this screen is open.
  useEffect(() => {
    if (remaining < ROTATE_BEFORE_MS && !document.hidden) void rotate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining < ROTATE_BEFORE_MS]);

  function close(markAbsent: boolean) {
    return new Promise<void>((resolve) =>
      start(async () => {
        const res = await closeSessionAction({ sessionId, markAbsent });
        if (res.ok) toast.success(res.message ?? "Closed.");
        else toast.error(res.error);
        router.refresh();
        resolve();
      }),
    );
  }

  const codeView = (big: boolean) => (
    <div className="flex flex-col items-center gap-3 text-center">
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt={`QR code for check-in. Code ${code}`} className={big ? "size-72 rounded-lg bg-white p-2" : "size-40 rounded-lg bg-white p-1.5"} />
      )}
      <p className={big ? "font-mono text-6xl font-semibold tracking-[0.25em]" : "font-mono text-3xl font-semibold tracking-[0.2em]"} aria-live="polite">
        {code}
      </p>
      <p className="text-xs text-muted-foreground">Changes in {Math.ceil(remaining / 1000)}s · students go to /attendance/check-in</p>
    </div>
  );

  return (
    <div className="grid gap-4">
      {codeView(false)}
      <ul className="grid gap-1 text-xs text-muted-foreground">
        {lateAfter && <li>Check-ins after {new Date(lateAfter).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} are marked late.</li>}
        {requireLocation && <li>Students must be near the classroom location.</li>}
        <li>{unmarked} student{unmarked === 1 ? "" : "s"} not marked yet.</li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => rotate(true)}>
          <RefreshCw /> New code
        </Button>
        <Button variant="outline" size="sm" onClick={() => setFull(true)}>
          <Maximize2 /> Show full screen
        </Button>
        <Confirm
          title="Close check-in?"
          description={unmarked ? `${unmarked} student${unmarked === 1 ? " hasn't" : "s haven't"} been marked. They will be marked absent. You can still correct marks afterwards.` : "Students will no longer be able to check in."}
          confirmLabel={unmarked ? "Close and mark absent" : "Close check-in"}
          onConfirm={() => close(true)}
          trigger={(openConfirm) => (
            <Button variant="outline" size="sm" onClick={openConfirm} disabled={pending}>
              Close check-in
            </Button>
          )}
        />
        {unmarked > 0 && (
          <Button variant="ghost" size="sm" onClick={() => close(false)} disabled={pending}>
            Close without marking
          </Button>
        )}
      </div>
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        A code or QR check-in only shows that a student had the code while it was valid. It is not proof that they were in the room — please verify the register.
      </p>
      <Dialog open={full} onOpenChange={setFull}>
        <DialogContent className="sm:max-w-2xl">
          <DialogTitle className="text-center text-muted-foreground">Scan or enter the code to check in</DialogTitle>
          <div className="py-6">{codeView(true)}</div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
