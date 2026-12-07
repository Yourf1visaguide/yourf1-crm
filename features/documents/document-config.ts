/**
 * Application documents: statuses and the starting document list per visa type. Client-safe
 * (no server imports). The live list is in the DB (Settings → Documents, Admin); the lists below
 * are only offered as "Load starting list" and can be changed freely afterwards.
 *
 * Owner's rules (2026-12-07):
 * - Documents are per visa type only (Study / Tourist), not per country.
 * - Nothing is "required": an application is never blocked. Items marked "Alert when missing" are
 *   chased every N days (Settings → General → Documents): Filing (high priority), Reception, Admin.
 * - Only Filing (and Admin) verifies. Only converted clients have a document checklist.
 */
import type { ApplicationDocumentStatus, ApplicationType } from "@/prisma/generated/prisma/enums";

export const DOCUMENT_STATUS: Record<ApplicationDocumentStatus, { label: string; variant: "neutral" | "warning" | "info" | "success" | "danger"; hint: string }> = {
  PENDING: { label: "Waiting", variant: "neutral", hint: "Not uploaded yet." },
  MISSING: { label: "Missing", variant: "danger", hint: "Chased: the student has not given it yet." },
  RECEIVED: { label: "To check", variant: "info", hint: "Uploaded. Filing needs to verify it." },
  VERIFIED: { label: "Verified", variant: "success", hint: "Checked by Filing." },
  NOT_REQUIRED: { label: "Not required", variant: "neutral", hint: "Not needed for this application." },
};

// Still to be collected: these are the ones alerts are about.
export const OUTSTANDING_DOCUMENT_STATUSES = ["PENDING", "MISSING"] as const satisfies readonly ApplicationDocumentStatus[];

// Applications that are finished (or already submitted): no more document alerts.
export const DOCUMENT_ALERT_STOP_STATUSES = ["SUBMITTED", "VISA_STAMPED", "CANCELLED", "DENIED"] as const;

export type StartingDocument = { key: string; name: string; description?: string; purpose?: string; alertWhenMissing: boolean };

/** Common lists used by Indian study-abroad / tourist visa consultancies. Admin adjusts per office. */
export const STARTING_DOCUMENTS: Record<ApplicationType, readonly StartingDocument[]> = {
  STUDY: [
    { key: "study.passport", name: "Passport", description: "All pages, including blank pages. Valid for at least 6 months.", alertWhenMissing: true },
    { key: "study.photo", name: "Passport-size photos", description: "White background, recent.", alertWhenMissing: false },
    { key: "study.tenth", name: "10th marksheet & certificate", alertWhenMissing: true },
    { key: "study.twelfth", name: "12th marksheet & certificate", alertWhenMissing: true },
    { key: "study.degree", name: "Bachelor's degree & transcripts", description: "Degree certificate, consolidated marksheet / all semester marksheets.", purpose: "Masters applications", alertWhenMissing: false },
    { key: "study.english-test", name: "English test score report", description: "IELTS / PTE / TOEFL / Duolingo.", alertWhenMissing: true },
    { key: "study.resume", name: "CV / resume", alertWhenMissing: false },
    { key: "study.sop", name: "Statement of purpose (SOP)", alertWhenMissing: false },
    { key: "study.lor", name: "Letters of recommendation (LOR)", description: "Academic or work references.", alertWhenMissing: false },
    { key: "study.experience", name: "Work experience letters", description: "Offer, relieving and salary slips, if the student has worked.", alertWhenMissing: false },
    { key: "study.offer-letter", name: "University offer letter", description: "Conditional or unconditional offer / CAS / I-20 / CoE.", alertWhenMissing: false },
    { key: "study.bank-statement", name: "Bank statements / proof of funds", description: "Statements of the student or sponsor as required by the country.", purpose: "Visa file", alertWhenMissing: true },
    { key: "study.sponsor-income", name: "Sponsor income proof (ITR)", description: "Income tax returns of the sponsor, last 3 years.", alertWhenMissing: false },
    { key: "study.loan-letter", name: "Education loan sanction letter", description: "Only if a loan is used.", alertWhenMissing: false },
    { key: "study.medical", name: "Medical examination report", alertWhenMissing: false },
    { key: "study.pcc", name: "Police clearance certificate (PCC)", alertWhenMissing: false },
  ],
  TOURIST: [
    { key: "tourist.passport", name: "Passport", description: "All pages, including blank pages. Valid for at least 6 months.", alertWhenMissing: true },
    { key: "tourist.photo", name: "Passport-size photos", description: "White background, recent.", alertWhenMissing: true },
    { key: "tourist.old-passports", name: "Old passports / previous visas", alertWhenMissing: false },
    { key: "tourist.bank-statement", name: "Bank statements (last 6 months)", description: "Stamped by the bank.", alertWhenMissing: true },
    { key: "tourist.itr", name: "Income tax returns (last 3 years)", alertWhenMissing: true },
    { key: "tourist.employment", name: "Employment letter / business proof", description: "Salary slips and leave letter, or business registration and GST.", alertWhenMissing: false },
    { key: "tourist.itinerary", name: "Travel itinerary", description: "Flight and hotel bookings or day-wise plan.", alertWhenMissing: false },
    { key: "tourist.invitation", name: "Invitation letter", description: "Only if visiting family or friends.", alertWhenMissing: false },
    { key: "tourist.insurance", name: "Travel insurance", alertWhenMissing: false },
    { key: "tourist.property", name: "Property documents", description: "Optional: shows ties to India.", alertWhenMissing: false },
  ],
};

/** Stable key for a new list item / "Other" document: "study.custom-4f9k2a". */
export function newDocumentKey(prefix: string) {
  const random = globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 10);
  return `${prefix}.${random}`;
}
