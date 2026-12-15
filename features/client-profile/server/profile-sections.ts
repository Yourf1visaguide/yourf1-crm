import "server-only";

import { createHash } from "node:crypto";

import { Prisma } from "@/prisma/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import type { Permission } from "@/lib/auth/permissions";
import { normalizePhone } from "@/lib/phone/normalize-phone";
import { prisma } from "@/lib/prisma";
import { generateRecordCode } from "@/lib/record-code";

import type { ProfileRules } from "../rules";
import { SECTION_SCHEMAS, sectionSaveSchema, type EditableSection } from "../schemas";
import { assertProfileWritable, requireProfileAccess } from "./profile-access";

type Tx = Prisma.TransactionClient;
type Snapshot = Record<string, unknown>;

const SECTION_PERMISSION: Record<EditableSection, Permission> = {
  personal: "CLIENT_PERSONAL_UPDATE",
  family: "CLIENT_PERSONAL_UPDATE",
  plan: "CLIENT_BACKGROUND_UPDATE",
  education: "CLIENT_BACKGROUND_UPDATE",
  tests: "CLIENT_BACKGROUND_UPDATE",
  work: "CLIENT_BACKGROUND_UPDATE",
  travel: "CLIENT_BACKGROUND_UPDATE",
  refusals: "CLIENT_BACKGROUND_UPDATE",
  identity: "CLIENT_IDENTITY_UPDATE",
};

export const SECTION_LABEL: Record<EditableSection, string> = {
  personal: "personal details",
  family: "family",
  plan: "visa type & study plan",
  education: "education",
  tests: "English tests",
  work: "work experience",
  travel: "travel history",
  refusals: "visa refusals",
  identity: "passport & ID",
};

// Shown masked in the audit (last 2 characters only).
const MASKED_FIELDS = new Set(["phone", "alternatePhone", "nationalId", "passportNumber", "previousPassportNumber"]);

const day = (value: Date | null | undefined) => (value ? value.toISOString().slice(0, 10) : null);
const num = (value: { toString(): string } | null | undefined) => (value === null || value === undefined ? null : value.toString());
const blank = (value: string | null | undefined) => {
  const text = value?.trim();
  return text ? text : null;
};
const toDate = (value: string | null | undefined) => (value ? new Date(`${value}T00:00:00.000Z`) : null);
const toDecimal = (value: string | null | undefined) => (value ? new Prisma.Decimal(value) : null);

// ------------------------------------------------------------------------------ snapshots

