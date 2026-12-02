"use server";

import { redirect } from "next/navigation";
import type { AttendanceStatus } from "@prisma/client";
import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, notFound } from "@/server/errors";
import { actionViewer } from "@/server/authz/viewer";
import { getClassroomAccess, requireClassroomAbility } from "@/server/authz/classroom";
import { channels, publish } from "@/server/realtime";
import { enforceRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { readPolicy } from "@/config/policies";
import { distanceMeters } from "@/features/gradebook/calc";
import { checkInSchema, closeSessionSchema, createSessionSchema, openCheckInSchema, saveRegisterSchema, sessionIdSchema } from "./schemas";
import { codeMatches, newCodeValue, notifyAttendance } from "./server";

async function loadSession(sessionId: string) {
  const session = await db.attendanceSession.findUnique({ where: { id: sessionId } });
  if (!session) throw notFound("Attendance session not found.");
  return session;
}

async function activeStudentIds(classroomId: string) {
  const rows = await db.classroomMember.findMany({ where: { classroomId, role: "STUDENT", status: "ACTIVE" }, select: { userId: true } });
  return new Set(rows.map((r) => r.userId));
}

export const createSessionAction = defineAction(createSessionSchema, async ({ classroomId, date, title }) => {
  const viewer = await actionViewer();
  await requireClassroomAbility(viewer, classroomId, "takeAttendance");
  const session = await db.attendanceSession.create({ data: { classroomId, date, title: title ?? null, createdById: viewer.user.id } });
  redirect(`/classes/${classroomId}/attendance/${session.id}`);
});

/**
 * Save the register. New marks are created directly; changing a mark that
 * was already saved requires a reason and is recorded as a correction.
 */
export const saveRegisterAction = defineAction(saveRegisterSchema, async ({ sessionId, records, reason }) => {
  const viewer = await actionViewer();
  const session = await loadSession(sessionId);
  const access = await requireClassroomAbility(viewer, session.classroomId, "takeAttendance");
  const students = await activeStudentIds(session.classroomId);
  if (records.some((r) => !students.has(r.studentId))) throw new AppError("Some students are no longer in this class. Refresh and try again.");
  const existing = await db.attendanceRecord.findMany({ where: { sessionId, studentId: { in: records.map((r) => r.studentId) } } });
  const byStudent = new Map(existing.map((e) => [e.studentId, e]));
  const corrections = records.filter((r) => {
    const prev = byStudent.get(r.studentId);
    return prev && prev.status !== r.status;
  });
  if (corrections.length && !reason) {
    throw new AppError(`Give a reason for changing ${corrections.length} saved mark${corrections.length === 1 ? "" : "s"}.`, "BAD_REQUEST", { reason: ["A reason is required to correct saved attendance."] });
  }
  const changed: { studentId: string; status: AttendanceStatus }[] = [];
  await db.$transaction(async (tx) => {
    for (const r of records) {
      const prev = byStudent.get(r.studentId);
      const note = r.note || null;
      if (!prev) {
        await tx.attendanceRecord.create({ data: { sessionId, studentId: r.studentId, status: r.status, note, markedById: viewer.user.id, method: "manual" } });
        changed.push({ studentId: r.studentId, status: r.status });
      } else if (prev.status !== r.status) {
        await tx.attendanceRecord.update({ where: { id: prev.id }, data: { status: r.status, note, markedById: viewer.user.id } });
        await tx.attendanceCorrection.create({ data: { recordId: prev.id, fromStatus: prev.status, toStatus: r.status, reason: reason!, actorId: viewer.user.id } });
        changed.push({ studentId: r.studentId, status: r.status });
      } else if ((prev.note ?? null) !== note) {
        await tx.attendanceRecord.update({ where: { id: prev.id }, data: { note } });
      }
    }
  });
  if (corrections.length) {
    await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "attendance.correct", entityType: "AttendanceSession", entityId: sessionId, metadata: { count: corrections.length, reason: reason ?? null } });
  }
  await notifyAttendance(sessionId, changed);
  await publish(channels.classroom(session.classroomId), { type: "attendance", classroomId: session.classroomId, sessionId });
  return ok(changed.length, corrections.length ? `Saved with ${corrections.length} correction${corrections.length === 1 ? "" : "s"}.` : "Attendance saved.");
});

export const openCheckInAction = defineAction(openCheckInSchema, async (input) => {
  const viewer = await actionViewer();
  const session = await loadSession(input.sessionId);
  const access = await requireClassroomAbility(viewer, session.classroomId, "takeAttendance");
  const policy = readPolicy((await db.institution.findUniqueOrThrow({ where: { id: access.classroom.institutionId }, select: { settings: true } })).settings);
  const requireLocation = input.requireLocation && policy.attendanceLocation;
  if (requireLocation && (input.latitude === null || input.longitude === null || !input.radiusMeters)) {
    throw new AppError("Set the classroom location before requiring location check-in.");
  }
  const { code, current, expiresAt } = newCodeValue(null);
  await db.attendanceSession.update({
    where: { id: session.id },
    data: {
      isOpen: true,
      code,
      codeExpiresAt: expiresAt,
      lateAfter: input.lateAfterMinutes !== null ? new Date(Date.now() + input.lateAfterMinutes * 60_000) : null,
      requireLocation,
      latitude: requireLocation ? input.latitude : null,
      longitude: requireLocation ? input.longitude : null,
      radiusMeters: requireLocation ? input.radiusMeters : null,
    },
  });
  await publish(channels.classroom(session.classroomId), { type: "attendance", classroomId: session.classroomId, sessionId: session.id });
  return ok({ code: current, expiresAt: expiresAt.toISOString() }, "Self check-in is open.");
});

