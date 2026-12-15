/**
 * Field descriptions for the profile sections. One list per section drives the read view, the edit
 * form and the payload sent to the API, so adding a field is one line here.
 * Client-safe.
 */
import {
  ApplicationType,
  ClientEducationLevel,
  ClientFamilyRelationship,
  ClientGender,
  ClientTestType,
  ClientVisaPurpose,
  Country,
  MaritalStatus,
} from "@/prisma/generated/prisma/enums";

import type { EditableSection } from "./schemas";
import type { ClientProfile } from "./types";

export type Option = { value: string; label: string };
export type FieldKind = "text" | "email" | "tel" | "date" | "number" | "decimal" | "textarea" | "select" | "switch";
export type FieldDef = {
  key: string; // dotted path for nested values ("currentAddress.city")
  label: string;
  kind: FieldKind;
  options?: Option[];
  span?: 1 | 2 | 3; // columns in a 3-column grid
  mono?: boolean; // codes / numbers
  showIf?: (values: Values) => boolean;
  placeholder?: string;
};
export type Values = Record<string, unknown>;

// ------------------------------------------------------------------------------ labels

const LABEL_OVERRIDES: Record<string, string> = {
  TENTH: "10th",
  TWELFTH: "12th",
  IELTS: "IELTS",
  TOEFL: "TOEFL",
  PTE: "PTE",
  GRE: "GRE",
  GMAT: "GMAT",
  SAT: "SAT",
  STUDY: "Study visa",
  TOURIST: "Tourist visa",
  PREFER_NOT_TO_SAY: "Prefer not to say",
  TELECALLERASSIGNED: "Telecaller",
  COUNSELORASSIGNED: "Counsellor",
  IVR: "IVR call",
  WALK_IN: "Walk-in",
  UNITED_STATES: "United States",
  UNITED_KINGDOM: "United Kingdom",
  NEW_ZEALAND: "New Zealand",
  UAE: "UAE",
  USA: "USA",
  UK: "UK",
};

