"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { profileKeys } from "@/features/client-profile/api/use-profile";
import { apiFetch } from "@/lib/api-fetch";
import { getOfficeTodayString } from "@/lib/date-range";

type Options = {
  teachers: { id: string; name: string }[];
  existing: {
    teacherId: string; teacher: { name: string }; startDate: string; courseType: "IELTS" | "PTE";
    stopped: boolean; stopReason: string | null; attendanceMarked: boolean;
  } | null;
  canChange: boolean; // Reception + Admin may change the teacher / dates / course
  startDate: { min: string; max: string; today: string };
};

/**
 * Assign a teacher (first time) or, once assigned, change the teacher / start date / course
 * (Reception + Admin). Start date and course are locked once attendance is marked.
 */
export function AssignTeacherDialog({ clientId, leadId, onClose }: { clientId: string; leadId: string; onClose: () => void }) {
  // What the person changed; anything untouched shows the current sprint (or the defaults).
  const [teacherDraft, setTeacherId] = useState<string | null>(null);
  const [startDraft, setStartDate] = useState<string | null>(null);
  const [courseDraft, setCourseType] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const url = "/api/clients/" + clientId + "/teaching?" + new URLSearchParams({ lead: leadId });
  const options = useQuery({
    queryKey: ["teaching", "options", clientId, leadId],
    queryFn: async () => (await apiFetch<Options>(url)).data,
  });
  const existing = options.data?.existing ?? null;
  const editing = Boolean(existing && options.data?.canChange);
  const datesLocked = Boolean(existing?.attendanceMarked);
  const current = editing ? existing : null;
  const teacherId = teacherDraft ?? current?.teacherId ?? "";
  const startDate = startDraft ?? current?.startDate ?? getOfficeTodayString();
  const courseType = courseDraft ?? current?.courseType ?? "IELTS";

  const limits = options.data?.startDate;
  const unchanged = editing && existing !== null && teacherId === existing.teacherId && startDate === existing.startDate && courseType === existing.courseType;
  // While editing, the current teacher stays selectable even if they are no longer in the list.
  const teacherItems = [
    ...(editing && existing && !options.data?.teachers.some((teacher) => teacher.id === existing.teacherId) ? [{ id: existing.teacherId, name: existing.teacher.name }] : []),
    ...(options.data?.teachers ?? []),
  ];
  const dateOutOfRange = limits && !(editing && startDate === existing?.startDate) ? startDate < limits.min || startDate > limits.max : false;

  const save = useMutation({
    mutationFn: () => apiFetch(url, { method: editing ? "PATCH" : "POST", body: JSON.stringify({ teacherId, startDate, courseType }) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["teaching"] }),
        queryClient.invalidateQueries({ queryKey: [...profileKeys.all, clientId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["action-center"] }),
      ]);
      toast.add({ type: "success", title: editing ? "Sprint updated" : "Teacher assigned" });
      onClose();
    },
  });

  return (
    <FormDialog open onOpenChange={onClose} title={editing ? "Change teacher / sprint" : "Assign teacher"}
      description={editing ? "The new teacher gets the student with all attendance, scores and logs." : "Set the start of the 10-day language sprint."}
      icon={<GraduationCap className="size-5" />} submitLabel={editing ? "Save changes" : "Assign teacher"} pending={save.isPending}
      submitDisabled={(existing !== null && !editing) || unchanged || !teacherId || !startDate || !teacherItems.some((teacher) => teacher.id === teacherId) || dateOutOfRange}
      onSubmit={() => save.mutate()}>
      {existing && !editing ? (
        <p className="text-sm">
          {existing.stopped ? `The sprint with ${existing.teacher.name} was stopped${existing.stopReason ? `: ${existing.stopReason}` : ""}.` : `Already assigned to ${existing.teacher.name}.`}
        </p>
      ) : <>
        <Field><FieldLabel htmlFor="teaching-teacher">Teacher</FieldLabel>
          <Select items={teacherItems.map((teacher) => ({ value: teacher.id, label: teacher.name }))}
            value={teacherId || null} onValueChange={(value) => setTeacherId(value ?? "")}>
            <SelectTrigger id="teaching-teacher" className="w-full"><SelectValue placeholder={options.isPending ? "Loading teachers…" : "Select teacher"} /></SelectTrigger>
            <SelectContent>{teacherItems.map((teacher) => <SelectItem key={teacher.id} value={teacher.id}>{teacher.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        {options.data?.teachers.length === 0 && <p className="text-sm text-muted-foreground">This branch has no active teachers available.</p>}
        {datesLocked && <p className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Attendance is already marked, so the course and start date can no longer change. You can still change the teacher.</p>}
        <Field><FieldLabel htmlFor="teaching-course">Course</FieldLabel>
          <Select items={[{ value: "IELTS", label: "IELTS" }, { value: "PTE", label: "PTE" }]} value={courseType} onValueChange={(value) => value && setCourseType(value)} disabled={datesLocked}>
            <SelectTrigger id="teaching-course" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="IELTS">IELTS</SelectItem><SelectItem value="PTE">PTE</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field><FieldLabel htmlFor="teaching-start">Start date</FieldLabel>
          <Input id="teaching-start" type="date" min={limits?.min} max={limits?.max} value={startDate} disabled={datesLocked} onChange={(event) => setStartDate(event.target.value)} />
          {limits && !datesLocked && <p className="text-xs text-muted-foreground">Day 1 of the sprint: between {limits.min} and {limits.max}. Day 10 follows automatically.</p>}
        </Field>
      </>}
      {(options.error || save.error) && <p role="alert" className="text-sm text-destructive">{(options.error ?? save.error)?.message}</p>}
    </FormDialog>
  );
}
