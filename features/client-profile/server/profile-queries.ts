import "server-only";

import { prisma } from "@/lib/prisma";
import { OPEN_VISIT_STATUSES } from "@/features/lead-work/views";

import { profileRules, whyNewLeadBlocked } from "../rules";
import type { ClientProfile, ProfileAddress, ProfileLead, ProfilePerson } from "../types";
import { requireProfileAccess, type AccessLead } from "./profile-access";

const dateOnly = (value: Date | null | undefined) => (value ? value.toISOString().slice(0, 10) : null);
const decimal = (value: { toString(): string } | null | undefined) => (value === null || value === undefined ? null : value.toString());

function person(user: { id: string; name: string; email: string; username: string | null } | undefined): ProfilePerson | null {
  return user ? { id: user.id, name: user.name, email: user.email, username: user.username } : null;
}

function toLead(lead: AccessLead, callbacks: Map<string, Date>): ProfileLead {
  const of = (type: "TELECALLING" | "COUNSELLING") => person(lead.assignments.find((row) => row.type === type)?.assignedTo);
  return {
    callbackAt: callbacks.get(lead.id)?.toISOString() ?? null,
    id: lead.id,
    leadCode: lead.leadCode,
    status: lead.status,
    source: lead.source,
    createdAt: lead.createdAt.toISOString(),
    previousLeadId: lead.previousLeadId,
    telecaller: of("TELECALLING"),
    counsellor: of("COUNSELLING"),
    application: lead.originatedApplication,
  };
}

function address(row: { addressLine1: string | null; addressLine2: string | null; city: string | null; state: string | null; postalCode: string | null; country: string | null } | undefined): ProfileAddress | null {
  if (!row) return null;
  return { addressLine1: row.addressLine1, addressLine2: row.addressLine2, city: row.city, state: row.state, postalCode: row.postalCode, country: row.country };
}

/**
 * The profile for the signed-in person. leadId picks which lead the header and actions follow
 * (default: the newest lead they can see). Sections they may not see are not loaded at all.
 */