/** The section exactly as stored, in a stable shape: used for the version and the before/after audit. */
async function snapshot(tx: Tx, clientId: string, section: EditableSection, leadId?: string | null): Promise<Snapshot> {
  switch (section) {
    case "personal": {
      const client = await tx.client.findUniqueOrThrow({
        where: { id: clientId },
        select: {
          givenName: true,
          middleName: true,
          surname: true,
          email: true,
          communicationEmail: true,
          phone: true,
          alternatePhone: true,
          dateOfBirth: true,
          gender: true,
          maritalStatus: true,
          nationality: true,
          isPreviousVisaRefusal: true,
          previousVisaRefusalDetails: true,
          addresses: { select: { type: true, addressLine1: true, addressLine2: true, city: true, state: true, postalCode: true, country: true } },
        },
      });
      const { addresses, dateOfBirth, ...rest } = client;
      const addr = (type: "CURRENT" | "PERMANENT") => {
        const row = addresses.find((item) => item.type === type);
        return row ? { addressLine1: row.addressLine1, addressLine2: row.addressLine2, city: row.city, state: row.state, postalCode: row.postalCode, country: row.country } : null;
      };
      return { ...rest, dateOfBirth: day(dateOfBirth), currentAddress: addr("CURRENT"), permanentAddress: addr("PERMANENT") };
    }
    case "family": {
      const members = await tx.clientFamilyMember.findMany({
        where: { clientId },
        orderBy: { createdAt: "asc" },
        select: { id: true, relationship: true, name: true, phone: true, email: true, occupation: true },
      });
      return { members };
    }
    case "plan": {
      const application = leadId
        ? await tx.application.findUnique({
            where: { originatingLeadId: leadId },
            select: { id: true, type: true, preferredCountry: true, otherCountry: true, preferredCourseType: true, preferredCourseName: true, preferredQualification: true, targetUniversity: true },
          })
        : null;
      return { application };
    }
    case "education": {
      const rows = await tx.clientEducation.findMany({ where: { clientId }, orderBy: { createdAt: "asc" } });
      return {
        records: rows.map((row) => ({
          id: row.id,
          level: row.level,
          institutionName: row.institutionName,
          boardUniversity: row.boardUniversity,
          qualification: row.qualification,
          stream: row.stream,
          percentage: num(row.percentage),
          cgpa: num(row.cgpa),
          passingYear: row.passingYear,
        })),
      };
    }
    case "tests": {
      const rows = await tx.clientTest.findMany({ where: { clientId }, orderBy: { createdAt: "asc" } });
      return {
        records: rows.map((row) => ({
          id: row.id,
          testType: row.testType,
          testDate: day(row.testDate),
          overallScore: num(row.overallScore),
          listening: num(row.listening),
          reading: num(row.reading),
          writing: num(row.writing),
          speaking: num(row.speaking),
        })),
      };
    }
    case "work": {
      const rows = await tx.clientWorkExperience.findMany({ where: { clientId }, orderBy: { createdAt: "asc" } });
      return {
        records: rows.map((row) => ({
          id: row.id,
          companyName: row.companyName,
          jobTitle: row.jobTitle,
          currentlyWorking: row.currentlyWorking,
          startDate: day(row.startDate),
          endDate: day(row.endDate),
        })),
      };
    }
    case "travel": {
      const rows = await tx.clientTravelHistory.findMany({ where: { clientId }, orderBy: { createdAt: "asc" } });
      return {
        records: rows.map((row) => ({
          id: row.id,
          country: row.country,
          otherCountry: row.otherCountry,
          purpose: row.purpose,
          visaType: row.visaType,
          fromDate: day(row.fromDate),
          toDate: day(row.toDate),
          notes: row.notes,
        })),
      };
    }
    case "refusals": {
      const rows = await tx.clientVisaRefusal.findMany({ where: { clientId }, orderBy: { createdAt: "asc" } });
      return {
        records: rows.map((row) => ({ id: row.id, country: row.country, otherCountry: row.otherCountry, purpose: row.purpose, refusalYear: row.refusalYear, reason: row.reason })),
      };
    }
    case "identity": {
      const client = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { nationalId: true, passport: true } });
      const passport = client.passport;
      return {
        nationalId: client.nationalId,
        passport: passport
          ? {
              passportNumber: passport.passportNumber,
              nationality: passport.nationality,
              issueDate: day(passport.issueDate),
              issuePlace: passport.issuePlace,
              expiryDate: day(passport.expiryDate),
              birthPlace: passport.birthPlace,
              previousPassportNumber: passport.previousPassportNumber,
            }
          : null,
      };
    }
  }
}

export function versionOf(value: Snapshot) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);
}

/** Versions of the sections this person may edit (sent with the profile; returned on save). */
export async function sectionVersions(clientId: string, leadId: string, rules: ProfileRules): Promise<Partial<Record<EditableSection, string>>> {
  const sections: EditableSection[] = [];
  if (rules.sections.personal.edit) sections.push("personal", "family");
  if (rules.sections.background.edit) sections.push("plan", "education", "tests", "work", "travel", "refusals");
  if (rules.sections.identity.edit) sections.push("identity");
  const entries = await Promise.all(sections.map(async (section) => [section, versionOf(await snapshot(prisma, clientId, section, leadId))] as const));
  return Object.fromEntries(entries);
}

// ------------------------------------------------------------------------------ diff (audit)

function flatten(value: unknown, prefix = "", out: Record<string, unknown> = {}) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, item] of Object.entries(value)) flatten(item, prefix ? `${prefix}.${key}` : key, out);
  } else {
    out[prefix] = value ?? null;
  }
  return out;
}

function mask(key: string, value: unknown) {
  const field = key.split(".").at(-1) ?? key;
  if (!MASKED_FIELDS.has(field) || typeof value !== "string" || !value) return value;
  return `••••${value.slice(-2)}`;
}

function describeRecord(section: EditableSection, row: Record<string, unknown>) {
  const parts =
    section === "education"
      ? [row.level, row.boardUniversity ?? row.institutionName, row.percentage ? `${row.percentage}%` : row.cgpa ? `CGPA ${row.cgpa}` : null, row.passingYear]
      : section === "tests"
        ? [row.testType, row.overallScore ? `overall ${row.overallScore}` : null, row.testDate]
        : section === "work"
          ? [row.jobTitle, row.companyName, row.startDate]
          : section === "travel"
            ? [row.country === "OTHER" ? row.otherCountry : row.country, row.purpose, row.fromDate]
            : section === "refusals"
              ? [row.country === "OTHER" ? row.otherCountry : row.country, row.purpose, row.refusalYear]
              : [row.relationship, row.name];
  return parts.filter((part) => part !== null && part !== undefined && part !== "").join(" · ");
}

