/**
 * Demonstration data for development.
 *
 * Everything created here is marked `isDemo = true` (users and institution)
 * and uses the reserved `.test` email domain, so seeded rows are clearly
 * separated from real institutional records. Remove them with:
 *   npm run db:purge-demo
 *
 * All demo accounts share the password: Demo12345!
 */
import { PrismaClient, type ClassRole, type InstitutionRole, type SubmissionStatus, type AttendanceStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

const db = new PrismaClient();
const PASSWORD = "Demo12345!";
const DOMAIN = "demo.klasio.test";

const code = (n = 7) => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  const b = randomBytes(n);
  return Array.from(b, (x) => a[x % a.length]).join("");
};
const token = () => randomBytes(24).toString("base64url");
const days = (n: number, hour = 9) => {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
};
// Deterministic pseudo-random so reseeding produces the same story
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

async function main() {
  const existing = await db.institution.findUnique({ where: { slug: "northfield-academy-demo" } });
  if (existing) {
    console.log("Demo data already present. Run `npm run db:purge-demo` first to reseed.");
    return;
  }
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  async function user(name: string, local: string, extra: { platformRole?: "SYSTEM_ADMIN" } = {}) {
    return db.user.create({
      data: {
        name,
        email: `${local}@${DOMAIN}`,
        passwordHash,
        emailVerifiedAt: new Date(),
        isDemo: true,
        platformRole: extra.platformRole ?? "USER",
        preferences: { create: {} },
        profile: { create: {} },
      },
    });
  }

  const sysadmin = await user("Platform Admin", "sysadmin", { platformRole: "SYSTEM_ADMIN" });

  const inst = await db.institution.create({
    data: {
      name: "Northfield Academy (demo)",
      slug: "northfield-academy-demo",
      type: "K12",
      country: "PH",
      timezone: "Asia/Manila",
      address: "123 Demo Avenue, Quezon City",
      email: `office@${DOMAIN}`,
      isDemo: true,
      settings: { gamification: true, leaderboards: false, aiStudentMode: "guided" },
    },
  });

  const admin = await user("Grace Navarro", "admin");
  const registrar = await user("Ramon Dela Cruz", "registrar");
  const teacher = await user("Ana Reyes", "teacher");
  const teacher2 = await user("Miguel Santos", "teacher2");
  const ta = await user("Lea Tan", "ta");
  const parent = await user("Carmen Garcia", "parent");
  const studentNames = [
    "Sofia Garcia", "Mateo Cruz", "Isabella Lim", "Gabriel Torres", "Chloe Mendoza",
    "Lucas Ramos", "Mia Villanueva", "Ethan Bautista", "Ava Fernandez", "Noah Aquino",
  ];
  const students: Awaited<ReturnType<typeof user>>[] = [];
  for (let i = 0; i < studentNames.length; i++) {
    students.push(await user(studentNames[i]!, i === 0 ? "student" : `student${i + 1}`));
  }

  const membership = (userId: string, role: InstitutionRole, extra: { externalId?: string; title?: string; departmentId?: string } = {}) =>
    db.institutionMembership.create({ data: { userId, institutionId: inst.id, role, ...extra } });

  const science = await db.department.create({ data: { institutionId: inst.id, name: "Science", code: "SCI" } });
  const math = await db.department.create({ data: { institutionId: inst.id, name: "Mathematics", code: "MATH" } });
  const english = await db.department.create({ data: { institutionId: inst.id, name: "English", code: "ENG" } });

  await membership(admin.id, "INSTITUTION_ADMIN", { title: "Principal" });
  await membership(registrar.id, "REGISTRAR", { title: "Registrar" });
  await membership(teacher.id, "TEACHER", { externalId: "T-1001", departmentId: science.id, title: "Science teacher" });
  await membership(teacher2.id, "TEACHER", { externalId: "T-1002", departmentId: math.id, title: "Mathematics teacher" });
  await membership(ta.id, "TEACHING_ASSISTANT", { departmentId: science.id });
  await membership(parent.id, "PARENT");
  for (let i = 0; i < students.length; i++) await membership(students[i]!.id, "STUDENT", { externalId: `S-2026-${String(i + 1).padStart(3, "0")}` });

  await db.guardianLink.create({ data: { institutionId: inst.id, guardianId: parent.id, studentId: students[0]!.id, relationship: "Mother" } });

  const year = await db.academicYear.create({
    data: { institutionId: inst.id, name: "2026–2027", startDate: days(-120), endDate: days(200), isCurrent: true },
  });
  const term1 = await db.term.create({ data: { institutionId: inst.id, academicYearId: year.id, name: "First semester", startDate: days(-120), endDate: days(40) } });
  await db.term.create({ data: { institutionId: inst.id, academicYearId: year.id, name: "Second semester", startDate: days(41), endDate: days(200) } });
  const program = await db.program.create({ data: { institutionId: inst.id, departmentId: science.id, name: "Senior high school — STEM", code: "SHS-STEM", level: "Senior high school" } });
  const section = await db.section.create({ data: { institutionId: inst.id, academicYearId: year.id, programId: program.id, name: "Grade 11 — Rizal", gradeLevel: "Grade 11", adviserId: teacher.id, capacity: 40 } });

  for (const s of students) {
    await db.enrollment.create({
      data: { institutionId: inst.id, studentId: s.id, academicYearId: year.id, programId: program.id, sectionId: section.id, status: "APPROVED", decidedById: registrar.id, decidedAt: days(-110) },
    });
  }
  const pending = await user("Daniel Reyes", "applicant");
  await membership(pending.id, "STUDENT", { externalId: "S-2026-011" });
  await db.enrollment.create({ data: { institutionId: inst.id, studentId: pending.id, academicYearId: year.id, programId: program.id, status: "PENDING", notes: "Transferee from another school" } });

  const bio = await db.subject.create({ data: { institutionId: inst.id, departmentId: science.id, code: "BIO11", name: "General Biology 1", units: 1 } });
  const calc = await db.subject.create({ data: { institutionId: inst.id, departmentId: math.id, code: "CALC11", name: "Pre-calculus", units: 1 } });
  await db.subject.create({ data: { institutionId: inst.id, departmentId: english.id, code: "ENG11", name: "Reading and Writing", units: 1 } });

  await db.gradingScale.create({
    data: {
      institutionId: inst.id,
      name: "DepEd descriptors",
      isDefault: true,
      bands: [
        { label: "Outstanding", min: 90 },
        { label: "Very satisfactory", min: 85 },
        { label: "Satisfactory", min: 80 },
        { label: "Fairly satisfactory", min: 75 },
        { label: "Did not meet expectations", min: 0 },
      ],
    },
  });

  // ── Classrooms ──────────────────────────────────────────────────────────
  async function classroom(name: string, owner: string, subjectId: string, color: string, sectionLabel: string, extraStaff: { id: string; role: ClassRole }[]) {
    const c = await db.classroom.create({
      data: {
        institutionId: inst.id,
        ownerId: owner,
        name,
        section: sectionLabel,
        subjectId,
        academicYearId: year.id,
        termId: term1.id,
        sectionId: section.id,
        coverColor: color,
        room: "Room 204",
        description: `${name} for Grade 11 STEM.`,
        joinCode: code(),
        inviteToken: token(),
        settings: { gradingMethod: "weighted" },
      },
    });
    await db.classroomMember.create({ data: { classroomId: c.id, userId: owner, role: "TEACHER" } });
    for (const s of extraStaff) await db.classroomMember.create({ data: { classroomId: c.id, userId: s.id, role: s.role } });
    for (const s of students) await db.classroomMember.create({ data: { classroomId: c.id, userId: s.id, role: "STUDENT", joinedAt: days(-100) } });
    return c;
  }

  const bioClass = await classroom("General Biology 1", teacher.id, bio.id, "green", "Grade 11 — Rizal", [{ id: ta.id, role: "TEACHING_ASSISTANT" }]);
  const calcClass = await classroom("Pre-calculus", teacher2.id, calc.id, "blue", "Grade 11 — Rizal", []);

  for (const c of [bioClass, calcClass]) {
    await db.gradeCategory.createMany({
      data: [
        { classroomId: c.id, name: "Written work", weight: 40, position: 0 },
        { classroomId: c.id, name: "Performance tasks", weight: 40, position: 1 },
        { classroomId: c.id, name: "Quarterly assessment", weight: 20, position: 2 },
      ],
    });
  }

  async function seedClasswork(c: typeof bioClass, ownerId: string, topics: string[], items: { title: string; topic: number; due: number; points: number; cat: string; instructions: string }[]) {
    const topicRows = [];
    for (let i = 0; i < topics.length; i++) topicRows.push(await db.topic.create({ data: { classroomId: c.id, name: topics[i]!, position: i } }));
    const cats = await db.gradeCategory.findMany({ where: { classroomId: c.id } });
    const created = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      const cw = await db.classwork.create({
        data: {
          classroomId: c.id,
          authorId: ownerId,
          topicId: topicRows[it.topic]!.id,
          type: "ASSIGNMENT",
          title: it.title,
          instructions: it.instructions,
          status: "PUBLISHED",
          publishedAt: days(it.due - 7),
          dueAt: days(it.due, 23),
          maxPoints: it.points,
          gradeCategoryId: cats.find((x) => x.name === it.cat)?.id,
          position: i,
        },
      });
      created.push(cw);
      await db.post.create({
        data: { classroomId: c.id, authorId: ownerId, type: "SYSTEM", body: `New assignment: ${it.title}`, classworkId: cw.id, status: "PUBLISHED", publishedAt: days(it.due - 7) },
      });
      // Submissions for past-due work. Student index 3 (Gabriel) struggles to
      // produce realistic early-intervention signals.
      if (it.due < 0) {
        for (let si = 0; si < students.length; si++) {
          const s = students[si]!;
          const struggling = si === 3;
          const skip = struggling ? rand() < 0.7 : rand() < 0.08;
          if (skip) {
            await db.submission.create({ data: { classworkId: cw.id, studentId: s.id, status: "MISSING" } });
            continue;
          }
          const late = rand() < 0.12;
          const base = struggling ? 0.55 : 0.72 + rand() * 0.26;
          const grade = Math.round(Math.min(1, base) * it.points);
          const submittedAt = new Date(cw.dueAt!.getTime() + (late ? 86400_000 : -86400_000 * (1 + rand() * 3)));
          const status: SubmissionStatus = "RETURNED";
          const sub = await db.submission.create({
            data: {
              classworkId: cw.id,
              studentId: s.id,
              status,
              submittedAt,
              isLate: late,
              grade,
              draftGrade: grade,
              gradedById: ownerId,
              gradedAt: new Date(submittedAt.getTime() + 86400_000),
              returnedAt: new Date(submittedAt.getTime() + 86400_000),
              feedback: grade / it.points > 0.85 ? "Clear and well-supported work." : "Good start — review the feedback on your reasoning.",
            },
          });
          await db.submissionVersion.create({
            data: { submissionId: sub.id, version: 1, submittedAt, isLate: late, textResponse: `My response to "${it.title}". ${s.name.split(" ")[0]}'s observations and analysis are written here.` },
          });
        }
      } else if (it.due < 4) {
        // Upcoming: a few students already turned in
        for (let si = 0; si < 4; si++) {
          const s = students[si + 4]!;
          const sub = await db.submission.create({ data: { classworkId: cw.id, studentId: s.id, status: "SUBMITTED", submittedAt: days(-1) } });
          await db.submissionVersion.create({ data: { submissionId: sub.id, version: 1, submittedAt: days(-1), textResponse: "Submitted early for review." } });
        }
      }
    }
    return { topics: topicRows, classwork: created };
  }

  const bioWork = await seedClasswork(bioClass, teacher.id, ["Cell biology", "Biomolecules", "Cellular respiration"], [
    { title: "Cell structure worksheet", topic: 0, due: -60, points: 20, cat: "Written work", instructions: "Label the organelles and describe the function of each." },
    { title: "Microscope lab report", topic: 0, due: -45, points: 50, cat: "Performance tasks", instructions: "Write a lab report following the template in the materials." },
    { title: "Membrane transport reflection", topic: 0, due: -30, points: 20, cat: "Written work", instructions: "Explain diffusion, osmosis and active transport with an everyday example." },
    { title: "Biomolecules concept map", topic: 1, due: -16, points: 30, cat: "Performance tasks", instructions: "Create a concept map connecting carbohydrates, lipids, proteins and nucleic acids." },
    { title: "Enzyme activity analysis", topic: 1, due: -5, points: 25, cat: "Written work", instructions: "Analyse the data set and explain the effect of temperature on enzyme activity." },
    { title: "Cellular respiration infographic", topic: 2, due: 3, points: 40, cat: "Performance tasks", instructions: "Design an infographic summarising glycolysis, the Krebs cycle and the electron transport chain." },
    { title: "ATP essay", topic: 2, due: 10, points: 30, cat: "Written work", instructions: "In 400–600 words, explain why ATP is called the energy currency of the cell." },
  ]);

  await seedClasswork(calcClass, teacher2.id, ["Conic sections", "Sequences and series"], [
    { title: "Circles and parabolas problem set", topic: 0, due: -40, points: 30, cat: "Written work", instructions: "Solve problems 1–15. Show your solutions." },
    { title: "Ellipse modelling task", topic: 0, due: -20, points: 40, cat: "Performance tasks", instructions: "Model a real elliptical object and derive its equation." },
    { title: "Arithmetic sequences quiz prep", topic: 1, due: -3, points: 20, cat: "Written work", instructions: "Complete the practice set before the quiz." },
    { title: "Series investigation", topic: 1, due: 6, points: 40, cat: "Performance tasks", instructions: "Investigate a geometric series that appears in finance." },
  ]);

  // Learning material
  await db.classwork.create({
    data: {
      classroomId: bioClass.id,
      authorId: teacher.id,
      topicId: bioWork.topics[2]!.id,
      type: "MATERIAL",
      title: "Cellular respiration reading guide",
      instructions: "Read pages 112–130 and use the guiding questions to take notes.",
      status: "PUBLISHED",
      publishedAt: days(-4),
      position: 20,
      attachments: { create: [{ kind: "VIDEO", title: "Cellular respiration overview", url: "https://www.youtube.com/watch?v=00jbG_cfGuQ" }] },
    },
  });

  // Quiz with auto-graded questions
  const quizCw = await db.classwork.create({
    data: {
      classroomId: bioClass.id,
      authorId: teacher.id,
      topicId: bioWork.topics[1]!.id,
      type: "QUIZ",
      title: "Biomolecules quiz",
      instructions: "You have 20 minutes. Questions are randomised.",
      status: "PUBLISHED",
      publishedAt: days(-2),
      dueAt: days(5, 23),
      maxPoints: 6,
      gradeCategoryId: (await db.gradeCategory.findFirst({ where: { classroomId: bioClass.id, name: "Quarterly assessment" } }))?.id,
      position: 21,
    },
  });
  const quiz = await db.quiz.create({ data: { classworkId: quizCw.id, durationMinutes: 20, attemptsAllowed: 2, shuffleQuestions: true, shuffleChoices: true, passingScore: 60 } });
  const q = (data: Omit<Parameters<typeof db.question.create>[0]["data"], "quizId" | "createdById">) =>
    db.question.create({ data: { ...data, quizId: quiz.id, createdById: teacher.id } as never });
  await q({ type: "MULTIPLE_CHOICE", prompt: "Which biomolecule is the main source of quick energy?", options: { choices: [{ id: "a", text: "Carbohydrates" }, { id: "b", text: "Nucleic acids" }, { id: "c", text: "Lipids" }, { id: "d", text: "Proteins" }] }, answer: { correct: "a" }, points: 1, position: 0, explanation: "Carbohydrates such as glucose are broken down quickly for ATP." });
  await q({ type: "TRUE_FALSE", prompt: "Enzymes are mostly made of proteins.", options: {}, answer: { correct: true }, points: 1, position: 1 });
  await q({ type: "MULTIPLE_SELECT", prompt: "Select all monomers.", options: { choices: [{ id: "a", text: "Glucose" }, { id: "b", text: "Amino acid" }, { id: "c", text: "Starch" }, { id: "d", text: "Nucleotide" }] }, answer: { correct: ["a", "b", "d"] }, points: 2, position: 2 });
  await q({ type: "FILL_BLANK", prompt: "DNA and RNA are examples of ____ acids.", options: {}, answer: { accepted: ["nucleic"] }, points: 1, position: 3 });
  await q({ type: "SHORT_ANSWER", prompt: "In one sentence, describe the role of lipids in cell membranes.", options: {}, answer: {}, points: 1, position: 4 });

  // Question bank
  const bank = await db.questionBank.create({ data: { institutionId: inst.id, ownerId: teacher.id, subjectId: bio.id, name: "Biology 11 — shared bank", visibility: "DEPARTMENT" } });
  const cat = await db.questionCategory.create({ data: { bankId: bank.id, name: "Cell biology" } });
  await db.question.create({ data: { bankId: bank.id, categoryId: cat.id, createdById: teacher.id, type: "MULTIPLE_CHOICE", prompt: "Which organelle is the site of aerobic respiration?", options: { choices: [{ id: "a", text: "Mitochondrion" }, { id: "b", text: "Ribosome" }, { id: "c", text: "Golgi apparatus" }] }, answer: { correct: "a" }, difficulty: "easy" } });
  await db.question.create({ data: { bankId: bank.id, categoryId: cat.id, createdById: teacher.id, type: "ORDERING", prompt: "Order the stages of cellular respiration.", options: { items: [{ id: "a", text: "Glycolysis" }, { id: "b", text: "Krebs cycle" }, { id: "c", text: "Electron transport chain" }] }, answer: { order: ["a", "b", "c"] }, difficulty: "medium" } });

  // Stream
  await db.post.create({ data: { classroomId: bioClass.id, authorId: teacher.id, body: "Welcome to General Biology 1! Please review the course outline in Classwork and bring your lab notebooks on Monday.", pinned: true, status: "PUBLISHED", publishedAt: days(-100) } });
  const post = await db.post.create({ data: { classroomId: bioClass.id, authorId: teacher.id, body: "Reminder: the cellular respiration infographic is due this week. Office hours are Thursday after class.", status: "PUBLISHED", publishedAt: days(-1, 15) } });
  await db.comment.create({ data: { postId: post.id, authorId: students[1]!.id, body: "Can we use digital tools for the infographic?" } });
  await db.comment.create({ data: { postId: post.id, authorId: teacher.id, body: "Yes — any tool works as long as you submit a PDF or image." } });
  await db.post.create({ data: { classroomId: bioClass.id, authorId: teacher.id, body: "Lab safety briefing will be posted next week.", status: "SCHEDULED", scheduledAt: days(2, 7) } });

  // Attendance: 15 past sessions
  for (let d = 15; d >= 1; d--) {
    const date = days(-d * 2, 8);
    const sess = await db.attendanceSession.create({ data: { classroomId: bioClass.id, createdById: teacher.id, date, title: "Regular class" } });
    for (let si = 0; si < students.length; si++) {
      const r = rand();
      const struggling = si === 3;
      const status: AttendanceStatus = struggling ? (r < 0.35 ? "ABSENT" : r < 0.5 ? "LATE" : "PRESENT") : r < 0.04 ? "ABSENT" : r < 0.1 ? "LATE" : r < 0.12 ? "EXCUSED" : "PRESENT";
      await db.attendanceRecord.create({ data: { sessionId: sess.id, studentId: students[si]!.id, status, markedById: teacher.id } });
    }
  }

  // Calendar
  await db.calendarEvent.create({ data: { institutionId: inst.id, ownerId: admin.id, type: "HOLIDAY", visibility: "INSTITUTION", title: "Foundation day", startsAt: days(9, 0), endsAt: days(9, 23), allDay: true } });
  await db.calendarEvent.create({ data: { institutionId: inst.id, ownerId: admin.id, type: "EVENT", visibility: "INSTITUTION", title: "Parent–teacher conference", startsAt: days(14, 13), endsAt: days(14, 17), location: "Main hall" } });
  await db.calendarEvent.create({ data: { institutionId: inst.id, classroomId: bioClass.id, ownerId: teacher.id, type: "EXAM", visibility: "CLASSROOM", title: "Biology midterm examination", startsAt: days(12, 9), endsAt: days(12, 11), location: "Room 204" } });
  for (let w = 0; w < 3; w++) {
    await db.calendarEvent.create({ data: { institutionId: inst.id, classroomId: bioClass.id, ownerId: teacher.id, type: "CLASS", visibility: "CLASSROOM", title: "General Biology 1", startsAt: days(w * 7 + 1, 8), endsAt: days(w * 7 + 1, 10), location: "Room 204" } });
  }

  // Messages
  const convo = await db.conversation.create({
    data: {
      institutionId: inst.id,
      type: "DIRECT",
      createdById: parent.id,
      lastMessageAt: days(-1, 18),
      participants: { create: [{ userId: parent.id, lastReadAt: days(-1, 18) }, { userId: teacher.id }] },
    },
  });
  await db.message.create({ data: { conversationId: convo.id, senderId: parent.id, body: "Good evening, Ms. Reyes. Sofia mentioned the lab report — is there a rubric she can follow?", createdAt: days(-1, 18) } });

  // Resources
  await db.resource.create({ data: { institutionId: inst.id, ownerId: teacher.id, scope: "DEPARTMENT", departmentId: science.id, type: "LINK", title: "Interactive cell explorer", url: "https://learn.genetics.utah.edu/content/cells/", tags: ["cells", "interactive"], category: "Biology", approvalStatus: "APPROVED", description: "An interactive tour of animal and plant cells." } });
  await db.resource.create({ data: { institutionId: inst.id, ownerId: teacher.id, scope: "INSTITUTION", type: "STUDY_GUIDE", title: "How to write a lab report", url: "https://writingcenter.unc.edu/tips-and-tools/scientific-reports/", tags: ["writing", "lab"], category: "Study skills", approvalStatus: "PENDING", description: "Submitted for the institution library." } });

  // Achievements
  const badges = [
    { code: "first_submission", name: "First steps", description: "Turned in your first assignment.", icon: "footprints", rule: { type: "submissions", count: 1 } },
    { code: "on_time_5", name: "Right on time", description: "Turned in five assignments before the deadline.", icon: "clock", rule: { type: "on_time", count: 5 } },
    { code: "streak_7", name: "Week-long streak", description: "Learned something on seven days in a row.", icon: "flame", rule: { type: "streak", days: 7 } },
    { code: "perfect_attendance", name: "Always there", description: "Present for ten sessions in a row.", icon: "calendar-check", rule: { type: "attendance_streak", count: 10 } },
    { code: "helper", name: "Helpful classmate", description: "Recognised by a teacher for helping others.", icon: "heart-handshake", rule: null },
  ];
  for (const b of badges) await db.achievement.create({ data: { institutionId: inst.id, ...b, rule: b.rule ?? undefined } });

  // Automation
  await db.automationRule.create({ data: { institutionId: inst.id, name: "Remind students 24 hours before deadlines", trigger: "deadline_reminder", config: { hoursBefore: 24 }, createdById: admin.id } });
  await db.automationRule.create({ data: { institutionId: inst.id, name: "Weekly intervention scan", trigger: "intervention_scan", config: {}, createdById: admin.id } });

  await db.institutionAnnouncement.create({ data: { institutionId: inst.id, authorId: admin.id, title: "Second semester enrollment opens soon", body: "Enrollment for the second semester opens in three weeks. Families will receive instructions by email.", audience: "ALL" } });

  console.log("Seeded demo institution:", inst.name);
  console.log(`All demo accounts use the password ${PASSWORD}:`);
  for (const u of [sysadmin, admin, registrar, teacher, teacher2, ta, parent, students[0]!]) console.log("  ", u.email, "—", u.name);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
