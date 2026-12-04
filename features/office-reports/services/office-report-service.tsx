import "server-only";

import { Prisma } from "@/prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { assertBranchWritable } from "@/lib/auth/branch-access";

import type {
  CreateOfficeReportInput,
  OfficeReport,
  OfficeReportSessionKey,
  UpdateOfficeReportInput,
} from "@/features/office-reports/schemas/office-reports-schema";
import { SESSION_LABEL } from "@/features/office-reports/schemas/office-reports-schema";

import {
  OFFICE_REPORT_CHECKLIST,
} from "@/features/office-reports/constants/office-report-checklist";
import type { OfficeIssueItem, OfficeToday } from "@/features/office-reports/types";
import { todayOfficeDate } from "@/lib/utils-server";
import { dateToInputValue } from "@/lib/utils";

/**
 * Office reports: a morning (opening) and an evening (closing) checklist per office per day.
 * Problems become OfficeIssues that stay open across reports until an item is marked OK again or
 * Reception / Admin resolves them. No notifications: open issues show as a number on "Office
 * reports" in the sidebar. Reports are never deleted; they can be corrected the same day (audited).
 */

type Tx = Prisma.TransactionClient;
type CheckInput = CreateOfficeReportInput["checks"][number];

function dateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

const CHECKLIST_BY_KEY = new Map(
  OFFICE_REPORT_CHECKLIST.map((item) => [
    item.key,
    item,
  ]),
);

const reportSelect = {
  id: true,
  reportDate: true,
  session: true,
  generalNotes: true,
  createdAt: true,
  editedAt: true,
  createdBy: { select: { id: true, name: true } },
  editedBy: { select: { id: true, name: true } },
  checks: {
    select: {
      id: true,
      itemKey: true,
      category: true,
      label: true,
      status: true,
      issueNote: true,
      actionTaken: true,
      followUpRequired: true,
    },
  },
} satisfies Prisma.OfficeDailyReportSelect;

type ReportRow = Prisma.OfficeDailyReportGetPayload<{ select: typeof reportSelect }>;

function toReport(report: ReportRow): OfficeReport {
  return {
    id: report.id,
    reportDate: dateToInputValue(report.reportDate),
    session: report.session,
    generalNotes: report.generalNotes,
    createdAt: report.createdAt.toISOString(),
    createdBy: { id: report.createdBy.id, name: report.createdBy.name },
    editedAt: report.editedAt?.toISOString() ?? null,
    editedBy: report.editedBy ? { id: report.editedBy.id, name: report.editedBy.name } : null,
    checks: report.checks,
  };
}

/** Checklist rows from the form (labels come from the server's checklist, never the browser). */
function checkRows(checks: CheckInput[]) {
  return checks.map((check) => {
    const item = CHECKLIST_BY_KEY.get(check.itemKey);
    // Already guaranteed by the schema; kept so the service is defensive.
    if (!item) throw new ApiError("BAD_REQUEST", `Invalid office report checklist item: ${check.itemKey}`, 400);
    return {
      itemKey: item.key,
      category: item.category,
      label: item.label,
      status: check.status,
      issueNote: check.issueNote?.trim() || null,
      actionTaken: check.actionTaken?.trim() || null,
      followUpRequired: check.followUpRequired,
    };
  });
}

/**
 * Keeps open issues in step with a report: ISSUE opens one (or updates the open one for that item),
 * OK resolves the open one, N/A leaves it as it is.
 */
