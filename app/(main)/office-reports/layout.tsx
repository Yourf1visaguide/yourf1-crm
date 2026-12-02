import React from "react";

import { PermissionGate } from "@/components/auth/permission-gate";
import OfficeReportSheetProvider from "@/features/office-reports/providers/office-report-sheet-provider";

// Office reports: Admin + Reception.
function ReportLayout({ children }: { children: React.ReactNode }) {
  return (
    <PermissionGate anyOf={["OFFICE_REPORT_READ"]}>
      <section>
        {children}
        <OfficeReportSheetProvider />
      </section>
    </PermissionGate>
  );
}

export default ReportLayout;
