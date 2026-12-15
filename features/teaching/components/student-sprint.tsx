"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowLeft, CalendarCheck2, CalendarDays, CircleStop, Flag, Hourglass, NotebookPen, RotateCcw, Siren, TrendingUp } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { StatCard } from "@/components/resuable-components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePermission } from "@/hooks/use-permission";
import { useSessionUser } from "@/providers/permission-provider";
import { cn } from "@/lib/utils";
import { FINISHED_APPLICATION_STATUSES } from "@/features/client-profile/rules";

import { examCountdown, type TeachingDay, type TeachingStudent } from "../api/use-teaching";
import { MockTests } from "./mock-tests";
import { RecordDialog, type RecordKind } from "./record-dialog";
import { StopSprintDialog, useSprintStatus } from "./stop-sprint-dialog";

const shortDate = (date: string) => format(new Date(date + "T00:00:00"), "d MMM");

/** One student's 10-day sprint: where they are, attendance tiles, mock scores and the private log. */
export function StudentSprint({ row, today, backHref }: { row: TeachingStudent; today: string; backHref: string }) {
  const canRecord = usePermission("TEACHING_RECORD");
  const [edit, setEdit] = useState<{ kind: RecordKind; day?: TeachingDay }>();
  const [stopping, setStopping] = useState(false);
  const status = useSprintStatus(row.id);
  const stopped = row.status === "CANCELLED";
  const writable = canRecord && row.branch.isActive && row.status !== "CANCELLED" &&
    !FINISHED_APPLICATION_STATUSES.some((status) => status === row.applicationStatus);
  const admin = useSessionUser().roles.includes("ADMIN");
  // Private logs: any working day so far. Attendance: today only (locked after the day; Admin may correct).
  const canEditDay = (day: TeachingDay) => writable && !day.off && day.date <= today;
  const canMarkDay = (day: TeachingDay) => canEditDay(day) && (day.date === today || admin);
  // A past day nobody marked may only be recorded as "no class" (owner's rule, 15 Dec).
  const canMarkOff = (day: TeachingDay) => canEditDay(day) && day.date < today && !day.attendance;
  const canOpenDay = (day: TeachingDay) => canMarkDay(day) || canMarkOff(day);
  const logDays = row.days.filter(canEditDay);
  const countdown = examCountdown(row.finalExamDate, today);
  const { sprint } = row;

  return (
    <div className="space-y-5">
      <Container>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Button variant="ghost" size="icon" nativeButton={false} render={<Link href={backHref} />} aria-label="Back to Teaching">
              <ArrowLeft className="size-4" />
            </Button>
            <InitialsAvatar text={row.studentName} />
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
                {row.studentName || "Unnamed student"}
                <Badge variant={row.courseType === "IELTS" ? "success" : "info"}>{row.courseType}</Badge>
                {row.parentContactOpen > 0 && <Badge variant="warning">Parents to call</Badge>}
              </h1>
              <p className="text-sm text-muted-foreground">
                {row.applicationCode} · {row.branch.name} · Teacher {row.teacher.name} · {shortDate(row.startDate)} – {shortDate(row.endDate)}
              </p>
            </div>
          </div>
          {writable && <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={logDays.length === 0} onClick={() => setEdit({ kind: "progress" })}><NotebookPen className="size-4" /> Private log</Button>
            <Button size="sm" onClick={() => setEdit({ kind: "exam" })}><CalendarCheck2 className="size-4" /> {row.finalExamDate ? "Change exam date" : "Book exam"}</Button>
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setStopping(true)}><CircleStop className="size-4" /> Stop sprint</Button>
          </div>}
          {stopped && admin && canRecord && row.branch.isActive && (
            <Button variant="outline" size="sm" disabled={status.isPending} onClick={() => status.mutate({ action: "resume" })}><RotateCcw className="size-4" /> Resume sprint</Button>
          )}
        </div>

        {stopped && (
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-border/80 bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            <CircleStop className="mt-0.5 size-4 shrink-0" />
            Sprint stopped{row.stoppedAt ? ` on ${format(new Date(row.stoppedAt), "d MMM yyyy")}` : ""}{row.stopReason ? `: ${row.stopReason}` : ""}. Nothing more can be recorded{admin ? "; Admin can resume it" : ""}.
          </p>
        )}
        {row.urgentPrepOpen && !stopped && (
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
            <Siren className="mt-0.5 size-4 shrink-0" />
            Urgent prep: Filing says this student&apos;s language score is the only thing blocking the file. See Action center → Teaching.
          </p>
        )}
        {sprint.phase === "completed" && !stopped && (
          <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300">
            Sprint completed: attendance {row.attendancePercent ?? 0}%
            {row.latestMock ? ` · latest mock ${row.latestMock.overall}` : ""}
            {row.readiness !== null ? ` · ready in about ${row.readiness} day(s)` : ""}
            {row.finalExamDate ? ` · exam ${row.finalExamDate}` : " · exam not booked yet"}
          </p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard icon={CalendarDays} label="Sprint" value={stopped ? "Stopped" : sprint.phase === "upcoming" ? "Not started" : sprint.phase === "completed" ? "Completed" : `Day ${sprint.day} of 10`} hint={sprint.phase === "upcoming" ? `Starts ${shortDate(row.startDate)}` : `Ends ${shortDate(row.endDate)}`} />
          <StatCard icon={TrendingUp} label="Attendance" value={row.attendancePercent === null ? "—" : `${row.attendancePercent}%`}
            hint={row.workingSoFar === 0 ? "No class days yet" : [`${row.present} of ${row.workingSoFar} days present`, row.absences ? `${row.absences} absent` : null, row.unmarked ? `${row.unmarked} not marked` : null, row.noClass ? `${row.noClass} no class` : null].filter(Boolean).join(" · ")}
            tone={row.absences >= 2 || row.unmarked > 0 ? "warning" : "neutral"} />
          <StatCard icon={CalendarCheck2} label="Exam" value={row.finalExamDate ? shortDate(row.finalExamDate) : "Not booked"} hint={countdown ?? "Book it when the student is ready"} />
          <StatCard icon={Hourglass} label="Ready in" value={row.readiness === null ? "—" : `${row.readiness} day(s)`} hint="From your latest private log" />
        </div>
      </Container>

      <Container>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">10-day attendance</h2>
            <p className="text-sm text-muted-foreground">Mark today&apos;s attendance, class mode or a discipline flag. Past days are locked{admin ? " (Admin can still correct them)" : "; a day not marked can only be set to no class"}.</p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <Legend className="bg-emerald-500" label="Present" />
            <Legend className="bg-rose-500" label="Absent" />
            <Legend className="border border-dashed border-muted-foreground/60" label="Not marked" />
            <Legend className="bg-muted" label="Off day / no class" />
          </div>
        </div>
        <ol className="grid grid-cols-5 gap-2 lg:grid-cols-10">
          {row.days.map((day) => (
            <li key={day.date}>
              <DayTile day={day} today={today} editable={canOpenDay(day)} onOpen={() => setEdit({ kind: "attendance", day })} />
            </li>
          ))}
        </ol>
      </Container>

      <MockTests row={row} today={today} writable={writable} onSetTarget={() => setEdit({ kind: "target" })} />

      <Container>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Private progress log</h2>
            <p className="text-sm text-muted-foreground">Daily strategy, strong and weak areas. Only the teacher and Admin can read it.</p>
          </div>
          {writable && <Button size="sm" variant="outline" disabled={logDays.length === 0} onClick={() => setEdit({ kind: "progress" })}><NotebookPen className="size-4" /> Write log</Button>}
        </div>
        {row.progressTimeline.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No log entries yet.</p>
        ) : (
          <ol className="relative space-y-4 border-l border-border/70 pl-5">
            {[...row.progressTimeline].reverse().map((log) => (
              <li key={log.date} className="relative">
                <span className="absolute -left-[25px] top-1.5 size-2.5 rounded-full bg-primary" aria-hidden />
                <p className="text-xs font-medium text-muted-foreground">
                  {shortDate(log.date)}{log.estimatedDaysToTest !== null ? ` · ready in about ${log.estimatedDaysToTest} day(s)` : ""}
                </p>
                {log.strategyNotes && <p className="mt-1 whitespace-pre-wrap text-sm">{log.strategyNotes}</p>}
                <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                  {log.strongAreas && <p><span className="text-emerald-700 dark:text-emerald-400">Strong:</span> {log.strongAreas}</p>}
                  {log.weakAreas && <p><span className="text-rose-700 dark:text-rose-400">Weak:</span> {log.weakAreas}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Container>

      {stopping && <StopSprintDialog enrollmentId={row.id} studentName={row.studentName || "This student"} onClose={() => setStopping(false)} />}
      {edit && <RecordDialog row={row} kind={edit.kind} day={edit.day} days={logDays} today={today} onClose={() => setEdit(undefined)}
        offOnly={edit.kind === "attendance" && edit.day !== undefined && !canMarkDay(edit.day) && canMarkOff(edit.day)}
        readOnly={edit.day ? !(edit.kind === "attendance" ? canOpenDay(edit.day) : canEditDay(edit.day)) : !writable} />}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return <span className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", className)} aria-hidden />{label}</span>;
}

function DayTile({ day, today, editable, onOpen }: { day: TeachingDay; today: string; editable: boolean; onOpen: () => void }) {
  const record = day.attendance;
  const future = day.date > today;
  const noClass = record?.attendance === "OFF";
  const state = day.off ? "Off day" : future ? "Upcoming" : !record ? "Not marked" : noClass ? "No class" : record.attendance === "PRESENT" ? "Present" : "Absent";
  const mode = record && !noClass ? `${record.deliveryMode === "ONLINE" ? "Online" : "Offline"} · ${record.studyMode === "GROUP" ? "Group" : "1-on-1"}` : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!editable && !record}
      title={[`Day ${day.day} · ${day.date}`, state, mode, record?.disciplineFlag ? "Discipline flag" : null].filter(Boolean).join(" · ")}
      className={cn(
        "flex h-20 w-full flex-col justify-between rounded-lg border p-2 text-left text-xs transition-colors disabled:cursor-default",
        (day.off || noClass) && "border-transparent bg-muted text-muted-foreground",
        !day.off && future && "border-border/60 text-muted-foreground",
        !day.off && !future && !record && "border-dashed border-muted-foreground/50 hover:bg-muted/50",
        record?.attendance === "PRESENT" && "border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15",
        record?.attendance === "ABSENT" && "border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/15",
        day.date === today && "ring-2 ring-primary/50",
      )}
    >
      <span className="flex items-center justify-between font-semibold">
        Day {day.day}
        {record?.disciplineFlag && <Flag className="size-3.5 text-rose-600" aria-label="Discipline flag" />}
      </span>
      <span>
        <span className="block font-medium">{state}</span>
        <span className="block text-[11px] text-muted-foreground">{format(new Date(day.date + "T00:00:00"), "EEE d MMM")}</span>
      </span>
    </button>
  );
}
