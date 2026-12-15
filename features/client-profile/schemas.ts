import { z } from "zod";

import {
  ApplicationType,
  ClientEducationLevel,
  ClientFamilyRelationship,
  ClientGender,
  ClientTestType,
  ClientVisaPurpose,
  Country,
  LeadAssignmentType,
  LeadSource,
  MaritalStatus,
} from "@/prisma/generated/prisma/enums";
import { optionalPersonName, optionalPlainText, personName } from "@/lib/validation/text";

/**
 * Input rules for profile sections (shared by the forms and the API). Each section is saved on
 * its own; `version` is the value the page loaded, so a save over someone else's newer change is
 * refused instead of silently overwriting it.
 */

const text = (max: number) => optionalPlainText(max).nullable();
const email = z.string().trim().email("Enter a valid email address").max(200).nullable().optional().or(z.literal(""));
const phone = z
  .string()
  .trim()
  .max(20)
  .regex(/^[+0-9()\-\s]*$/, "Enter a valid phone number")
  .nullable()
  .optional();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").nullable().optional().or(z.literal(""));
const score = (max: number) => z.string().trim().regex(/^\d{0,4}(\.\d{1,2})?$/, "Enter a number").refine((value) => value === "" || Number(value) <= max, `At most ${max}`).nullable().optional();
const id = z.string().trim().min(1).max(64).optional();

const address = z
  .object({
    addressLine1: text(250),
    addressLine2: text(250),
    city: text(100),
    state: text(100),
    postalCode: text(20),
    country: z.enum(Country).nullable().optional(),
  })
  .strict();

export const personalSectionSchema = z
  .object({
    givenName: personName(100, "Given name is required"),
    middleName: optionalPersonName(100).nullable(),
    surname: optionalPersonName(100).nullable(),
    email,
    communicationEmail: email,
    phone,
    alternatePhone: phone,
    dateOfBirth: date,
    gender: z.enum(ClientGender).nullable().optional(),
    maritalStatus: z.enum(MaritalStatus).nullable().optional(),
    nationality: z.enum(Country).nullable().optional(),
    isPreviousVisaRefusal: z.boolean(),
    previousVisaRefusalDetails: z.string().trim().max(1000).nullable().optional(),
    currentAddress: address.nullable(),
    permanentAddress: address.nullable(),
  })
  .strict();

export const familySectionSchema = z
  .object({
    members: z
      .array(
        z
          .object({
            id,
            relationship: z.enum(ClientFamilyRelationship),
            name: personName(120),
            phone,
            email,
            occupation: text(120),
          })
          .strict(),
      )
      .max(12),
  })
  .strict();

export const planSectionSchema = z
  .object({
    leadId: z.string().trim().min(1),
    type: z.enum(ApplicationType),
    preferredCountry: z.enum(Country).nullable().optional(),
    otherCountry: text(100),
    preferredCourseType: text(120),
    preferredCourseName: text(200),
    preferredQualification: text(120),
    targetUniversity: text(200),
  })
  .strict()
  .refine((data) => data.preferredCountry !== "OTHER" || Boolean(data.otherCountry), { message: "Please enter the country name.", path: ["otherCountry"] });

export const educationSectionSchema = z
  .object({
    records: z
      .array(
        z
          .object({
            id,
            level: z.enum(ClientEducationLevel),
            institutionName: text(200),
            boardUniversity: text(200),
            qualification: text(120),
            stream: text(120),
            percentage: score(100),
            cgpa: score(10),
            passingYear: z.number().int().min(1950).max(2100).nullable().optional(),
          })
          .strict(),
      )
      .max(12),
  })
  .strict();

