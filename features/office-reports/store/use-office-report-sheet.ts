import { create } from "zustand";

import type {
  OfficeReport,
  OfficeReportListItem,
  OfficeReportSessionKey,
} from "../schemas/office-reports-schema";

export type OfficeReportSheet = "view" | "new";

type OfficeReportSheetState = {
  type: OfficeReportSheet | null;
  report: OfficeReportListItem | null;
  // "new": which report of today; with editReport set, it corrects that report instead.
  session: OfficeReportSessionKey | null;
  editReport: OfficeReport | null;
  isOpen: boolean;

  onOpen: (
    type: OfficeReportSheet,
    report?: OfficeReportListItem,
    options?: { session?: OfficeReportSessionKey; editReport?: OfficeReport },
  ) => void;

  onClose: () => void;
};

export const useOfficeReportSheet =
  create<OfficeReportSheetState>((set) => ({
    type: null,
    report: null,
    session: null,
    editReport: null,
    isOpen: false,

    onOpen: (type, report, options) =>
      set({
        type,
        report: report ?? null,
        session: options?.editReport?.session ?? options?.session ?? null,
        editReport: options?.editReport ?? null,
        isOpen: true,
      }),

    onClose: () =>
      set({
        type: null,
        report: null,
        session: null,
        editReport: null,
        isOpen: false,
      }),
  }));