async function syncIssues(tx: Tx, input: { branchId: string; reportId: string; session: OfficeReportSessionKey; actorId: string; checks: ReturnType<typeof checkRows> }) {
  const open = await tx.officeIssue.findMany({ where: { branchId: input.branchId, status: "OPEN" }, select: { id: true, itemKey: true } });
  const openByItem = new Map(open.map((issue) => [issue.itemKey, issue.id]));
  const now = new Date();
  let opened = 0;
  let resolved = 0;

  for (const check of input.checks) {
    const openId = openByItem.get(check.itemKey);
    if (check.status === "ISSUE") {
      const data = { note: check.issueNote ?? check.label, actionTaken: check.actionTaken, followUpRequired: check.followUpRequired, lastReportId: input.reportId };
      if (openId) {
        await tx.officeIssue.update({ where: { id: openId }, data });
      } else {
        await tx.officeIssue.create({
          data: { ...data, branchId: input.branchId, itemKey: check.itemKey, category: check.category, label: check.label, openedReportId: input.reportId },
        });
        opened++;
      }
    } else if (check.status === "OK" && openId) {
      await tx.officeIssue.update({
        where: { id: openId },
        data: { status: "RESOLVED", resolvedAt: now, resolvedById: input.actorId, resolvedNote: `Marked OK in the ${SESSION_LABEL[input.session].toLowerCase()} report.`, lastReportId: input.reportId },
      });
      resolved++;
    }
  }
  return { opened, resolved };
}

// branchId is always the creator's primary branch (set by the route, never the client).
export async function createOfficeReport(
  data: CreateOfficeReportInput,
  createdById: string,
  branchId: string,
) {
  const officeDate = todayOfficeDate();
  const reportDate = dateOnly(officeDate);
  const label = SESSION_LABEL[data.session].toLowerCase();

  // Friendly message first; the unique (branch, date, session) rule is the final guard.
  const existing = await prisma.officeDailyReport.findUnique({
    where: { branchId_reportDate_session: { branchId, reportDate, session: data.session } },
    select: { id: true },
  });
  if (existing) {
    throw new ApiError("CONFLICT", `Today's ${label} report is already submitted. You can correct it instead.`, 409);
  }
  if (data.session === "EVENING") {
    const morning = await prisma.officeDailyReport.findUnique({
      where: { branchId_reportDate_session: { branchId, reportDate, session: "MORNING" } },
      select: { id: true },
    });
    if (!morning) throw new ApiError("BAD_REQUEST", "Submit the morning report first.", 400);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const checks = checkRows(data.checks);
      const report = await tx.officeDailyReport.create({
        data: {
          reportDate,
          session: data.session,
          generalNotes: data.generalNotes?.trim() || null,
          createdBy: { connect: { id: createdById } },
          branch: { connect: { id: branchId } },
          checks: { create: checks },
        },
        select: reportSelect,
      });

      const issues = await syncIssues(tx, { branchId, reportId: report.id, session: data.session, actorId: createdById, checks });

      await writeAudit(tx, {
        actorId: createdById,
        action: "OFFICE_REPORT_SUBMITTED",
        entityType: "OfficeDailyReport",
        entityId: report.id,
        branchId,
        metadata: {
          reportDate: officeDate,
          session: data.session,
          issues: checks.filter((check) => check.status === "ISSUE").length,
          issuesOpened: issues.opened,
          issuesResolved: issues.resolved,
        },
      });

      return toReport(report);
    });
  } catch (error) {
    // Two people submitting the same report at the same moment.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ApiError("CONFLICT", `Today's ${label} report is already submitted. You can correct it instead.`, 409);
    }
    if (error instanceof ApiError) throw error;
    console.error("Office report creation failed", { createdById, reportDate, error });
    throw new ApiError("INTERNAL_SERVER_ERROR", "The office report could not be created. Please try again.", 500);
  }
}

/**
 * Same-day correction of a report (Reception / Admin of that office). After the day the report is
 * final. Before → after of every changed item goes to the audit log.
 */