/** { field: { from, to } } for changed values; list items by their description. */
function diff(section: EditableSection, before: Snapshot, after: Snapshot) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  const listKey = section === "family" ? "members" : (["education", "tests", "work", "travel", "refusals"] as EditableSection[]).includes(section) ? "records" : null;

  if (listKey) {
    const old = new Map(((before[listKey] as Record<string, unknown>[]) ?? []).map((row) => [row.id as string, row]));
    const now = new Map(((after[listKey] as Record<string, unknown>[]) ?? []).map((row) => [row.id as string, row]));
    for (const [rowId, row] of now) {
      const previous = old.get(rowId);
      const label = describeRecord(section, row);
      if (!previous) changes[`Added: ${label}`] = { from: null, to: label };
      else if (JSON.stringify(previous) !== JSON.stringify(row)) changes[label] = { from: describeRecord(section, previous), to: label };
    }
    for (const [rowId, row] of old) {
      if (!now.has(rowId)) changes[`Removed: ${describeRecord(section, row)}`] = { from: describeRecord(section, row), to: null };
    }
    return changes;
  }

  const a = flatten(before);
  const b = flatten(after);
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key.endsWith(".id") || key === "application.id") continue;
    if (JSON.stringify(a[key] ?? null) !== JSON.stringify(b[key] ?? null)) changes[key.replace(/^application\./, "")] = { from: mask(key, a[key] ?? null), to: mask(key, b[key] ?? null) };
  }
  return changes;
}

// ------------------------------------------------------------------------------ apply

/** Lists: keep rows with a known id (update), create rows without one, delete the rest. */
async function replaceList<T extends { id?: string }>(
  existingIds: string[],
  rows: T[],
  ops: { create: (row: T) => Promise<unknown>; update: (id: string, row: T) => Promise<unknown>; remove: (ids: string[]) => Promise<unknown> },
) {
  const known = new Set(existingIds);
  for (const row of rows) {
    if (row.id && !known.has(row.id)) throw new ApiError("BAD_REQUEST", "A row does not belong to this client. Reload and try again.", 400);
  }
  const kept = new Set(rows.map((row) => row.id).filter(Boolean));
  const removed = existingIds.filter((id) => !kept.has(id));
  if (removed.length) await ops.remove(removed);
  for (const row of rows) {
    if (row.id) await ops.update(row.id, row);
    else await ops.create(row);
  }
}

