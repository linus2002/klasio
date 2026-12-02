import { describe, expect, it } from "vitest";
import { effectiveStatus } from "./work-status";
import { resolvePermissions, ROLE_PERMISSIONS } from "./authz/permissions";
import { decrypt, encrypt, randomCode, safeEqual, sha256 } from "./crypto";
import { attachmentsField, youtubeId } from "@/lib/attachments";
import { dueLabel, formatScore, humanize, initials, percent } from "@/lib/format";
import { readClassroomSettings, readPolicy } from "@/config/policies";
import { parseA11y, parseTheme } from "@/config/appearance";

const past = new Date(Date.now() - 86400_000);
const future = new Date(Date.now() + 86400_000);

describe("effectiveStatus", () => {
  it("derives missing for unsubmitted past-due assignments", () => {
    expect(effectiveStatus(null, { dueAt: past, type: "ASSIGNMENT" })).toBe("MISSING");
    expect(effectiveStatus({ status: "IN_PROGRESS" }, { dueAt: past, type: "ASSIGNMENT" })).toBe("MISSING");
  });
  it("does not mark materials or future work as missing", () => {
    expect(effectiveStatus(null, { dueAt: past, type: "MATERIAL" })).toBe("ASSIGNED");
    expect(effectiveStatus(null, { dueAt: future, type: "ASSIGNMENT" })).toBe("ASSIGNED");
    expect(effectiveStatus(null, { dueAt: null, type: "ASSIGNMENT" })).toBe("ASSIGNED");
  });
  it("clears a stored missing status when the due date moves later", () => {
    expect(effectiveStatus({ status: "MISSING" }, { dueAt: future, type: "ASSIGNMENT" })).toBe("ASSIGNED");
  });
  it("keeps turned-in states", () => {
    expect(effectiveStatus({ status: "SUBMITTED" }, { dueAt: past, type: "ASSIGNMENT" })).toBe("SUBMITTED");
    expect(effectiveStatus({ status: "RETURNED" }, { dueAt: past, type: "QUIZ" })).toBe("RETURNED");
  });
});

describe("permissions", () => {
  it("grants role defaults", () => {
    const p = resolvePermissions(["TEACHER"]);
    expect(p.has("classrooms.create")).toBe(true);
    expect(p.has("users.manage")).toBe(false);
  });
  it("gives students and parents no administrative permissions", () => {
    for (const role of ["STUDENT", "PARENT"] as const) {
      const p = resolvePermissions([role]);
      expect(p.has("users.manage") || p.has("records.view") || p.has("audit.view")).toBe(false);
    }
  });
  it("applies per-institution overrides for the matching role only", () => {
    const p = resolvePermissions(["TEACHER", "STUDENT"], [
      { role: "TEACHER", permission: "classrooms.create", allowed: false },
      { role: "STUDENT", permission: "classrooms.create", allowed: false },
      { role: "TEACHER", permission: "reports.view", allowed: true },
      { role: "TEACHER", permission: "not.a.permission", allowed: true },
    ]);
    expect(p.has("classrooms.create")).toBe(false);
    expect(p.has("reports.view")).toBe(true);
    expect(p.size).toBeLessThan(Object.keys(ROLE_PERMISSIONS).length + 30);
  });
  it("unions permissions across roles", () => {
    const p = resolvePermissions(["REGISTRAR", "TEACHER"]);
    expect(p.has("enrollment.manage")).toBe(true);
    expect(p.has("classrooms.create")).toBe(true);
  });
});

describe("crypto", () => {
  it("round-trips AES-GCM encryption and rejects tampering", () => {
    const sealed = encrypt("JBSWY3DPEHPK3PXP");
    expect(decrypt(sealed)).toBe("JBSWY3DPEHPK3PXP");
    const parts = sealed.split(".");
    parts[3] = parts[3]!.slice(0, -2) + (parts[3]!.endsWith("A") ? "BB" : "AA");
    expect(() => decrypt(parts.join("."))).toThrow();
  });
  it("produces unambiguous class codes", () => {
    for (let i = 0; i < 50; i++) expect(randomCode(7)).toMatch(/^[a-hjkmnp-z2-9]{7}$/);
  });
  it("hashes and compares safely", () => {
    expect(sha256("a")).toHaveLength(64);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("attachments field", () => {
  it("parses JSON payloads and rejects non-http links", () => {
    expect(attachmentsField.parse(JSON.stringify([{ kind: "LINK", url: "https://example.com" }]))).toHaveLength(1);
    expect(attachmentsField.parse("")).toEqual([]);
    expect(() => attachmentsField.parse(JSON.stringify([{ kind: "LINK", url: "javascript:alert(1)" }]))).toThrow();
  });
  it("extracts YouTube ids", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=00jbG_cfGuQ")).toBe("00jbG_cfGuQ");
    expect(youtubeId("https://youtu.be/00jbG_cfGuQ")).toBe("00jbG_cfGuQ");
    expect(youtubeId("https://example.com")).toBeNull();
  });
});

describe("formatting", () => {
  it("formats scores, percents and names", () => {
    expect(formatScore(18, 20)).toBe("18/20");
    expect(formatScore(null, 20)).toBe("—/20");
    expect(formatScore(7.25, 10)).toBe("7.3/10");
    expect(percent(null)).toBe("—");
    expect(percent(87.6)).toBe("88%");
    expect(initials("Ana Maria Reyes")).toBe("AM");
    expect(humanize("RESUBMISSION_REQUESTED")).toBe("Resubmission requested");
    expect(dueLabel(null)).toBe("No due date");
  });
});

describe("policies and appearance", () => {
  it("falls back to safe defaults for malformed settings", () => {
    expect(readPolicy({ leaderboards: "yes" }).leaderboards).toBe(false);
    expect(readPolicy(null).aiStudentMode).toBe("guided");
    expect(readClassroomSettings({ gradingMethod: "weighted" }).gradingMethod).toBe("weighted");
  });
  it("validates theme and accessibility cookies", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("neon")).toBe("default");
    expect(parseA11y('{"fontScale":400,"highContrast":true}')).toEqual({ fontScale: 150, highContrast: true, reducedMotion: false });
    expect(parseA11y("not json").fontScale).toBe(100);
  });
});
