import type { NotificationCategory } from "@prisma/client";

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  ASSIGNMENT: "Assignments",
  GRADE: "Grades",
  ANNOUNCEMENT: "Announcements",
  MESSAGE: "Messages",
  ATTENDANCE: "Attendance",
  EXAM: "Examinations",
  CALENDAR: "Calendar",
  ADMIN: "Administrative",
  INTERVENTION: "Student support",
  SYSTEM: "System",
};

export const CATEGORY_DESCRIPTIONS: Record<NotificationCategory, string> = {
  ASSIGNMENT: "New classwork, due-date reminders and returned work",
  GRADE: "Grades and feedback released to you",
  ANNOUNCEMENT: "Class announcements, comments, mentions and invitations",
  MESSAGE: "New direct and group messages",
  ATTENDANCE: "Attendance updates and absence alerts",
  EXAM: "Quizzes and examinations",
  CALENDAR: "Events and schedule changes",
  ADMIN: "Account, enrollment and class membership changes",
  INTERVENTION: "Early-support alerts for students you work with",
  SYSTEM: "Platform notices",
};
