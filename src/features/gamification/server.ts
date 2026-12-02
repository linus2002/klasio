import "server-only";
import { db } from "@/server/db";
import { notify } from "@/server/notifications";
import { readPolicy, readClassroomSettings } from "@/config/policies";
import { TURNED_IN } from "@/server/work-status";

type Rule =
  | { type: "submissions"; count: number }
  | { type: "on_time"; count: number }
  | { type: "streak"; days: number }
  | { type: "attendance_streak"; count: number };

function parseRule(raw: unknown): Rule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const n = (k: string) => (typeof r[k] === "number" && (r[k] as number) > 0 ? (r[k] as number) : null);
  if (r.type === "submissions" && n("count")) return { type: "submissions", count: n("count")! };
  if (r.type === "on_time" && n("count")) return { type: "on_time", count: n("count")! };
  if (r.type === "streak" && n("days")) return { type: "streak", days: n("days")! };
  if (r.type === "attendance_streak" && n("count")) return { type: "attendance_streak", count: n("count")! };
  return null;
}

/** Calendar days (YYYY-MM-DD, server local) with at least one learning activity. */
function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Current learning streak: consecutive days, ending today or yesterday, on which
 * the student had activity (ActivityEvent) or turned in work.
 */
export async function learningStreak(userId: string): Promise<{ current: number; longest: number }> {
  const since = new Date(Date.now() - 120 * 86400_000);
  const [events, subs] = await Promise.all([
    db.activityEvent.findMany({ where: { userId, createdAt: { gte: since } }, select: { createdAt: true } }),
    db.submission.findMany({ where: { studentId: userId, submittedAt: { gte: since } }, select: { submittedAt: true } }),
  ]);
  const days = new Set<string>([...events.map((e) => dayKey(e.createdAt)), ...subs.map((s) => dayKey(s.submittedAt!))]);
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let current = 0;
  while (days.has(dayKey(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }
  // Longest streak within the window
  let longest = 0;
  let run = 0;
  const walk = new Date(since);
  walk.setHours(12, 0, 0, 0);
  const end = new Date();
  while (walk <= end) {
    if (days.has(dayKey(walk))) {
      run++;
      longest = Math.max(longest, run);
    } else run = 0;
    walk.setDate(walk.getDate() + 1);
  }
  return { current, longest: Math.max(longest, current) };
}

async function attendanceStreak(userId: string) {
  const records = await db.attendanceRecord.findMany({
    where: { studentId: userId },
    select: { status: true, session: { select: { date: true } } },
    orderBy: { session: { date: "desc" } },
    take: 200,
  });
  let n = 0;
  for (const r of records) {
    if (r.status === "PRESENT" || r.status === "LATE") n++;
    else if (r.status === "EXCUSED") continue;
    else break;
  }
  return n;
}

/**
 * Evaluate automatic achievement rules for a student and award any newly
 * earned badges (once each). Safe to call repeatedly (idempotent).
 * Does nothing when the institution has gamification turned off.
 */
export async function evaluateAchievements(userId: string, institutionId: string): Promise<string[]> {
  const institution = await db.institution.findUnique({ where: { id: institutionId }, select: { settings: true } });
  if (!institution || !readPolicy(institution.settings).gamification) return [];
  const achievements = await db.achievement.findMany({ where: { OR: [{ institutionId }, { institutionId: null }] } });
  const owned = new Set(
    (await db.userAchievement.findMany({ where: { userId }, select: { achievementId: true } })).map((a) => a.achievementId),
  );
  const candidates = achievements.map((a) => ({ a, rule: parseRule(a.rule) })).filter((x) => x.rule && !owned.has(x.a.id));
  if (!candidates.length) return [];

  const cache: Partial<Record<Rule["type"], number>> = {};
  const metric = async (rule: Rule) => {
    if (cache[rule.type] !== undefined) return cache[rule.type]!;
    let v = 0;
    if (rule.type === "submissions") {
      v = await db.submission.count({ where: { studentId: userId, status: { in: TURNED_IN }, classwork: { classroom: { institutionId } } } });
    } else if (rule.type === "on_time") {
      v = await db.submission.count({ where: { studentId: userId, status: { in: TURNED_IN }, isLate: false, submittedAt: { not: null }, classwork: { classroom: { institutionId } } } });
    } else if (rule.type === "streak") {
      v = (await learningStreak(userId)).longest;
    } else if (rule.type === "attendance_streak") {
      v = await attendanceStreak(userId);
    }
    return (cache[rule.type] = v);
  };

  const awarded: string[] = [];
  for (const { a, rule } of candidates) {
    const value = await metric(rule!);
    const target = rule!.type === "streak" ? rule!.days : rule!.count;
    if (value < target) continue;
    const exists = await db.userAchievement.findFirst({ where: { userId, achievementId: a.id } });
    if (exists) continue;
    await db.userAchievement.create({ data: { userId, achievementId: a.id } });
    awarded.push(a.name);
    await notify({
      userIds: [userId],
      institutionId,
      category: "SYSTEM",
      title: `New badge: ${a.name}`,
      body: a.description,
      link: "/portfolio",
      groupKey: `badge:${a.id}`,
    });
  }
  return awarded;
}

/** Whether competitive/visible gamification is enabled for a classroom. */
export function gamificationFlags(institutionSettings: unknown, classroomSettings: unknown) {
  const policy = readPolicy(institutionSettings);
  const cls = readClassroomSettings(classroomSettings);
  return {
    badges: policy.gamification && cls.gamification,
    leaderboard: policy.gamification && cls.gamification && policy.leaderboards && cls.leaderboard,
  };
}

/**
 * Class leaderboard: points = on-time turned-in submissions + 5 per badge
 * earned in this class or institution-wide. Returns only the top 10 plus the
 * viewer's own row, never the full ranking (avoids publicly listing low ranks).
 */
export async function classLeaderboard(classroomId: string, viewerId: string) {
  const members = await db.classroomMember.findMany({
    where: { classroomId, status: "ACTIVE", role: "STUDENT" },
    select: { user: { select: { id: true, name: true } } },
  });
  const ids = members.map((m) => m.user.id);
  const [onTime, badges] = await Promise.all([
    db.submission.groupBy({
      by: ["studentId"],
      where: { studentId: { in: ids }, isLate: false, status: { in: TURNED_IN }, classwork: { classroomId } },
      _count: true,
    }),
    db.userAchievement.groupBy({ by: ["userId"], where: { userId: { in: ids }, OR: [{ classroomId }, { classroomId: null }] }, _count: true }),
  ]);
  const rows = members
    .map((m) => {
      const ot = onTime.find((x) => x.studentId === m.user.id)?._count ?? 0;
      const b = badges.find((x) => x.userId === m.user.id)?._count ?? 0;
      return { userId: m.user.id, name: m.user.name, points: ot + b * 5 };
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const top = rows.slice(0, 10);
  const me = rows.find((r) => r.userId === viewerId) ?? null;
  return { top, me: me && me.rank > 10 ? me : null, total: rows.length };
}

export async function badgesFor(userId: string) {
  return db.userAchievement.findMany({
    where: { userId },
    include: { achievement: true, classroom: { select: { name: true } } },
    orderBy: { awardedAt: "desc" },
  });
}
