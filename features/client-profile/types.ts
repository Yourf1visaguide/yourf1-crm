import type { ProfileRules } from "./rules";

/**
 * What the profile API sends to the page. Sections the viewer may not see are null (the data is
 * never sent). Dates are ISO strings; decimals are strings (exact values, no rounding).
 */
export type ProfilePerson = { id: string; name: string; username: string | null; email: string };

export type ProfileLead = {
  id: string;
  leadCode: string;
  status: string;
  source: string;
  createdAt: string;
  previousLeadId: string | null;
  telecaller: ProfilePerson | null;
  counsellor: ProfilePerson | null;
  application: { id: string; status: string; type: string; teachingEnrollment?: { id: string; status: string } | null } | null;
  // Open call back the telecaller promised (null = none).
  callbackAt: string | null;
};

export type ProfileAddress = {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
};

export type ProfileFamilyMember = {
  id: string;
  relationship: string;
  name: string;
  phone: string | null;
  email: string | null;
  occupation: string | null;
};

export type ProfilePersonal = {
  givenName: string | null;
  middleName: string | null;
  surname: string | null;
  email: string | null;
  communicationEmail: string | null;
  phone: string | null;
  alternatePhone: string | null;
  whatsappPhone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  maritalStatus: string | null;
  nationality: string | null;
  isPreviousVisaRefusal: boolean;
  previousVisaRefusalDetails: string | null;
  currentAddress: ProfileAddress | null;
  permanentAddress: ProfileAddress | null;
  family: ProfileFamilyMember[];
};

export type ProfileEducation = {
  id: string;
  level: string;
  institutionName: string | null;
  boardUniversity: string | null;
  qualification: string | null;
  stream: string | null;
  percentage: string | null;
  cgpa: string | null;
  passingYear: number | null;
};

export type ProfileTest = {
  id: string;
  testType: string;
  testDate: string | null;
  overallScore: string | null;
  listening: string | null;
  reading: string | null;
  writing: string | null;
  speaking: string | null;
};

export type ProfileWork = {
  id: string;
  companyName: string;
  jobTitle: string;
  currentlyWorking: boolean;
  startDate: string;
  endDate: string | null;
};

// Earlier trips abroad and visa refusals (Background).
export type ProfileTravel = {
  id: string;
  country: string;
  otherCountry: string | null;
  purpose: string;
  visaType: string | null;
  fromDate: string;
  toDate: string | null;
  notes: string | null;
};

export type ProfileRefusal = {
  id: string;
  country: string;
  otherCountry: string | null;
  purpose: string;
  refusalYear: number;
  reason: string | null;
};

// Visa type / study plan of the selected lead's application.
export type ProfilePlan = {
  applicationId: string;
  type: string;
  preferredCountry: string | null;
  otherCountry: string | null;
  preferredCourseType: string | null;
  preferredCourseName: string | null;
  preferredQualification: string | null;
  targetUniversity: string | null;
};

export type ProfileBackground = {
  plan: ProfilePlan | null;
  education: ProfileEducation[];
  tests: ProfileTest[];
  work: ProfileWork[];
  travel: ProfileTravel[];
  refusals: ProfileRefusal[];
};

export type ProfileIdentity = {
  nationalId: string | null;
  passport: {
    passportNumber: string | null;
    nationality: string | null;
    issueDate: string | null;
    issuePlace: string | null;
    expiryDate: string | null;
    birthPlace: string | null;
    previousPassportNumber: string | null;
  } | null;
};

export type ProfileNextAction = { kind: "visit" | "follow_up" | "callback"; at: string; label: string; overdue: boolean } | null;

export type ClientProfile = {
  client: { id: string; clientCode: string; fullName: string; branchId: string | null; branchName: string | null; createdAt: string };
  leads: ProfileLead[]; // visible to this person, newest first
  selectedLeadId: string;
  rules: ProfileRules;
  newLeadBlockedReason: string | null;
  personal: ProfilePersonal;
  background: ProfileBackground;
  identity: ProfileIdentity | null; // null = not allowed
  nextAction: ProfileNextAction;
  // Profile completeness (0-100) and what is missing, for the header meter.
  completeness: { percent: number; missing: string[] };
};
