"use client";

import { useState } from "react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { addDays } from "@/lib/work-time/calendar";

import { useTeachingRecord, type TeachingDay, type TeachingStudent } from "../api/use-teaching";
import { EXAM_DATE_FUTURE_DAYS } from "../schemas";

export type RecordKind = "attendance" | "progress" | "exam" | "target";

const TITLE: Record<RecordKind, string> = {
  attendance: "Attendance",
  progress: "Private progress log",
  exam: "Exam booking",
  target: "Target score",
};

/**
 * One dialog for a sprint's records. `days` = the working days this person may still write a log for
 * (the progress log can pick its day); `today` limits the exam date.
 */
export function RecordDialog({ row, day, days = [], kind, today, onClose, readOnly, offOnly = false }: {
  row: TeachingStudent; day?: TeachingDay; days?: TeachingDay[]; kind: RecordKind; today: string; onClose: () => void; readOnly: boolean;
  /** A past day nobody marked: it can only be recorded as "no class". */
  offOnly?: boolean;
}) {
  const save = useTeachingRecord(row.id, kind === "exam" ? "Exam booked" : "Saved");
  const [logDate, setLogDate] = useState(day?.date ?? days.at(-1)?.date ?? "");
  const logDay = day ?? days.find((item) => item.date === logDate);
  const [attendance, setAttendance] = useState<string>(offOnly ? "OFF" : day?.attendance?.attendance ?? "");
  const noClass = attendance === "OFF";
  const attendanceOptions = offOnly ? [{ value: "OFF", label: "No class (off day)" }]
    : [{ value: "PRESENT", label: "Present" }, { value: "ABSENT", label: "Absent" }, { value: "OFF", label: "No class (off day)" }];
  const [deliveryMode, setDeliveryMode] = useState(day?.attendance?.deliveryMode ?? "OFFLINE");
  const [studyMode, setStudyMode] = useState(day?.attendance?.studyMode ?? "GROUP");
  const [disciplineFlag, setDisciplineFlag] = useState(day?.attendance?.disciplineFlag ?? false);
  const [strategyNotes, setStrategyNotes] = useState(logDay?.progress?.strategyNotes ?? "");
  const [strongAreas, setStrongAreas] = useState(logDay?.progress?.strongAreas ?? "");
  const [weakAreas, setWeakAreas] = useState(logDay?.progress?.weakAreas ?? "");
  const [readiness, setReadiness] = useState(logDay?.progress?.estimatedDaysToTest?.toString() ?? "");
  const [examDate, setExamDate] = useState(row.finalExamDate ?? "");
  const [courseType, setCourseType] = useState(row.finalExamType ?? row.courseType);
  const [target, setTarget] = useState(row.targetScore?.toString() ?? "");
  const ielts = row.courseType === "IELTS";

  function pickLogDay(date: string) {
    const picked = days.find((item) => item.date === date);
    setLogDate(date);
    setStrategyNotes(picked?.progress?.strategyNotes ?? "");
    setStrongAreas(picked?.progress?.strongAreas ?? "");
    setWeakAreas(picked?.progress?.weakAreas ?? "");
    setReadiness(picked?.progress?.estimatedDaysToTest?.toString() ?? "");
  }

  function submit() {
    const input =
      kind === "exam" ? { type: "exam" as const, date: examDate, courseType }
      : kind === "target" ? { type: "target" as const, targetScore: target === "" ? null : Number(target) }
      : kind === "progress" ? { type: "progress" as const, date: logDay?.date ?? "", strategyNotes, strongAreas, weakAreas,
          estimatedDaysToTest: readiness === "" ? null : Number(readiness) }
      : { type: "attendance" as const, date: day?.date ?? "", attendance: attendance as "PRESENT" | "ABSENT" | "OFF", deliveryMode, studyMode, disciplineFlag: disciplineFlag && !noClass };
    save.mutate(input, { onSuccess: onClose });
  }

  return (
    <FormDialog open onOpenChange={onClose} title={TITLE[kind]}
      description={row.studentName + (day ? " · Day " + day.day + " · " + day.date : "")} pending={save.isPending}
      submitDisabled={readOnly || (kind === "exam" && !examDate) || (kind === "attendance" && !attendance) || (kind === "progress" && !logDay)}
      onSubmit={submit}>
      {kind === "attendance" && <>
        {readOnly && <p className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">This day is locked. Attendance can only be marked on the day itself.</p>}
        {offOnly && <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">This day was not marked and is now locked. It can only be recorded as no class: an off day, left out of attendance %. Only Admin can change it afterwards.</p>}
        <Field><FieldLabel htmlFor="sprint-attendance">Attendance</FieldLabel>
          <Select items={attendanceOptions} value={attendance || null} onValueChange={(value) => value && setAttendance(value)} disabled={readOnly || offOnly}>
            <SelectTrigger id="sprint-attendance" className="w-full"><SelectValue placeholder="Select attendance" /></SelectTrigger>
            <SelectContent>{attendanceOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        {!noClass && <>
        <Field><FieldLabel htmlFor="sprint-delivery">Class</FieldLabel>
          <Select items={[{ value: "OFFLINE", label: "Offline" }, { value: "ONLINE", label: "Online" }]} value={deliveryMode} onValueChange={(value) => value && setDeliveryMode(value as typeof deliveryMode)} disabled={readOnly}>
            <SelectTrigger id="sprint-delivery" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="OFFLINE">Offline</SelectItem><SelectItem value="ONLINE">Online</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field><FieldLabel htmlFor="sprint-mode">Study mode</FieldLabel>
          <Select items={[{ value: "GROUP", label: "Group study" }, { value: "SPECIAL_ATTENTION", label: "Special attention (1-on-1)" }]} value={studyMode} onValueChange={(value) => value && setStudyMode(value as typeof studyMode)} disabled={readOnly}>
            <SelectTrigger id="sprint-mode" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="GROUP">Group study</SelectItem><SelectItem value="SPECIAL_ATTENTION">Special attention (1-on-1)</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field orientation="horizontal">
          <Checkbox id="sprint-discipline" checked={disciplineFlag} disabled={readOnly} onCheckedChange={(checked) => setDisciplineFlag(checked === true)} />
          <FieldLabel htmlFor="sprint-discipline">Discipline flag (Reception calls the parents)</FieldLabel>
        </Field>
        </>}
      </>}
      {kind === "progress" && <>
        <p className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Private: only you and Admin can read this log.</p>
        {!day && days.length > 0 && <Field><FieldLabel htmlFor="sprint-log-day">Day</FieldLabel>
          <Select items={days.map((item) => ({ value: item.date, label: `Day ${item.day} · ${item.date}` }))} value={logDate || null} onValueChange={(value) => value && pickLogDay(value)}>
            <SelectTrigger id="sprint-log-day" className="w-full"><SelectValue placeholder="Select the day" /></SelectTrigger>
            <SelectContent>{days.map((item) => <SelectItem key={item.date} value={item.date}>Day {item.day} · {item.date}</SelectItem>)}</SelectContent>
          </Select>
        </Field>}
        <Field><FieldLabel htmlFor="sprint-strategy">Daily strategy</FieldLabel><Textarea id="sprint-strategy" value={strategyNotes} maxLength={2000} readOnly={readOnly} onChange={(event) => setStrategyNotes(event.target.value)} /></Field>
        <Field><FieldLabel htmlFor="sprint-strengths">Strong areas</FieldLabel><Textarea id="sprint-strengths" value={strongAreas} maxLength={1000} readOnly={readOnly} onChange={(event) => setStrongAreas(event.target.value)} /></Field>
        <Field><FieldLabel htmlFor="sprint-weaknesses">Weak areas</FieldLabel><Textarea id="sprint-weaknesses" value={weakAreas} maxLength={1000} readOnly={readOnly} onChange={(event) => setWeakAreas(event.target.value)} /></Field>
        <Field><FieldLabel htmlFor="sprint-readiness">Estimated days until ready for the exam</FieldLabel><Input id="sprint-readiness" type="number" min="0" max="365" value={readiness} readOnly={readOnly} onChange={(event) => setReadiness(event.target.value)} /></Field>
      </>}
      {kind === "exam" && <>
        <Field><FieldLabel htmlFor="sprint-exam-type">Exam</FieldLabel>
          <Select items={[{ value: "IELTS", label: "IELTS" }, { value: "PTE", label: "PTE" }]} value={courseType} onValueChange={(value) => value && setCourseType(value as typeof courseType)}>
            <SelectTrigger id="sprint-exam-type" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="IELTS">IELTS</SelectItem><SelectItem value="PTE">PTE</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field><FieldLabel htmlFor="sprint-exam-date">Exam date</FieldLabel>
          <Input id="sprint-exam-date" type="date" min={today} max={addDays(today, EXAM_DATE_FUTURE_DAYS)} value={examDate} onChange={(event) => setExamDate(event.target.value)} />
          <p className="text-xs text-muted-foreground">The student&apos;s counsellor, Reception and Filing are told, and Reception gets a task to collect the exam fee.</p>
        </Field>
      </>}
      {kind === "target" && <Field><FieldLabel htmlFor="sprint-target">{ielts ? "Target overall band (0–9, steps of 0.5)" : "Target overall score (10–90)"}</FieldLabel>
        <Input id="sprint-target" type="number" min={ielts ? 0 : 10} max={ielts ? 9 : 90} step={ielts ? 0.5 : 1} value={target} onChange={(event) => setTarget(event.target.value)} placeholder={ielts ? "e.g. 6.5" : "e.g. 65"} />
      </Field>}
    </FormDialog>
  );
}
