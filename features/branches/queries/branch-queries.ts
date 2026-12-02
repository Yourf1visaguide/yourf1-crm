import "server-only";

import { prisma } from "@/lib/prisma";
import { toUploadedFile } from "@/lib/uploads/upload-service";
import type { Prisma } from "@/prisma/generated/prisma/client";

import type { BranchDeletionImpact, BranchDetail, BranchListItem, BranchListResponse } from "../types";

const listSelect = {
  id: true,
  branchCode: true,
  name: true,
  phone: true,
  email: true,
  city: true,
  state: true,
  gstin: true,
  invoicePrefix: true,
  letterheadFileId: true,
  isActive: true,
  deactivatedAt: true,
  deactivationReason: true,
  createdAt: true,
  _count: {
    select: {
      primaryUsers: { where: { isActive: true } },
      leads: true,
      clients: true,
    },
  },
} satisfies Prisma.BranchSelect;

type ListRow = Prisma.BranchGetPayload<{ select: typeof listSelect }>;

function toListItem(branch: ListRow): BranchListItem {
  return {
    id: branch.id,
    branchCode: branch.branchCode,
    name: branch.name,
    phone: branch.phone,
    email: branch.email,
    city: branch.city,
    state: branch.state,
    gstin: branch.gstin,
    invoicePrefix: branch.invoicePrefix,
    hasLetterhead: branch.letterheadFileId !== null,
    isActive: branch.isActive,
    deactivatedAt: branch.deactivatedAt?.toISOString() ?? null,
    deactivationReason: branch.deactivationReason,
    createdAt: branch.createdAt.toISOString(),
    activeStaff: branch._count.primaryUsers,
    leads: branch._count.leads,
    clients: branch._count.clients,
  };
}

/** All branches for the management page (admins), active first. */
export async function listBranchesForManagement(): Promise<BranchListResponse> {
  const rows = await prisma.branch.findMany({
    select: listSelect,
    orderBy: [{ isActive: "desc" }, { name: "asc" }, { id: "asc" }],
  });

  const branches = rows.map(toListItem);
  const active = branches.filter((branch) => branch.isActive).length;

  return {
    branches,
    summary: {
      total: branches.length,
      active,
      inactive: branches.length - active,
      activeStaff: branches.reduce((total, branch) => total + branch.activeStaff, 0),
    },
  };
}

// Everything that makes a branch "not empty" (all Restrict relations except access grants).
const BLOCKING_RELATIONS = {
  primaryUsers: "Staff (primary branch)",
  employeeCompensations: "Salary records",
  employeeAttendance: "Attendance records",
  payrollEntries: "Payroll entries",
  clients: "Clients",
  leads: "Leads",
  registrations: "Registrations",
  applications: "Applications",
  teachingEnrollments: "Teaching enrollments",
  invoices: "Invoices",
  expenses: "Expenses",
  financialEntries: "Financial entries",
  tasks: "Tasks",
  conversations: "Conversations",
  officeReports: "Office reports",
  integrationEndpoints: "Integrations",
} as const;

/** What deleting this branch would touch; it can be deleted only when nothing blocks it. */
export async function getBranchDeletionImpact(
  branchId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<BranchDeletionImpact | null> {
  const branch = await db.branch.findUnique({
    where: { id: branchId },
    select: {
      id: true,
      name: true,
      branchCode: true,
      isActive: true,
      letterheadFileId: true,
      _count: {
        select: {
          primaryUsers: true,
          employeeCompensations: true,
          employeeAttendance: true,
          payrollEntries: true,
          clients: true,
          leads: true,
          registrations: true,
          applications: true,
          teachingEnrollments: true,
          invoices: true,
          expenses: true,
          financialEntries: true,
          tasks: true,
          conversations: true,
          officeReports: true,
          integrationEndpoints: true,
          userAccess: true,
        },
      },
    },
  });

  if (!branch) return null;

  const blockers = (Object.keys(BLOCKING_RELATIONS) as (keyof typeof BLOCKING_RELATIONS)[])
    .map((key) => ({ key, label: BLOCKING_RELATIONS[key], count: branch._count[key] }))
    .filter((item) => item.count > 0);

  return {
    branchId: branch.id,
    name: branch.name,
    branchCode: branch.branchCode,
    isActive: branch.isActive,
    letterheadFileId: branch.letterheadFileId,
    canDelete: blockers.length === 0,
    blockers,
    extraAccessGrants: branch._count.userAccess,
  };
}

export async function getBranchDetail(branchId: string): Promise<BranchDetail | null> {
  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    select: {
      ...listSelect,
      addressLine1: true,
      addressLine2: true,
      postalCode: true,
      updatedAt: true,
      letterheadFile: {
        select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
      },
      deactivatedBy: { select: { id: true, name: true } },
    },
  });

  if (!branch) return null;

  return {
    ...toListItem(branch),
    addressLine1: branch.addressLine1,
    addressLine2: branch.addressLine2,
    postalCode: branch.postalCode,
    updatedAt: branch.updatedAt.toISOString(),
    letterhead: branch.letterheadFile ? toUploadedFile(branch.letterheadFile) : null,
    deactivatedBy: branch.deactivatedBy,
  };
}
