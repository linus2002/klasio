"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0 }}>
        <div style={{ textAlign: "center", maxWidth: 420, padding: 16 }}>
          <h1 style={{ fontWeight: 600, fontSize: 20 }}>Klasio is having trouble loading</h1>
          <p style={{ color: "#6b7280", fontSize: 14 }}>Please try again in a moment.</p>
          <button onClick={reset} style={{ marginTop: 16, padding: "8px 14px", borderRadius: 8, border: 0, background: "#2563eb", color: "white", fontWeight: 500 }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