/** "UNITED_ARAB_EMIRATES" -> "United Arab Emirates". */
export function enumLabel(value: string | null | undefined): string {
  if (!value) return "";
  if (LABEL_OVERRIDES[value]) return LABEL_OVERRIDES[value];
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const options = (values: Record<string, string>): Option[] => Object.values(values).map((value) => ({ value, label: enumLabel(value) }));
// India first: almost every client.
const COUNTRY_OPTIONS = [...options(Country)].sort((a, b) => (a.value === "INDIA" ? -1 : b.value === "INDIA" ? 1 : a.label.localeCompare(b.label)));

// ------------------------------------------------------------------------------ sections

const address = (prefix: string): FieldDef[] => [
  { key: `${prefix}.addressLine1`, label: "Address line 1", kind: "text", span: 2 },
  { key: `${prefix}.addressLine2`, label: "Address line 2", kind: "text" },
  { key: `${prefix}.city`, label: "City", kind: "text" },
  { key: `${prefix}.state`, label: "State", kind: "text" },
  { key: `${prefix}.postalCode`, label: "PIN / postal code", kind: "text", mono: true },
  { key: `${prefix}.country`, label: "Country", kind: "select", options: COUNTRY_OPTIONS },
];

export const PERSONAL_GROUPS: { title: string; fields: FieldDef[] }[] = [
  {
    title: "Identity & contact",
    fields: [
      { key: "givenName", label: "Given name", kind: "text" },
      { key: "middleName", label: "Middle name", kind: "text" },
      { key: "surname", label: "Surname", kind: "text" },
      { key: "phone", label: "Phone", kind: "tel", mono: true },
      { key: "alternatePhone", label: "Alternate phone", kind: "tel", mono: true },
      { key: "email", label: "Email", kind: "email" },
      { key: "communicationEmail", label: "Communication email", kind: "email" },
      { key: "dateOfBirth", label: "Date of birth", kind: "date" },
      { key: "gender", label: "Gender", kind: "select", options: options(ClientGender) },
      { key: "maritalStatus", label: "Marital status", kind: "select", options: options(MaritalStatus) },
      { key: "nationality", label: "Nationality", kind: "select", options: COUNTRY_OPTIONS },
      { key: "isPreviousVisaRefusal", label: "Previous visa refusal", kind: "switch" },
      { key: "previousVisaRefusalDetails", label: "Refusal details", kind: "textarea", span: 3, showIf: (values) => values.isPreviousVisaRefusal === true },
    ],
  },
  { title: "Current address", fields: address("currentAddress") },
  { title: "Permanent address", fields: address("permanentAddress") },
];

export const FAMILY_FIELDS: FieldDef[] = [
  { key: "relationship", label: "Relationship", kind: "select", options: options(ClientFamilyRelationship) },
  { key: "name", label: "Name", kind: "text" },
  { key: "phone", label: "Phone", kind: "tel", mono: true },
  { key: "email", label: "Email", kind: "email" },
  { key: "occupation", label: "Occupation", kind: "text" },
];

export const PLAN_FIELDS: FieldDef[] = [
  { key: "type", label: "Visa type", kind: "select", options: options(ApplicationType) },
  { key: "preferredCountry", label: "Preferred country", kind: "select", options: COUNTRY_OPTIONS },
  { key: "otherCountry", label: "Country name", kind: "text", showIf: (values) => values.preferredCountry === "OTHER" },
  { key: "preferredQualification", label: "Qualification", kind: "text" },
  { key: "preferredCourseType", label: "Course type", kind: "text" },
  { key: "preferredCourseName", label: "Course", kind: "text" },
  { key: "targetUniversity", label: "Target university", kind: "text", span: 2 },
];

export const EDUCATION_FIELDS: FieldDef[] = [
  { key: "level", label: "Level", kind: "select", options: options(ClientEducationLevel) },
  { key: "boardUniversity", label: "Board / university", kind: "text" },
  { key: "institutionName", label: "Institution", kind: "text" },
  { key: "qualification", label: "Qualification", kind: "text" },
  { key: "stream", label: "Stream", kind: "text" },
  { key: "percentage", label: "Percentage", kind: "decimal", mono: true },
  { key: "cgpa", label: "CGPA", kind: "decimal", mono: true },
  { key: "passingYear", label: "Passing year", kind: "number", mono: true },
];

export const TEST_FIELDS: FieldDef[] = [
  { key: "testType", label: "Test", kind: "select", options: options(ClientTestType) },
  { key: "testDate", label: "Test date", kind: "date" },
  { key: "overallScore", label: "Overall", kind: "decimal", mono: true },
  { key: "listening", label: "Listening", kind: "decimal", mono: true },
  { key: "reading", label: "Reading", kind: "decimal", mono: true },
  { key: "writing", label: "Writing", kind: "decimal", mono: true },
  { key: "speaking", label: "Speaking", kind: "decimal", mono: true },
];

export const WORK_FIELDS: FieldDef[] = [
  { key: "jobTitle", label: "Job title", kind: "text" },
  { key: "companyName", label: "Company", kind: "text" },
  { key: "currentlyWorking", label: "Currently working here", kind: "switch" },
  { key: "startDate", label: "From", kind: "date" },
  { key: "endDate", label: "To", kind: "date", showIf: (values) => values.currentlyWorking !== true },
];

const PURPOSE_OPTIONS = options(ClientVisaPurpose);

export const TRAVEL_FIELDS: FieldDef[] = [
  { key: "country", label: "Country", kind: "select", options: COUNTRY_OPTIONS },
  { key: "otherCountry", label: "Country name", kind: "text", showIf: (values) => values.country === "OTHER" },
  { key: "purpose", label: "Purpose", kind: "select", options: PURPOSE_OPTIONS },
  { key: "visaType", label: "Visa type", kind: "text", placeholder: "e.g. B1/B2, Schengen C" },
  { key: "fromDate", label: "Departure", kind: "date" },
  { key: "toDate", label: "Return", kind: "date" },
  { key: "notes", label: "Notes", kind: "textarea", span: 3 },
];

export const REFUSAL_FIELDS: FieldDef[] = [
  { key: "country", label: "Country", kind: "select", options: COUNTRY_OPTIONS },
  { key: "otherCountry", label: "Country name", kind: "text", showIf: (values) => values.country === "OTHER" },
  { key: "purpose", label: "Visa type", kind: "select", options: PURPOSE_OPTIONS },
  { key: "refusalYear", label: "Year", kind: "number", mono: true },
  { key: "reason", label: "Reason given", kind: "textarea", span: 3, placeholder: "e.g. 214(b), insufficient funds" },
];

/** "United States" or the typed name for "Other". */
export function countryName(row: Values): string {
  return row.country === "OTHER" ? String(row.otherCountry ?? "Other") : enumLabel(row.country as string);
}

export const IDENTITY_FIELDS: FieldDef[] = [
  { key: "passport.passportNumber", label: "Passport number", kind: "text", mono: true },
  { key: "passport.nationality", label: "Passport nationality", kind: "select", options: COUNTRY_OPTIONS },
  { key: "passport.issueDate", label: "Issue date", kind: "date" },
  { key: "passport.expiryDate", label: "Expiry date", kind: "date" },
  { key: "passport.issuePlace", label: "Place of issue", kind: "text" },
  { key: "passport.birthPlace", label: "Place of birth", kind: "text" },
  { key: "passport.previousPassportNumber", label: "Previous passport", kind: "text", mono: true },
  { key: "nationalId", label: "National ID", kind: "text", mono: true },
];

// ------------------------------------------------------------------------------ values

export function getPath(values: Values, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => (current && typeof current === "object" ? (current as Values)[key] : undefined), values);
}

