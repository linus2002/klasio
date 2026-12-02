import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./server";
import { slugify } from "@/features/onboarding/schemas";
import { triggerConfig } from "@/features/automation/schemas";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and blank lines", () => {
    const rows = parseCsv('name,email,role\r\n"Dela Cruz, Juan",juan@example.com,student\n\n"Ana ""AJ"" Lim",ana@example.com,teacher');
    expect(rows).toEqual([
      ["name", "email", "role"],
      ["Dela Cruz, Juan", "juan@example.com", "student"],
      ['Ana "AJ" Lim', "ana@example.com", "teacher"],
    ]);
  });
});

describe("toCsv", () => {
  it("quotes special characters and neutralises formula injection", () => {
    expect(toCsv([["a,b", 'say "hi"', "=SUM(A1)", null, 3]])).toBe('"a,b","say ""hi""",\'=SUM(A1),,3');
  });
});

describe("slugify", () => {
  it("produces URL-safe slugs", () => {
    expect(slugify("Colegio de San Juan — Main Campus!")).toBe("colegio-de-san-juan-main-campus");
    expect(slugify("Ñiño Académico")).toBe("nino-academico");
    expect(slugify("!!!")).toBe("institution");
  });
});

describe("automation trigger config", () => {
  it("applies defaults and rejects out-of-range values", () => {
    expect(triggerConfig.deadline_reminder.parse({})).toEqual({ hoursBefore: 24 });
    expect(triggerConfig.attendance_threshold.safeParse({ absences: 0 }).success).toBe(false);
    expect(triggerConfig.intervention_scan.parse({ intervalHours: "12" })).toEqual({ intervalHours: 12 });
  });
});
