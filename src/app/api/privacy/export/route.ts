import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getViewer } from "@/server/authz/viewer";
import { rateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { buildDataExport } from "@/features/settings/server";

export const runtime = "nodejs";

/** Download the signed-in user's own personal data as JSON. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { ok } = await rateLimit(`export:${viewer.user.id}`, 5, 3600);
  if (!ok) return NextResponse.json({ error: "Too many exports. Try again later." }, { status: 429 });
  const data = await buildDataExport(viewer.user.id);
  await db.privacyRequest.create({ data: { userId: viewer.user.id, type: "export", status: "completed", completedAt: new Date() } });
  await audit({ actorId: viewer.user.id, action: "privacy.data_export", entityType: "User", entityId: viewer.user.id });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="klasio-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