async function apply(tx: Tx, clientId: string, section: EditableSection, input: unknown, branchId: string | null) {
  switch (section) {
    case "personal": {
      const data = SECTION_SCHEMAS.personal.parse(input);
      const phone = blank(data.phone);
      const normalizedPhone = phone ? normalizePhone(phone) : null;
      if (phone && !normalizedPhone) throw new ApiError("VALIDATION_ERROR", "Enter a valid phone number (add +country code for numbers outside India).", 400);
      await tx.client.update({
        where: { id: clientId },
        data: {
          givenName: data.givenName,
          middleName: blank(data.middleName),
          surname: blank(data.surname),
          email: blank(data.email),
          communicationEmail: blank(data.communicationEmail),
          phone,
          normalizedPhone,
          alternatePhone: blank(data.alternatePhone),
          dateOfBirth: toDate(data.dateOfBirth),
          gender: data.gender ?? null,
          maritalStatus: data.maritalStatus ?? null,
          nationality: data.nationality ?? null,
          isPreviousVisaRefusal: data.isPreviousVisaRefusal,
          previousVisaRefusalDetails: data.isPreviousVisaRefusal ? blank(data.previousVisaRefusalDetails) : null,
        },
      });
      for (const [type, value] of [["CURRENT", data.currentAddress], ["PERMANENT", data.permanentAddress]] as const) {
        const fields = value
          ? { addressLine1: blank(value.addressLine1), addressLine2: blank(value.addressLine2), city: blank(value.city), state: blank(value.state), postalCode: blank(value.postalCode), country: value.country ?? null }
          : null;
        const empty = !fields || Object.values(fields).every((item) => item === null);
        if (empty) await tx.clientAddress.deleteMany({ where: { clientId, type } });
        else await tx.clientAddress.upsert({ where: { clientId_type: { clientId, type } }, create: { clientId, type, ...fields }, update: fields });
      }
      return;
    }
    case "family": {
      const data = SECTION_SCHEMAS.family.parse(input);
      const existing = await tx.clientFamilyMember.findMany({ where: { clientId }, select: { id: true } });
      const fields = (row: (typeof data.members)[number]) => ({ relationship: row.relationship, name: row.name, phone: blank(row.phone), email: blank(row.email), occupation: blank(row.occupation) });
      await replaceList(existing.map((row) => row.id), data.members, {
        create: (row) => tx.clientFamilyMember.create({ data: { clientId, ...fields(row) } }),
        update: (id, row) => tx.clientFamilyMember.update({ where: { id }, data: fields(row) }),
        remove: (ids) => tx.clientFamilyMember.deleteMany({ where: { id: { in: ids }, clientId } }),
      });
      return;
    }
    case "plan": {
      const data = SECTION_SCHEMAS.plan.parse(input);
      const fields = {
        type: data.type,
        preferredCountry: data.preferredCountry ?? null,
        otherCountry: data.preferredCountry === "OTHER" ? blank(data.otherCountry) : null,
        preferredCourseType: blank(data.preferredCourseType),
        preferredCourseName: blank(data.preferredCourseName),
        preferredQualification: blank(data.preferredQualification),
        targetUniversity: blank(data.targetUniversity),
      };
      const application = await tx.application.findUnique({ where: { originatingLeadId: data.leadId }, select: { id: true } });
      if (application) await tx.application.update({ where: { id: application.id }, data: fields });
      else {
        if (!branchId) throw new ApiError("BAD_REQUEST", "This client has no branch yet.", 400);
        await tx.application.create({
          data: { applicationCode: generateRecordCode("APP"), clientId, branchId, originatingLeadId: data.leadId, status: "INTAKE", ...fields },
        });
      }
      return;
    }
    case "education": {
      const data = SECTION_SCHEMAS.education.parse(input);
      const existing = await tx.clientEducation.findMany({ where: { clientId }, select: { id: true } });
      const fields = (row: (typeof data.records)[number]) => ({
        level: row.level,
        institutionName: blank(row.institutionName),
        boardUniversity: blank(row.boardUniversity),
        qualification: blank(row.qualification),
        stream: blank(row.stream),
        percentage: toDecimal(row.percentage),
        cgpa: toDecimal(row.cgpa),
        passingYear: row.passingYear ?? null,
      });
      await replaceList(existing.map((row) => row.id), data.records, {
        create: (row) => tx.clientEducation.create({ data: { clientId, ...fields(row) } }),
        update: (id, row) => tx.clientEducation.update({ where: { id }, data: fields(row) }),
        remove: (ids) => tx.clientEducation.deleteMany({ where: { id: { in: ids }, clientId } }),
      });
      return;
    }
    case "tests": {
      const data = SECTION_SCHEMAS.tests.parse(input);
      const existing = await tx.clientTest.findMany({ where: { clientId }, select: { id: true } });
      const fields = (row: (typeof data.records)[number]) => ({
        testType: row.testType,
        testDate: toDate(row.testDate),
        overallScore: toDecimal(row.overallScore),
        listening: toDecimal(row.listening),
        reading: toDecimal(row.reading),
        writing: toDecimal(row.writing),
        speaking: toDecimal(row.speaking),
      });
      await replaceList(existing.map((row) => row.id), data.records, {
        create: (row) => tx.clientTest.create({ data: { clientId, ...fields(row) } }),
        update: (id, row) => tx.clientTest.update({ where: { id }, data: fields(row) }),
        remove: (ids) => tx.clientTest.deleteMany({ where: { id: { in: ids }, clientId } }),
      });
      return;
    }
    case "work": {
      const data = SECTION_SCHEMAS.work.parse(input);
      const existing = await tx.clientWorkExperience.findMany({ where: { clientId }, select: { id: true } });
      const fields = (row: (typeof data.records)[number]) => ({
        companyName: row.companyName,
        jobTitle: row.jobTitle,
        currentlyWorking: row.currentlyWorking,
        startDate: toDate(row.startDate) as Date,
        endDate: row.currentlyWorking ? null : toDate(row.endDate),
      });
      await replaceList(existing.map((row) => row.id), data.records, {
        create: (row) => tx.clientWorkExperience.create({ data: { clientId, ...fields(row) } }),
        update: (id, row) => tx.clientWorkExperience.update({ where: { id }, data: fields(row) }),
        remove: (ids) => tx.clientWorkExperience.deleteMany({ where: { id: { in: ids }, clientId } }),
      });
      return;
    }
    case "travel": {
      const data = SECTION_SCHEMAS.travel.parse(input);
      const existing = await tx.clientTravelHistory.findMany({ where: { clientId }, select: { id: true } });
      const fields = (row: (typeof data.records)[number]) => ({
        country: row.country,
        otherCountry: row.country === "OTHER" ? blank(row.otherCountry) : null,
        purpose: row.purpose,
        visaType: blank(row.visaType),
        fromDate: toDate(row.fromDate) as Date,
        toDate: toDate(row.toDate),
        notes: blank(row.notes),
      });
      await replaceList(existing.map((row) => row.id), data.records, {
        create: (row) => tx.clientTravelHistory.create({ data: { clientId, ...fields(row) } }),
        update: (id, row) => tx.clientTravelHistory.update({ where: { id }, data: fields(row) }),
        remove: (ids) => tx.clientTravelHistory.deleteMany({ where: { id: { in: ids }, clientId } }),
      });
      return;
    }
    case "refusals": {
      const data = SECTION_SCHEMAS.refusals.parse(input);
      const existing = await tx.clientVisaRefusal.findMany({ where: { clientId }, select: { id: true } });
      const fields = (row: (typeof data.records)[number]) => ({
        country: row.country,
        otherCountry: row.country === "OTHER" ? blank(row.otherCountry) : null,
        purpose: row.purpose,
        refusalYear: row.refusalYear,
        reason: blank(row.reason),
      });
      await replaceList(existing.map((row) => row.id), data.records, {
        create: (row) => tx.clientVisaRefusal.create({ data: { clientId, ...fields(row) } }),
        update: (id, row) => tx.clientVisaRefusal.update({ where: { id }, data: fields(row) }),
        remove: (ids) => tx.clientVisaRefusal.deleteMany({ where: { id: { in: ids }, clientId } }),
      });
      return;
    }
    case "identity": {
      const data = SECTION_SCHEMAS.identity.parse(input);
      await tx.client.update({ where: { id: clientId }, data: { nationalId: blank(data.nationalId)?.toUpperCase() ?? null } });
      if (!data.passport) {
        await tx.clientPassport.deleteMany({ where: { clientId } });
        return;
      }
      const fields = {
        passportNumber: blank(data.passport.passportNumber)?.toUpperCase() ?? null,
        nationality: data.passport.nationality ?? null,
        issueDate: toDate(data.passport.issueDate),
        issuePlace: blank(data.passport.issuePlace),
        expiryDate: toDate(data.passport.expiryDate),
        birthPlace: blank(data.passport.birthPlace),
        previousPassportNumber: blank(data.passport.previousPassportNumber)?.toUpperCase() ?? null,
      };
      if (fields.issueDate && fields.expiryDate && fields.expiryDate <= fields.issueDate) {
        throw new ApiError("VALIDATION_ERROR", "Passport expiry must be after the issue date.", 400);
      }
      await tx.clientPassport.upsert({ where: { clientId }, create: { clientId, ...fields }, update: fields });
      return;
    }
  }
}