export async function getClientProfile(clientId: string, leadId?: string | null): Promise<ClientProfile> {
  const { viewer, client, visibleLeads, allLeads } = await requireProfileAccess(clientId);
  const newestFirst = [...visibleLeads].reverse();
  const selected = newestFirst.find((lead) => lead.id === leadId) ?? newestFirst[0];

  // Re-enquiry is judged on the client's latest lead (even one this person cannot see).
  const latest = allLeads.at(-1) ?? null;
  const newLeadBlockedReason = whyNewLeadBlocked(latest ? { status: latest.status, applicationStatus: latest.originatedApplication?.status ?? null } : null);
  const rules = profileRules({
    viewer,
    lead: { status: selected.status, assignments: selected.assignments.map((row) => ({ type: row.type, assignedToId: row.assignedToId })) },
    branchWritable: client.branch?.isActive ?? true,
    newLeadBlockedReason,
  });

  const [data, plan, upcomingVisit, dueFollowUp, openCallbacks] = await Promise.all([
    prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      select: {
        clientCode: true,
        givenName: true,
        middleName: true,
        surname: true,
        email: true,
        communicationEmail: true,
        phone: true,
        alternatePhone: true,
        whatsappPhone: true,
        dateOfBirth: true,
        gender: true,
        maritalStatus: true,
        nationality: true,
        isPreviousVisaRefusal: true,
        previousVisaRefusalDetails: true,
        createdAt: true,
        nationalId: rules.sections.identity.view,
        passport: rules.sections.identity.view,
        addresses: true,
        familyMembers: { select: { id: true, relationship: true, name: true, phone: true, email: true, occupation: true }, orderBy: { createdAt: "asc" } },
        educationRecords: { orderBy: [{ passingYear: "desc" }, { createdAt: "desc" }] },
        tests: { orderBy: [{ testDate: "desc" }, { createdAt: "desc" }] },
        workExperiences: { orderBy: { startDate: "desc" } },
        travelHistory: { orderBy: [{ fromDate: "desc" }, { createdAt: "desc" }] },
        visaRefusals: { orderBy: [{ refusalYear: "desc" }, { createdAt: "desc" }] },
      },
    }),
    selected.originatedApplication
      ? prisma.application.findUnique({
          where: { id: selected.originatedApplication.id },
          select: { id: true, type: true, preferredCountry: true, otherCountry: true, preferredCourseType: true, preferredCourseName: true, preferredQualification: true, targetUniversity: true },
        })
      : null,
    prisma.leadVisit.findFirst({
      where: { leadId: selected.id, status: { in: [...OPEN_VISIT_STATUSES] } },
      orderBy: { promisedAt: "asc" },
      select: { promisedAt: true },
    }),
    prisma.task.findFirst({
      where: { type: "LEAD_FOLLOW_UP", entityType: "Lead", entityId: selected.id, status: { in: ["OPEN", "IN_PROGRESS"] }, dueAt: { not: null }, assigneeId: viewer.id },
      orderBy: { dueAt: "asc" },
      select: { dueAt: true, title: true },
    }),
    // Call backs the telecaller promised, per visible lead (shown in the status and "Next").
    prisma.task.findMany({
      where: { type: "LEAD_CALLBACK", leadId: { in: visibleLeads.map((lead) => lead.id) }, status: { in: ["OPEN", "IN_PROGRESS"] }, dueAt: { not: null } },
      orderBy: { dueAt: "asc" },
      select: { leadId: true, dueAt: true },
    }),
  ]);
  const callbacks = new Map<string, Date>();
  for (const row of openCallbacks) if (row.leadId && row.dueAt && !callbacks.has(row.leadId)) callbacks.set(row.leadId, row.dueAt);
  const selectedCallback = callbacks.get(selected.id);

  const fullName = [data.givenName, data.middleName, data.surname].filter(Boolean).join(" ") || "Unnamed client";
  const now = Date.now();
  const nextCandidates = [
    upcomingVisit ? { kind: "visit" as const, at: upcomingVisit.promisedAt, label: "Visit" } : null,
    dueFollowUp?.dueAt ? { kind: "follow_up" as const, at: dueFollowUp.dueAt, label: dueFollowUp.title } : null,
    selectedCallback ? { kind: "callback" as const, at: selectedCallback, label: "Call back" } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  nextCandidates.sort((a, b) => a.at.getTime() - b.at.getTime());
  const next = nextCandidates[0];

  const current = data.addresses.find((row) => row.type === "CURRENT");
  const permanent = data.addresses.find((row) => row.type === "PERMANENT");

  // Completeness: what a file needs before Filing can work on it.
  const checks: [string, boolean][] = [
    ["Date of birth", Boolean(data.dateOfBirth)],
    ["Email", Boolean(data.email)],
    ["Current address", Boolean(current?.city)],
    ["Education", data.educationRecords.length > 0],
    ["English test", data.tests.length > 0],
    ["Visa type & country", Boolean(plan?.preferredCountry)],
    ...(rules.sections.identity.view ? ([["Passport", Boolean(data.passport?.passportNumber)]] as [string, boolean][]) : []),
  ];
  const done = checks.filter(([, ok]) => ok).length;

  return {
    client: { id: client.id, clientCode: data.clientCode, fullName, branchId: client.branchId, branchName: client.branch?.name ?? null, createdAt: data.createdAt.toISOString() },
    leads: newestFirst.map((lead) => toLead(lead, callbacks)),
    selectedLeadId: selected.id,
    rules,
    newLeadBlockedReason,
    personal: {
      givenName: data.givenName,
      middleName: data.middleName,
      surname: data.surname,
      email: data.email,
      communicationEmail: data.communicationEmail,
      phone: data.phone,
      alternatePhone: data.alternatePhone,
      whatsappPhone: data.whatsappPhone,
      dateOfBirth: dateOnly(data.dateOfBirth),
      gender: data.gender,
      maritalStatus: data.maritalStatus,
      nationality: data.nationality,
      isPreviousVisaRefusal: data.isPreviousVisaRefusal,
      previousVisaRefusalDetails: data.previousVisaRefusalDetails,
      currentAddress: address(current),
      permanentAddress: address(permanent),
      family: data.familyMembers,
    },
    background: {
      plan: plan
        ? {
            applicationId: plan.id,
            type: plan.type,
            preferredCountry: plan.preferredCountry,
            otherCountry: plan.otherCountry,
            preferredCourseType: plan.preferredCourseType,
            preferredCourseName: plan.preferredCourseName,
            preferredQualification: plan.preferredQualification,
            targetUniversity: plan.targetUniversity,
          }
        : null,
      education: data.educationRecords.map((row) => ({
        id: row.id,
        level: row.level,
        institutionName: row.institutionName,
        boardUniversity: row.boardUniversity,
        qualification: row.qualification,
        stream: row.stream,
        percentage: decimal(row.percentage),
        cgpa: decimal(row.cgpa),
        passingYear: row.passingYear,
      })),
      tests: data.tests.map((row) => ({
        id: row.id,
        testType: row.testType,
        testDate: dateOnly(row.testDate),
        overallScore: decimal(row.overallScore),
        listening: decimal(row.listening),
        reading: decimal(row.reading),
        writing: decimal(row.writing),
        speaking: decimal(row.speaking),
      })),
      work: data.workExperiences.map((row) => ({
        id: row.id,
        companyName: row.companyName,
        jobTitle: row.jobTitle,
        currentlyWorking: row.currentlyWorking,
        startDate: dateOnly(row.startDate) ?? "",
        endDate: dateOnly(row.endDate),
      })),
      travel: data.travelHistory.map((row) => ({
        id: row.id,
        country: row.country,
        otherCountry: row.otherCountry,
        purpose: row.purpose,
        visaType: row.visaType,
        fromDate: dateOnly(row.fromDate) ?? "",
        toDate: dateOnly(row.toDate),
        notes: row.notes,
      })),
      refusals: data.visaRefusals.map((row) => ({
        id: row.id,
        country: row.country,
        otherCountry: row.otherCountry,
        purpose: row.purpose,
        refusalYear: row.refusalYear,
        reason: row.reason,
      })),
    },
    identity: rules.sections.identity.view
      ? {
          nationalId: data.nationalId ?? null,
          passport: data.passport
            ? {
                passportNumber: data.passport.passportNumber,
                nationality: data.passport.nationality,
                issueDate: dateOnly(data.passport.issueDate),
                issuePlace: data.passport.issuePlace,
                expiryDate: dateOnly(data.passport.expiryDate),
                birthPlace: data.passport.birthPlace,
                previousPassportNumber: data.passport.previousPassportNumber,
              }
            : null,
        }
      : null,
    nextAction: next ? { kind: next.kind, at: next.at.toISOString(), label: next.label, overdue: next.at.getTime() < now } : null,
    completeness: { percent: Math.round((done / checks.length) * 100), missing: checks.filter(([, ok]) => !ok).map(([name]) => name) },
  };
}
