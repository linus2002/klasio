export const TRIGGER_INFO: Record<string, { label: string; description: string; fields: { name: string; label: string; min: number; max: number; default: number; suffix: string }[] }> = {
  deadline_reminder: {
    label: "Deadline reminder",
    description: "Reminds students who haven't turned in work shortly before it's due. Each student is reminded once per assignment.",
    fields: [{ name: "hoursBefore", label: "Remind this many hours before the deadline", min: 1, max: 168, default: 24, suffix: "hours" }],
  },
  attendance_threshold: {
    label: "Attendance threshold",
    description: "Notifies teachers — and guardians when your policy allows — when a student's absences in a class reach the threshold (and each multiple of it).",
    fields: [{ name: "absences", label: "Absences in a class", min: 1, max: 60, default: 3, suffix: "absences" }],
  },
  ungraded_reminder: {
    label: "Grading reminder",
    description: "Reminds teachers about submissions waiting for a grade longer than the set number of days (at most once a day per class).",
    fields: [{ name: "days", label: "Waiting longer than", min: 1, max: 60, default: 3, suffix: "days" }],
  },
  weekly_summary: {
    label: "Weekly class summary",
    description: "Sends each class's teachers a weekly digest: work turned in, missing work and attendance. Runs at most once every 7 days.",
    fields: [],
  },
  intervention_scan: {
    label: "Early-intervention scan",
    description: "Looks for missing work, absences, declining grades and reduced participation, and asks teachers to review. Signals never label students.",
    fields: [{ name: "intervalHours", label: "Run every", min: 1, max: 168, default: 24, suffix: "hours" }],
  },
  publish_scheduled: {
    label: "Publish scheduled posts and work",
    description: "Publishes announcements and classwork whose scheduled time has arrived. Scheduled items also publish when someone opens the class.",
    fields: [],
  },
};