export const testsSectionSchema = z
  .object({
    records: z
      .array(
        z
          .object({
            id,
            testType: z.enum(ClientTestType),
            testDate: date,
            overallScore: score(400),
            listening: score(100),
            reading: score(100),
            writing: score(100),
            speaking: score(100),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();

export const workSectionSchema = z
  .object({
    records: z
      .array(
        z
          .object({
            id,
            companyName: z.string().trim().min(1, "Company is required").max(200).refine((value) => !/[<>]/.test(value), "The characters < and > are not allowed."),
            jobTitle: z.string().trim().min(1, "Job title is required").max(120).refine((value) => !/[<>]/.test(value), "The characters < and > are not allowed."),
            currentlyWorking: z.boolean(),
            startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
            endDate: date,
          })
          .strict(),
      )
      .max(12),
  })
  .strict();

const otherCountryRule = { message: "Please enter the country name.", path: ["otherCountry"] };

export const travelSectionSchema = z
  .object({
    records: z
      .array(
        z
          .object({
            id,
            country: z.enum(Country),
            otherCountry: text(100),
            purpose: z.enum(ClientVisaPurpose),
            visaType: text(60),
            fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date of travel"),
            toDate: date,
            notes: text(500),
          })
          .strict()
          .refine((row) => row.country !== "OTHER" || Boolean(row.otherCountry), otherCountryRule)
          .refine((row) => !row.toDate || row.toDate >= row.fromDate, { message: "Return must be after departure.", path: ["toDate"] }),
      )
      .max(30),
  })
  .strict();

export const refusalsSectionSchema = z
  .object({
    records: z
      .array(
        z
          .object({
            id,
            country: z.enum(Country),
            otherCountry: text(100),
            purpose: z.enum(ClientVisaPurpose),
            refusalYear: z.number({ error: "Enter the year" }).int().min(1950, "Enter a valid year").max(2100, "Enter a valid year"),
            reason: text(500),
          })
          .strict()
          .refine((row) => row.country !== "OTHER" || Boolean(row.otherCountry), otherCountryRule)
          .refine((row) => row.refusalYear <= new Date().getFullYear(), { message: "The year cannot be in the future.", path: ["refusalYear"] }),
      )
      .max(20),
  })
  .strict();

export const identitySectionSchema = z
  .object({
    nationalId: z.string().trim().max(30).regex(/^[A-Za-z0-9 -]*$/, "Letters, digits, space and - only").nullable().optional(),
    passport: z
      .object({
        passportNumber: z.string().trim().max(20).regex(/^[A-Za-z0-9]*$/, "Letters and digits only").nullable().optional(),
        nationality: z.enum(Country).nullable().optional(),
        issueDate: date,
        issuePlace: text(120),
        expiryDate: date,
        birthPlace: text(120),
        previousPassportNumber: z.string().trim().max(20).regex(/^[A-Za-z0-9]*$/, "Letters and digits only").nullable().optional(),
      })
      .strict()
      .nullable(),
  })
  .strict();

export const SECTION_SCHEMAS = {
  personal: personalSectionSchema,
  family: familySectionSchema,
  plan: planSectionSchema,
  education: educationSectionSchema,
  tests: testsSectionSchema,
  work: workSectionSchema,
  travel: travelSectionSchema,
  refusals: refusalsSectionSchema,
  identity: identitySectionSchema,
} as const;

export type EditableSection = keyof typeof SECTION_SCHEMAS;
export const EDITABLE_SECTIONS = Object.keys(SECTION_SCHEMAS) as EditableSection[];

export function isEditableSection(value: string): value is EditableSection {
  return value in SECTION_SCHEMAS;
}

export const sectionSaveSchema = z.object({ version: z.string().trim().min(1).max(80), data: z.unknown() });

// ---------------------------------------------------------------------------------- notes

export const NOTE_MAX = 4000;

export const createNoteSchema = z
  .object({
    leadId: z.string().trim().min(1).nullable().optional(),
    body: z.string().trim().min(1, "Write something first").max(NOTE_MAX),
    followUp: z
      .object({
        assigneeId: z.string().trim().min(1),
        dueAt: z.iso.datetime({ offset: true }),
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();

export const updateNoteSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("complete_follow_up") }).strict(),
  z.object({ type: z.literal("reopen_follow_up") }).strict(),
  z.object({ type: z.literal("hide") }).strict(),
]);

/** "@asha.k" handles in a note (usernames: a-z 0-9 _ .). */
export function mentionedUsernames(body: string): string[] {
  const names = new Set<string>();
  for (const match of body.matchAll(/(^|[^A-Za-z0-9_.@])@([a-z0-9_.]{3,30})/gi)) {
    names.add(match[2].toLowerCase().replace(/\.+$/, ""));
  }
  return [...names];
}

// ---------------------------------------------------------------------------------- new lead

export const newLeadSchema = z
  .object({
    source: z.enum(LeadSource),
    applicationType: z.enum(ApplicationType),
    preferredCountry: z.enum(Country).nullable().optional(),
    assignmentType: z.enum(LeadAssignmentType),
    assignedToId: z.string().trim().min(1, "Choose who works on this lead"),
    reason: z.string().trim().min(3, "Say briefly why the client is back").max(500),
  })
  .strict();

export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type NewLeadInput = z.infer<typeof newLeadSchema>;
