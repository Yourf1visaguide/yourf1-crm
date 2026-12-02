import type { UploadedFile } from "@/lib/uploads/upload-purposes";

export type BranchListItem = {
  id: string;
  branchCode: string;
  name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  gstin: string | null;
  invoicePrefix: string | null;
  hasLetterhead: boolean;
  isActive: boolean;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  createdAt: string;
  /** Active users whose primary branch is this one. */
  activeStaff: number;
  leads: number;
  clients: number;
};

export type BranchSummary = {
  total: number;
  active: number;
  inactive: number;
  activeStaff: number;
};

export type BranchListResponse = {
  branches: BranchListItem[];
  summary: BranchSummary;
};

export type BranchDeletionImpact = {
  branchId: string;
  name: string;
  branchCode: string;
  isActive: boolean;
  letterheadFileId: string | null;
  /** True only when no records belong to the branch. */
  canDelete: boolean;
  /** Record types that still exist in the branch, with counts. */
  blockers: { key: string; label: string; count: number }[];
  /** Users given extra access to this branch (removed on delete). */
  extraAccessGrants: number;
};

/** What the impact API returns (no internal file id). */
export type PublicBranchDeletionImpact = Omit<BranchDeletionImpact, "letterheadFileId">;

export type BranchDetail = BranchListItem & {
  addressLine1: string | null;
  addressLine2: string | null;
  postalCode: string | null;
  updatedAt: string;
  letterhead: UploadedFile | null;
  deactivatedBy: { id: string; name: string } | null;
};
