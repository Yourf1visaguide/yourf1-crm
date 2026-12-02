import { create } from "zustand";

import type { BranchListItem } from "../types";

export type BranchSheet = "new" | "edit" | "view" | "deactivate" | "delete";

type BranchSheetState = {
  type: BranchSheet | null;
  branch: BranchListItem | null;
  isOpen: boolean;
  onOpen: (type: BranchSheet, branch?: BranchListItem) => void;
  onClose: () => void;
};

export const useBranchSheet = create<BranchSheetState>((set) => ({
  type: null,
  branch: null,
  isOpen: false,

  onOpen: (type, branch) => set({ type, branch: branch ?? null, isOpen: true }),

  onClose: () => set({ type: null, branch: null, isOpen: false }),
}));