export async function updateOfficeReport(reportId: string, data: UpdateOfficeReportInput, actorId: string, accessibleBranchIds: string[] | null) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "OfficeDailyReport" WHERE id = ${reportId} FOR UPDATE`;
    const before = await tx.officeDailyReport.findFirst({
      where: { id: reportId, ...(accessibleBranchIds ? { branchId: { in: accessibleBranchIds } } : {}) },
      select: { ...reportSelect, branchId: true },
    });
    if (!before) throw new ApiError("NOT_FOUND", "Office report not found.", 404);
    if (dateToInputValue(before.reportDate) !== todayOfficeDate()) {
      throw new ApiError("BAD_REQUEST", "Only today's reports can be corrected. Earlier reports are final.", 400);
    }
    // An inactive office is read-only.
    await assertBranchWritable(before.branchId, tx);

    const checks = checkRows(data.checks);
    await tx.officeDailyReportCheck.deleteMany({ where: { reportId } });
    const report = await tx.officeDailyReport.update({
      where: { id: reportId },
      data: {
        generalNotes: data.generalNotes?.trim() || null,
        editedAt: new Date(),
        editedBy: { connect: { id: actorId } },
        checks: { create: checks },
      },
      select: reportSelect,
    });
    const issues = await syncIssues(tx, { branchId: before.branchId, reportId, session: before.session, actorId, checks });

    const previous = new Map(before.checks.map((check) => [check.itemKey, check]));
    const changes = checks
      .filter((check) => {
        const old = previous.get(check.itemKey);
        return !old || old.status !== check.status || old.issueNote !== check.issueNote || old.actionTaken !== check.actionTaken || old.followUpRequired !== check.followUpRequired;
      })
      .map((check) => ({ field: check.label, from: previous.get(check.itemKey)?.status ?? null, to: check.status }));

    await writeAudit(tx, {
      actorId,
      action: "OFFICE_REPORT_EDITED",
      entityType: "OfficeDailyReport",
      entityId: reportId,
      branchId: before.branchId,
      metadata: {
        reportDate: dateToInputValue(before.reportDate),
        session: before.session,
        changes,
        notesChanged: (before.generalNotes ?? "") !== (data.generalNotes?.trim() ?? ""),
        issuesOpened: issues.opened,
        issuesResolved: issues.resolved,
      },
    });

    return toReport(report);
  });
}

// accessibleBranchIds null = unrestricted (admin).
export async function getOfficeReportById(
  reportId: string,
  accessibleBranchIds: string[] | null,
) {
  const report = await prisma.officeDailyReport.findFirst({
    where: {
      id: reportId,
      ...(accessibleBranchIds ? { branchId: { in: accessibleBranchIds } } : {}),
    },
    select: reportSelect,
  });

  if (!report) {
    throw new ApiError("NOT_FOUND", "Office report not found.", 404);
  }

  // The problems this report raised or still had: open, or fixed (how, by whom, when).
  const issues = await prisma.officeIssue.findMany({
    where: { OR: [{ openedReportId: reportId }, { lastReportId: reportId }] },
    orderBy: { updatedAt: "asc" },
    select: { itemKey: true, status: true, resolvedNote: true, resolvedAt: true, resolvedBy: { select: { name: true } } },
  });

  return {
    ...toReport(report),
    issues: Object.fromEntries(
      issues.map((issue) => [
        issue.itemKey,
        { status: issue.status, resolvedNote: issue.resolvedNote, resolvedAt: issue.resolvedAt?.toISOString() ?? null, resolvedBy: issue.resolvedBy?.name ?? null },
      ]),
    ),
  };
}

// ------------------------------------------------------------------------------------------ issues

const issueSelect = {
  id: true,
  itemKey: true,
  category: true,
  label: true,
  note: true,
  actionTaken: true,
  followUpRequired: true,
  createdAt: true,
  branch: { select: { name: true } },
  openedReport: { select: { reportDate: true, session: true } },
  lastReport: { select: { reportDate: true, session: true } },
} satisfies Prisma.OfficeIssueSelect;

function toIssue(issue: Prisma.OfficeIssueGetPayload<{ select: typeof issueSelect }>): OfficeIssueItem {
  return {
    id: issue.id,
    itemKey: issue.itemKey,
    category: issue.category,
    label: issue.label,
    note: issue.note,
    actionTaken: issue.actionTaken,
    followUpRequired: issue.followUpRequired,
    branchName: issue.branch.name,
    openedOn: { reportDate: dateToInputValue(issue.openedReport.reportDate), session: issue.openedReport.session },
    lastSeenOn: { reportDate: dateToInputValue(issue.lastReport.reportDate), session: issue.lastReport.session },
    createdAt: issue.createdAt.toISOString(),
  };
}

/** Open issues of one branch, or of every branch the viewer may see (branchIds null = all). */
export async function listOpenIssues(scope: { branchId: string | null; accessibleBranchIds: string[] | null }) {
  const rows = await prisma.officeIssue.findMany({
    where: {
      status: "OPEN",
      ...(scope.branchId ? { branchId: scope.branchId } : scope.accessibleBranchIds ? { branchId: { in: scope.accessibleBranchIds } } : {}),
    },
    orderBy: [{ followUpRequired: "desc" }, { createdAt: "asc" }],
    take: 200,
    select: issueSelect,
  });
  return rows.map(toIssue);
}

const FIXED_DAYS = 30;

/** Issues fixed in the last 30 days: what it was, how it was fixed, by whom and when. */
export async function listFixedIssues(scope: { branchId: string | null; accessibleBranchIds: string[] | null }) {
  const rows = await prisma.officeIssue.findMany({
    where: {
      status: "RESOLVED",
      resolvedAt: { gte: new Date(Date.now() - FIXED_DAYS * 86_400_000) },
      ...(scope.branchId ? { branchId: scope.branchId } : scope.accessibleBranchIds ? { branchId: { in: scope.accessibleBranchIds } } : {}),
    },
    orderBy: { resolvedAt: "desc" },
    take: 100,
    select: { ...issueSelect, resolvedNote: true, resolvedAt: true, resolvedBy: { select: { name: true } } },
  });
  return rows.map((row) => ({
    ...toIssue(row),
    resolvedNote: row.resolvedNote,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedBy: row.resolvedBy?.name ?? null,
  }));
}

/** Sidebar number on "Office reports": open issues in the branch scope. */
export async function countOpenIssues(scope: { branchId: string | null; accessibleBranchIds: string[] | null }) {
  return prisma.officeIssue.count({
    where: {
      status: "OPEN",
      ...(scope.branchId ? { branchId: scope.branchId } : scope.accessibleBranchIds ? { branchId: { in: scope.accessibleBranchIds } } : {}),
    },
  });
}

/** Reception / Admin closes an issue that was fixed (with what was done). Audited. */
export async function resolveOfficeIssue(issueId: string, note: string, actorId: string, accessibleBranchIds: string[] | null) {
  return prisma.$transaction(async (tx) => {
    const issue = await tx.officeIssue.findFirst({
      where: { id: issueId, status: "OPEN", ...(accessibleBranchIds ? { branchId: { in: accessibleBranchIds } } : {}) },
      select: { id: true, branchId: true, label: true },
    });
    if (!issue) throw new ApiError("NOT_FOUND", "This issue is not open (or not in your branch).", 404);

    const updated = await tx.officeIssue.updateMany({
      where: { id: issue.id, status: "OPEN" },
      data: { status: "RESOLVED", resolvedAt: new Date(), resolvedById: actorId, resolvedNote: note },
    });
    if (updated.count === 0) throw new ApiError("CONFLICT", "Someone already resolved this issue.", 409);

    await writeAudit(tx, {
      actorId,
      action: "OFFICE_ISSUE_RESOLVED",
      entityType: "OfficeIssue",
      entityId: issue.id,
      branchId: issue.branchId,
      metadata: { label: issue.label, note },
    });
    return { id: issue.id };
  });
}

// ------------------------------------------------------------------------------------------- today

/** Today's morning / evening report of this office, what is due, and its open issues. */
export async function getOfficeToday(branchId: string): Promise<OfficeToday> {
  const date = todayOfficeDate();
  const reportDate = dateOnly(date);
  const [branch, reports, openIssues] = await Promise.all([
    prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } }),
    prisma.officeDailyReport.findMany({ where: { branchId, reportDate }, select: reportSelect }),
    listOpenIssues({ branchId, accessibleBranchIds: null }),
  ]);
  const morning = reports.find((report) => report.session === "MORNING");
  const evening = reports.find((report) => report.session === "EVENING");
  return {
    date,
    branchName: branch?.name ?? null,
    morning: morning ? toReport(morning) : null,
    evening: evening ? toReport(evening) : null,
    due: !morning ? "MORNING" : !evening ? "EVENING" : null,
    openIssues,
  };
}
