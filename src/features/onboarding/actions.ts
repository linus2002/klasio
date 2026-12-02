"use server";

import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { defineAction } from "@/server/action";
import { AppError } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { randomCode } from "@/server/crypto";
import { createInstitutionSchema, slugify } from "./schemas";

export const createInstitutionAction = defineAction(createInstitutionSchema, async (input) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`create-inst:${viewer.user.id}`, 3, 3600);
  if (!Intl.supportedValuesOf("timeZone").includes(input.timezone)) throw new AppError("Choose a valid time zone.", "BAD_REQUEST", { timezone: ["Invalid time zone."] });
  let slug = slugify(input.name);
  if (await db.institution.findUnique({ where: { slug } })) slug = `${slug}-${randomCode(4)}`;
  const institution = await db.institution.create({
    data: {
      name: input.name,
      slug,
      type: input.type,
      country: input.country,
      timezone: input.timezone,
      memberships: {
        create: [
          { userId: viewer.user.id, role: "INSTITUTION_ADMIN", title: "Administrator" },
          ...(input.alsoTeach ? [{ userId: viewer.user.id, role: "TEACHER" as const }] : []),
        ],
      },
      gradingScales: {
        create: {
          name: "Letter grades",
          isDefault: true,
          bands: [
            { label: "A", min: 90 },
            { label: "B", min: 80 },
            { label: "C", min: 70 },
            { label: "D", min: 60 },
            { label: "F", min: 0 },
          ],
        },
      },
    },
  });
  await db.session.update({ where: { id: viewer.sessionId }, data: { activeInstitution: institution.id } });
  await audit({ actorId: viewer.user.id, institutionId: institution.id, action: "institution.create", entityType: "Institution", entityId: institution.id });
  redirect("/admin");
});
