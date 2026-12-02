"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import {
  readSelectedBranch,
  writeSelectedBranch,
  setActiveBranchStorageUser,
} from "@/lib/branch/client-branch-storage";
import { branchSelectorKey } from "@/lib/branch/query-keys";

export type BranchOption = {
  id: string;
  branchCode: string;
  name: string;
  city: string | null;
  state: string | null;
  isActive: boolean;
};
type SelectorData = {
  branches: BranchOption[];
  primaryBranchId: string | null;
  canSelectAll: boolean;
};
type BranchContextValue = {
  /** Every branch the user can see, including inactive (read-only) ones. */
  branches: BranchOption[];
  /** Branches that accept new data: use these in create/edit forms. */
  activeBranches: BranchOption[];
  selectedBranchId: string | null;
  selectedBranch: BranchOption | null;
  /** True when the selected branch is inactive: show data, block changes. */
  isReadOnly: boolean;
  canSelectAll: boolean;
  isReady: boolean;
  isLoading: boolean;
  setSelectedBranchId: (id: string) => void;
};

const BranchContext = React.createContext<BranchContextValue | null>(null);

function isValidSelection(id: string | null, data: SelectorData): id is string {
  if (!id) return false;
  return id === "all"
    ? data.canSelectAll
    : data.branches.some((branch) => branch.id === id);
}

// Remembered choice first; otherwise "All branches" if allowed, else primary, else first active branch.
function pickBranch(
  stored: string | null,
  data: SelectorData,
  primaryBranchId: string | null,
): string | null {
  if (isValidSelection(stored, data)) return stored;
  if (data.canSelectAll) return "all";
  const primary = data.primaryBranchId ?? primaryBranchId;
  if (primary && data.branches.some((branch) => branch.id === primary))
    return primary;
  return (
    data.branches.find((branch) => branch.isActive)?.id ??
    data.branches[0]?.id ??
    null
  );
}

export function BranchProvider({
  userId,
  primaryBranchId,
  children,
}: {
  userId: string;
  primaryBranchId: string | null;
  children: React.ReactNode;
}) {
  // Refetches on window focus, so a branch deactivated elsewhere shows up without re-login.
  const query = useQuery({
    queryKey: branchSelectorKey(userId),
    queryFn: async () =>
      (
        await apiFetch<SelectorData>("/api/branches/selector", {
          cache: "no-store",
        })
      ).data,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  // The user's explicit choice in this tab; validated against the latest branch list below.
  const [chosenBranchId, setChosenBranchId] = React.useState<string | null>(
    null,
  );

  const data = query.data;
  const selectedBranchId = data
    ? isValidSelection(chosenBranchId, data)
      ? chosenBranchId
      : pickBranch(readSelectedBranch(userId), data, primaryBranchId)
    : query.isError
      ? (readSelectedBranch(userId) ?? primaryBranchId)
      : null;

  React.useEffect(() => {
    setActiveBranchStorageUser(userId);
  }, [userId]);

  // Keep storage in sync so the selection survives reloads.
  React.useEffect(() => {
    if (selectedBranchId) writeSelectedBranch(userId, selectedBranchId);
  }, [userId, selectedBranchId]);

  const setSelectedBranchId = React.useCallback(
    (id: string) => {
      if (!data || !isValidSelection(id, data)) return;
      setChosenBranchId(id);
      writeSelectedBranch(userId, id);
    },
    [data, userId],
  );

  // Follow selection changes made in another tab.
  React.useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (!event.key?.endsWith(`:${userId}`) || !data) return;
      if (isValidSelection(event.newValue, data))
        setChosenBranchId(event.newValue);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [userId, data]);

  const value = React.useMemo<BranchContextValue>(() => {
    const branches = data?.branches ?? [];
    const selectedBranch =
      branches.find((branch) => branch.id === selectedBranchId) ?? null;
    return {
      branches,
      activeBranches: branches.filter((branch) => branch.isActive),
      selectedBranchId,
      selectedBranch,
      isReadOnly: Boolean(selectedBranch && !selectedBranch.isActive),
      canSelectAll: data?.canSelectAll ?? false,
      isReady: Boolean(data) || query.isError,
      isLoading: query.isPending,
      setSelectedBranchId,
    };
  }, [
    data,
    selectedBranchId,
    query.isError,
    query.isPending,
    setSelectedBranchId,
  ]);

  return (
    <BranchContext.Provider value={value}>{children}</BranchContext.Provider>
  );
}

export function useBranchContext() {
  const context = React.useContext(BranchContext);
  if (!context)
    throw new Error("useBranchContext must be used within BranchProvider");
  return context;
}
