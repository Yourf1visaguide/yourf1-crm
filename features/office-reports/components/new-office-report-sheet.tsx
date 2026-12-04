"use client";

import { ClipboardCheck } from "lucide-react";

import { Sheet, SheetContent } from "@/components/ui/sheet";
import { FormHeading } from "@/components/resuable-components/form-heading";
import { FullScreenLoader, LineLoader } from "@/components/resuable-components/loader";

import { useOfficeReportSheet } from "../store/use-office-report-sheet";
import OfficeReportForm, { emptyOfficeReport } from "./office-report-form";
import { useCreateOfficeReport } from "../api/use-create-office-report";
import { useOfficeToday, useUpdateOfficeReport } from "../api/use-office-today";
import { SESSION_LABEL, type CreateOfficeReportInput, type OfficeReport, type OfficeReportSessionKey } from "../schemas/office-reports-schema";
import type { OfficeIssueItem } from "../types";

/** A report's answers as form values (to start the evening from the morning, or to correct one). */
function fromReport(report: OfficeReport, session: OfficeReportSessionKey): CreateOfficeReportInput {
  const byKey = new Map(report.checks.map((check) => [check.itemKey, check]));
  const empty = emptyOfficeReport(session);
  return {
    session,
    generalNotes: report.session === session ? (report.generalNotes ?? "") : "",
    checks: empty.checks.map((check) => {
      const saved = byKey.get(check.itemKey);
      return saved
        ? { itemKey: check.itemKey, status: saved.status, issueNote: saved.issueNote ?? "", actionTaken: saved.actionTaken ?? "", followUpRequired: saved.followUpRequired }
        : check;
    }),
  };
}

/** Morning: start empty, but open problems from earlier reports are pre-filled as issues. */
function withOpenIssues(values: CreateOfficeReportInput, issues: OfficeIssueItem[]): CreateOfficeReportInput {
  const open = new Map(issues.map((issue) => [issue.itemKey, issue]));
  return {
    ...values,
    checks: values.checks.map((check) => {
      const issue = open.get(check.itemKey);
      return issue && check.status === "NOT_CHECKED"
        ? { ...check, status: "ISSUE", issueNote: issue.note, actionTaken: issue.actionTaken ?? "", followUpRequired: issue.followUpRequired }
        : check;
    }),
  };
}

/** Submit today's morning / evening report, or correct one of today's reports. */
export default function NewOfficeReportSheet() {
  const onClose = useOfficeReportSheet((state) => state.onClose);
  const editReport = useOfficeReportSheet((state) => state.editReport);
  const requestedSession = useOfficeReportSheet((state) => state.session);
  const today = useOfficeToday();
  const create = useCreateOfficeReport();
  const update = useUpdateOfficeReport();
  const mutation = editReport ? update : create;

  if (today.isPending && !editReport) {
    return <FullScreenLoader loader={<LineLoader />} text="Loading today's report" />;
  }

  const session: OfficeReportSessionKey = editReport?.session ?? requestedSession ?? today.data?.due ?? "MORNING";
  const openIssues = today.data?.openIssues ?? [];
  const carried = new Map(openIssues.map((issue) => [issue.itemKey, issue]));

  const defaultValues: CreateOfficeReportInput = editReport
    ? fromReport(editReport, session)
    : session === "EVENING" && today.data?.morning
      ? withOpenIssues(fromReport(today.data.morning, "EVENING"), openIssues)
      : withOpenIssues(emptyOfficeReport(session), openIssues);

  function handleSubmit(values: CreateOfficeReportInput) {
    const payload = { ...values, session };
    if (editReport) update.mutate({ reportId: editReport.id, values: payload }, { onSuccess: onClose });
    else create.mutate(payload, { onSuccess: onClose });
  }

  const label = SESSION_LABEL[session].toLowerCase();

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="
          flex flex-col gap-0 overflow-hidden
          border-l border-border/70
          bg-background p-0
          data-[side=right]:max-w-4xl
        "
      >
        <FormHeading
          icon={<ClipboardCheck className="size-5" />}
          title={editReport ? `Correct today's ${label} report` : `Today's ${label} report`}
          badge={today.data?.date ?? editReport?.reportDate ?? ""}
          description={
            session === "EVENING"
              ? "Closing check: starts from this morning's answers. Update what changed during the day."
              : "Opening check: go through the office, record problems and what was done."
          }
          footer="Every item needs an answer: OK, Issue or N/A."
        />

        <OfficeReportForm
          key={`${editReport?.id ?? "new"}:${session}`}
          defaultValues={defaultValues}
          carriedIssues={carried}
          onSubmit={handleSubmit}
          onCancel={onClose}
          disabled={mutation.isPending}
          error={mutation.error?.message}
          submitLabel={editReport ? "Save correction" : `Submit ${label} report`}
          footerText={editReport ? "Changes are recorded in the activity log." : "You can correct this report until the end of today."}
        />
      </SheetContent>
    </Sheet>
  );
}
