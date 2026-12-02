import type { ApprovalStatus, ResourceScope, ResourceType } from "@prisma/client";

export const RESOURCE_TYPE_LABELS: Record<ResourceType, string> = {
  DOCUMENT: "Document",
  PRESENTATION: "Presentation",
  SPREADSHEET: "Spreadsheet",
  IMAGE: "Image",
  VIDEO: "Video",
  AUDIO: "Audio",
  LINK: "Link",
  EBOOK: "E-book",
  STUDY_GUIDE: "Study guide",
  WORKSHEET: "Worksheet",
  REFERENCE: "Reference",
  OTHER: "Other",
};

export const SCOPE_LABELS: Record<ResourceScope, string> = {
  PERSONAL: "My library",
  CLASSROOM: "Class",
  DEPARTMENT: "Department",
  INSTITUTION: "Institution",
};

export const APPROVAL_LABELS: Record<ApprovalStatus, string> = {
  DRAFT: "Draft",
  PENDING: "Pending approval",
  APPROVED: "Approved",
  REJECTED: "Changes requested",
};