// ------------------------------------------------------------------------------ save

/**
 * Saves one section. One transaction with the client row locked: the version must still match
 * (otherwise someone else saved first), the change and its audit row (before → after; phone and
 * ID numbers masked) are written together.
 */
export async function saveSection(clientId: string, section: EditableSection, body: unknown) {
  const { actor, client, visibleLeads } = await requireProfileAccess(clientId, SECTION_PERMISSION[section]);
  assertProfileWritable(client);
  const { version, data } = sectionSaveSchema.parse(body);

  let leadId: string | null = null;
  if (section === "plan") {
    leadId = SECTION_SCHEMAS.plan.parse(data).leadId;
    if (!visibleLeads.some((lead) => lead.id === leadId)) throw new ApiError("NOT_FOUND", "Lead not found.", 404);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId} FOR UPDATE`;
      const before = await snapshot(tx, clientId, section, leadId);
      if (versionOf(before) !== version) {
        throw new ApiError("STALE_EDIT", "Someone else changed this section a moment ago. Reload to see their changes, then edit again.", 409);
      }

      await apply(tx, clientId, section, data, client.branchId);
      const after = await snapshot(tx, clientId, section, leadId);
      const changes = diff(section, before, after);

      if (Object.keys(changes).length > 0) {
        await writeAudit(tx, {
          actorId: actor.id,
          action: section === "identity" ? "CLIENT_IDENTITY_UPDATED" : "CLIENT_PROFILE_UPDATED",
          entityType: "Client",
          entityId: clientId,
          branchId: client.branchId,
          metadata: { section, sectionLabel: SECTION_LABEL[section], ...(leadId ? { leadId } : {}), changes },
        });
      }
      return { version: versionOf(after), changed: Object.keys(changes).length > 0 };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ApiError("DUPLICATE_PHONE", "Another client in this branch already has this phone number.", 409);
    }
    throw error;
  }
}