export function setPath(values: Values, path: string, value: unknown): Values {
  const [head, ...rest] = path.split(".");
  if (rest.length === 0) return { ...values, [head]: value };
  const child = values[head] && typeof values[head] === "object" ? (values[head] as Values) : {};
  return { ...values, [head]: setPath(child, rest.join("."), value) };
}

/** Form value -> API value: "" becomes null, numbers become numbers. */
export function cleanValue(field: FieldDef, value: unknown): unknown {
  if (field.kind === "switch") return value === true;
  if (value === undefined || value === null) return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    if (field.kind === "number") return Number.isFinite(Number(text)) ? Number(text) : text;
    return text;
  }
  return value;
}

export function cleanObject(fields: FieldDef[], values: Values): Values {
  let out: Values = {};
  for (const field of fields) {
    const visible = !field.showIf || field.showIf(values);
    out = setPath(out, field.key, visible ? cleanValue(field, getPath(values, field.key)) : field.kind === "switch" ? false : null);
  }
  return out;
}

export function isEmptyObject(values: unknown): boolean {
  if (!values || typeof values !== "object") return values === null || values === undefined || values === "";
  return Object.values(values as Values).every((value) => isEmptyObject(value));
}

/** Display text for a value in the read view. */
export function displayValue(field: FieldDef, value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (field.kind === "switch") return value === true ? "Yes" : "No";
  if (field.kind === "select") return enumLabel(String(value));
  if (field.kind === "date" && typeof value === "string") {
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  if (field.kind === "decimal" && typeof value === "string") return value.replace(/\.00$/, "");
  return String(value);
}

/** The editable value of each section, from the loaded profile. */
export function sectionValues(profile: ClientProfile, section: EditableSection): Values {
  switch (section) {
    case "personal": {
      // Family has its own section.
      const personal: Values = { ...profile.personal };
      delete personal.family;
      return personal;
    }
    case "family":
      return { members: profile.personal.family };
    case "plan":
      return (profile.background.plan ?? { type: "STUDY" }) as unknown as Values;
    case "education":
      return { records: profile.background.education };
    case "tests":
      return { records: profile.background.tests };
    case "work":
      return { records: profile.background.work };
    case "travel":
      return { records: profile.background.travel };
    case "refusals":
      return { records: profile.background.refusals };
    case "identity":
      return (profile.identity ?? {}) as unknown as Values;
  }
}
