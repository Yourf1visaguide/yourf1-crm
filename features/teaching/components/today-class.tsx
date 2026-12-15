"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { AlertCircle, CalendarOff, Check, Flag, Loader2, Siren, Sun, X } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { usePermission } from "@/hooks/use-permission";
import { cn } from "@/lib/utils";

import { examCountdown, useMarkNoClass, useTeachingRecord, useTodayClass, type TodayStudent } from "../api/use-teaching";

const shortDate = (date: string) => format(new Date(date + "T00:00:00"), "d MMM");

/**
 * Today's class (owner: simple daily toggles, one-click discipline flag, teacher stays focused on
 * teaching). Every student whose sprint runs today, marked in one tap each.
 */
export function TodayClass() {
  const today = useTodayClass();
  const canRecord = usePermission("TEACHING_RECORD");
  const noClass = useMarkNoClass();
  const { openConfirm } = useConfirmDialog();

  if (today.isPending) {
    return <Container><div className="space-y-3">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-24 rounded-xl" />)}</div></Container>;
  }
  if (today.isError) {
    return <Container><p className="flex items-center gap-2 text-sm text-muted-foreground"><AlertCircle className="size-4 text-destructive" /> {today.error.message}</p></Container>;
  }

  const { students } = today.data;
  const marked = students.filter((student) => student.record).length;
  const workingDay = students.some((student) => !student.offDay);
  const editable = students.filter((student) => canRecord && student.writable);
  // Earlier working days nobody marked: locked, they can only be recorded as "no class" (owner's rule, 15 Dec).
  const missed = editable.filter((student) => student.missedDays.length > 0);
  const unmarkedToday = editable.filter((student) => !student.offDay && !student.record);

  function markMissedAsNoClass() {
    const days = missed.flatMap((student) => student.missedDays.map((date) => ({ enrollmentId: student.id, date, modes: student.modes })));
    openConfirm({
      title: `Mark ${days.length} earlier day${days.length === 1 ? "" : "s"} as no class?`,
      description: "These days will count as off days (left out of attendance %). Present or Absent can no longer be recorded for them; only Admin can change them later.",
      confirmLabel: "Mark as no class",
      onConfirm: async () => { await noClass.mutateAsync(days); },
    });
  }

  function markTodayAsNoClass() {
    openConfirm({
      title: "No class today?",
      description: `${unmarkedToday.length} student${unmarkedToday.length === 1 ? "" : "s"} not marked yet will be recorded as no class today (an off day). You can still change a student to Present or Absent today.`,
      confirmLabel: "Mark as no class",
      onConfirm: async () => { await noClass.mutateAsync(unmarkedToday.map((student) => ({ enrollmentId: student.id, date: today.data!.today, modes: student.modes }))); },
    });
  }

  return (
    <Container>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Today&apos;s class</h1>
          <p className="text-sm text-muted-foreground">{format(new Date(today.data.today + "T00:00:00"), "EEEE, d MMMM")} · tap Present or Absent for each student.</p>
        </div>
        {students.length > 0 && workingDay && (
          <div className="flex items-end gap-4">
          {unmarkedToday.length > 0 && (
            <Button size="sm" variant="outline" disabled={noClass.isPending} onClick={markTodayAsNoClass}
              title="Holiday or class not held: mark everyone not marked yet as no class today">
              <CalendarOff className="size-4" /> No class today
            </Button>
          )}
          <div className="min-w-48">
            <p className="text-right text-sm font-medium tabular-nums">{marked} of {students.length} marked</p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={students.length} aria-valuenow={marked} aria-label="Students marked">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(marked / students.length) * 100}%` }} />
            </div>
          </div>
          </div>
        )}
      </div>

      {missed.length > 0 && (
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm">
            <p className="font-medium">Earlier days not marked</p>
            <p className="text-muted-foreground">
              {missed.map((student) => `${student.studentName} (${student.missedDays.map(shortDate).join(", ")})`).join(" · ")}.
              {" "}Past days are locked: they can only be recorded as no class.
            </p>
          </div>
          <Button size="sm" variant="outline" className="shrink-0" disabled={noClass.isPending} onClick={markMissedAsNoClass}>
            {noClass.isPending ? <Loader2 className="size-4 animate-spin" /> : <CalendarOff className="size-4" />} Mark as no class
          </Button>
        </div>
      )}

      {students.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
          <Sun className="size-8" strokeWidth={1.5} />
          <p className="text-sm">No sprints running today. Upcoming and finished students are under &quot;All students&quot;.</p>
        </div>
      ) : !workingDay ? (
        <p className="py-10 text-center text-sm text-muted-foreground">The office is closed today (weekly off), so there is no attendance to mark.</p>
      ) : (
        <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
          {students.map((student) => (
            <TodayRow key={student.id + (student.record ? student.record.attendance + student.record.deliveryMode + student.record.studyMode + student.record.disciplineFlag : "")}
              student={student} today={today.data.today} canRecord={canRecord && student.writable && !student.offDay} />
          ))}
        </ul>
      )}
    </Container>
  );
}

function TodayRow({ student, today, canRecord }: { student: TodayStudent; today: string; canRecord: boolean }) {
  const save = useTeachingRecord(student.id);
  const start = student.record ?? student.modes;
  const [modes, setModes] = useState({ deliveryMode: start.deliveryMode, studyMode: start.studyMode });
  const record = student.record;
  const countdown = examCountdown(student.finalExamDate, today);

  function mark(attendance: "PRESENT" | "ABSENT", next = modes) {
    save.mutate({ type: "attendance", date: today, attendance, deliveryMode: next.deliveryMode, studyMode: next.studyMode, disciplineFlag: record?.disciplineFlag ?? false });
  }

  // Changing a toggle on a day already marked saves at once; otherwise it is used when marking.
  function toggle(change: Partial<typeof modes>) {
    const next = { ...modes, ...change };
    setModes(next);
    if (record && record.attendance !== "OFF") mark(record.attendance, next);
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <InitialsAvatar text={student.studentName} size="sm" />
        <div className="min-w-0">
          <Link href={"/teaching?student=" + student.id} className="flex flex-wrap items-center gap-2 font-medium hover:underline">
            {student.studentName}
            {record?.attendance === "OFF" && <Badge variant="secondary"><CalendarOff /> No class</Badge>}
            {student.urgentPrep && <Badge variant="danger"><Siren /> Urgent prep</Badge>}
            {!student.urgentPrep && student.needsAttention && <Badge variant="warning">Parents to call</Badge>}
          </Link>
          <p className="truncate text-xs text-muted-foreground">
            {student.courseType} · Day {student.day} of 10{countdown ? ` · ${countdown}` : ""}{student.absences ? ` · ${student.absences} absence(s)` : ""}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Class" disabled={!canRecord || save.isPending} value={modes.deliveryMode}
          options={[{ value: "OFFLINE", label: "Offline" }, { value: "ONLINE", label: "Online" }]}
          onChange={(deliveryMode) => toggle({ deliveryMode })} />
        <Segmented label="Study" disabled={!canRecord || save.isPending} value={modes.studyMode}
          options={[{ value: "GROUP", label: "Group" }, { value: "SPECIAL_ATTENTION", label: "1-on-1" }]}
          onChange={(studyMode) => toggle({ studyMode })} />
      </div>

      <div className="flex items-center gap-2">
        <Button size="sm" variant={record?.attendance === "PRESENT" ? "default" : "outline"} disabled={!canRecord || save.isPending}
          className={cn(record?.attendance === "PRESENT" && "bg-emerald-600 hover:bg-emerald-600/90")} onClick={() => mark("PRESENT")}>
          <Check className="size-4" /> Present
        </Button>
        <Button size="sm" variant={record?.attendance === "ABSENT" ? "destructive" : "outline"} disabled={!canRecord || save.isPending} onClick={() => mark("ABSENT")}>
          <X className="size-4" /> Absent
        </Button>
        {/* One-click discipline flag: Reception is told to call the parents. */}
        <Button size="sm" variant={record?.disciplineFlag ? "destructive" : "ghost"} disabled={!canRecord || save.isPending || record?.attendance === "OFF"}
          aria-pressed={record?.disciplineFlag ?? false} title={record?.disciplineFlag ? "Remove the discipline flag" : "Flag behaviour or focus: Reception calls the parents"}
          onClick={() => save.mutate({ type: "discipline", date: today, flagged: !record?.disciplineFlag })}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Flag className="size-4" />} {record?.disciplineFlag ? "Flagged" : "Flag"}
        </Button>
      </div>
    </li>
  );
}

function Segmented<T extends string>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-border/80 bg-muted/40 p-0.5">
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value} disabled={disabled}
          onClick={() => value !== option.value && onChange(option.value)}
          className={cn("rounded-md px-2.5 py-1 text-xs transition-colors disabled:opacity-60",
            value === option.value ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