export const rotateCodeAction = defineAction(sessionIdSchema, async ({ sessionId }) => {
  const viewer = await actionViewer();
  const session = await loadSession(sessionId);
  await requireClassroomAbility(viewer, session.classroomId, "takeAttendance");
  if (!session.isOpen) throw new AppError("Check-in is closed for this session.");
  const { code, current, expiresAt } = newCodeValue(session.code);
  await db.attendanceSession.update({ where: { id: sessionId }, data: { code, codeExpiresAt: expiresAt } });
  return ok({ code: current, expiresAt: expiresAt.toISOString() });
});

export const closeSessionAction = defineAction(closeSessionSchema, async ({ sessionId, markAbsent }) => {
  const viewer = await actionViewer();
  const session = await loadSession(sessionId);
  await requireClassroomAbility(viewer, session.classroomId, "takeAttendance");
  await db.attendanceSession.update({ where: { id: sessionId }, data: { isOpen: false, code: null, codeExpiresAt: null } });
  let marked = 0;
  if (markAbsent) {
    const students = await activeStudentIds(session.classroomId);
    const existing = await db.attendanceRecord.findMany({ where: { sessionId }, select: { studentId: true } });
    const done = new Set(existing.map((e) => e.studentId));
    const remaining = [...students].filter((id) => !done.has(id));
    if (remaining.length) {
      await db.attendanceRecord.createMany({
        data: remaining.map((studentId) => ({ sessionId, studentId, status: "ABSENT" as const, method: "manual", note: "Did not check in", markedById: viewer.user.id })),
        skipDuplicates: true,
      });
      marked = remaining.length;
      await notifyAttendance(sessionId, remaining.map((studentId) => ({ studentId, status: "ABSENT" as const })));
    }
  }
  await publish(channels.classroom(session.classroomId), { type: "attendance", classroomId: session.classroomId, sessionId });
  return ok(marked, marked ? `Check-in closed. ${marked} student${marked === 1 ? "" : "s"} marked absent.` : "Check-in closed.");
});

export const deleteSessionAction = defineAction(sessionIdSchema, async ({ sessionId }) => {
  const viewer = await actionViewer();
  const session = await loadSession(sessionId);
  const access = await requireClassroomAbility(viewer, session.classroomId, "takeAttendance");
  if (!access.isTeacher && !access.isOverseer) throw new AppError("Only teachers can delete attendance sessions.", "FORBIDDEN");
  await db.attendanceSession.delete({ where: { id: sessionId } });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "attendance.session_delete", entityType: "AttendanceSession", entityId: sessionId, metadata: { date: session.date.toISOString() } });
  redirect(`/classes/${session.classroomId}/attendance`);
});

/**
 * Student self check-in with a time-limited code. The code (or QR link) only
 * shows the student had the code at the time — teachers should still verify
 * presence; this is a convenience, not proof.
 */
export const checkInAction = defineAction(checkInSchema, async ({ code, sessionId, latitude, longitude, accuracy }) => {
  const viewer = await actionViewer();
  await enforceRateLimit(`checkin:${viewer.user.id}`, 10, 300);
  const now = new Date();
  const candidates = await db.attendanceSession.findMany({
    where: {
      isOpen: true,
      ...(sessionId ? { id: sessionId } : {}),
      classroom: { deletedAt: null, archivedAt: null, members: { some: { userId: viewer.user.id, role: "STUDENT", status: "ACTIVE" } } },
    },
    include: { classroom: { select: { id: true, name: true, institution: { select: { settings: true } } } } },
  });
  const session = candidates.find((s) => codeMatches(s.code, s.codeExpiresAt, code, now));
  if (!session) {
    throw new AppError(
      candidates.length ? "That code is incorrect or has expired. Check the latest code on your teacher's screen." : "There's no open check-in for your classes right now.",
      "BAD_REQUEST",
      { code: ["Invalid or expired code."] },
    );
  }
  const access = await getClassroomAccess(viewer, session.classroomId);
  if (!access?.isStudent) throw notFound();

  let locationVerified: boolean | null = null;
  if (session.requireLocation && readPolicy(session.classroom.institution.settings).attendanceLocation && session.latitude !== null && session.longitude !== null) {
    if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) {
      throw new AppError("This check-in needs your location. Allow location access and try again.", "BAD_REQUEST", { location: ["required"] });
    }
    const distance = distanceMeters({ lat: latitude, lng: longitude }, { lat: session.latitude, lng: session.longitude });
    const allowance = (session.radiusMeters ?? 100) + Math.min(accuracy ?? 0, 100);
    if (distance > allowance) {
      throw new AppError(`You appear to be about ${Math.round(distance)} m from the classroom. Ask your teacher to mark you if you're there.`, "BAD_REQUEST", { location: ["outside"] });
    }
    locationVerified = true;
  }

  const existing = await db.attendanceRecord.findUnique({ where: { sessionId_studentId: { sessionId: session.id, studentId: viewer.user.id } } });
  if (existing) return ok({ status: existing.status, classroom: session.classroom.name }, `You're already marked ${existing.status.toLowerCase()} in ${session.classroom.name}.`);
  const status: AttendanceStatus = session.lateAfter && now > session.lateAfter ? "LATE" : "PRESENT";
  await db.attendanceRecord.create({
    data: { sessionId: session.id, studentId: viewer.user.id, status, method: sessionId ? "qr" : "code", checkedInAt: now, locationVerified },
  });
  await publish(channels.classroom(session.classroomId), { type: "attendance", classroomId: session.classroomId, sessionId: session.id });
  if (status === "LATE") await notifyAttendance(session.id, [{ studentId: viewer.user.id, status }]);
  return ok({ status, classroom: session.classroom.name }, status === "LATE" ? `Checked in late to ${session.classroom.name}.` : `You're checked in to ${session.classroom.name}.`);
});
