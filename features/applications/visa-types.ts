import type { ApplicationCredentialType, ApplicationType } from "@/prisma/generated/prisma/enums";

/**
 * Study and Tourist are separate processes. Everything that differs by visa type is decided here,
 * so the two never mix and a new visa type later (e.g. work) is one new entry.
 * Client-safe (no server imports).
 */

export const CREDENTIAL_KIND_LABEL: Record<ApplicationCredentialType, string> = {
  STUDENT_EMAIL: "Student email",
  UNIVERSITY_PORTAL: "University portal",
  VFS: "VFS Global",
  VISA_FORM: "Visa application form",
  CGI: "CGI (USA visa appointments)",
  DS160: "DS-160 (USA visa form)",
  OTHER: "Other",
};

export type VisaTypeConfig = {
  label: string;
  short: string;
  // Credential kinds offered in the "Add credential" list, in this order. "Other" is always last.
  credentialKinds: readonly ApplicationCredentialType[];
};

export const VISA_TYPES: Record<ApplicationType, VisaTypeConfig> = {
  STUDY: {
    label: "Study visa",
    short: "Study",
    credentialKinds: ["STUDENT_EMAIL", "UNIVERSITY_PORTAL", "VFS", "VISA_FORM", "CGI", "DS160", "OTHER"],
  },
  TOURIST: {
    label: "Tourist visa",
    short: "Tourist",
    credentialKinds: ["VFS", "VISA_FORM", "CGI", "DS160", "OTHER"],
  },
};

export function visaType(type: string | null | undefined): VisaTypeConfig | null {
  return type && type in VISA_TYPES ? VISA_TYPES[type as ApplicationType] : null;
}

/** Name shown for a credential: its kind, or the typed name for "Other" (and a label, if given). */
export function credentialTitle(kind: ApplicationCredentialType, label: string) {
  if (kind === "OTHER") return label || "Other account";
  return label ? `${CREDENTIAL_KIND_LABEL[kind]} · ${label}` : CREDENTIAL_KIND_LABEL[kind];
}
