"use client";

import { useState } from "react";
import { format } from "date-fns";
import { ClipboardList, Plus, Target, Trash2 } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useConfirmDialogStore } from "@/store/confirm-dialog-store";

import { formatScore, useTeachingRecord, type TeachingStudent } from "../api/use-teaching";
import { ieltsOverall, validScore } from "../schemas";

type Mock = TeachingStudent["mockTests"][number];
const SECTIONS = ["listening", "reading", "writing", "speaking"] as const;
const SECTION_LABEL: Record<(typeof SECTIONS)[number], string> = { listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking" };

/** Practice test scores during the sprint: a small trend chart against the target, and the table. */
export function MockTests({ row, today, writable, onSetTarget }: { row: TeachingStudent; today: string; writable: boolean; onSetTarget: () => void }) {
  const [adding, setAdding] = useState(false);
  const remove = useTeachingRecord(row.id, "Mock test deleted");
  const openConfirm = useConfirmDialogStore((state) => state.openConfirm);
  const course = row.courseType;
  const ordered = [...row.mockTests].sort((a, b) => a.testDate.localeCompare(b.testDate));

  return (
    <section className="rounded-xl border border-border/70 bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Mock tests</h2>
          <p className="text-sm text-muted-foreground">
            {course} practice scores{row.targetScore !== null ? ` · target ${formatScore(row.targetScore, course)}` : " · no target set"}
          </p>
        </div>
        {writable && <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={onSetTarget}><Target className="size-4" /> {row.targetScore !== null ? "Change target" : "Set target"}</Button>
          <Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" /> Add mock test</Button>
        </div>}
      </header>

      {ordered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-muted-foreground">
          <ClipboardList className="size-7" strokeWidth={1.5} />
          <p className="text-sm">No mock tests yet. Add the first practice test to see progress towards the target.</p>
        </div>
      ) : (
        <div className="space-y-4 p-5">
          {ordered.length > 1 && <ScoreChart mocks={ordered} target={row.targetScore} course={course} />}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border/60">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  {SECTIONS.map((section) => <th key={section} className="py-2 pr-3 font-medium">{SECTION_LABEL[section]}</th>)}
                  <th className="py-2 pr-3 font-medium">Overall</th>
                  <th className="py-2 pr-3 font-medium">Note</th>
                  {writable && <th className="py-2" />}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {[...ordered].reverse().map((mock) => (
                  <tr key={mock.id} className="border-b border-border/40 last:border-0">
                    <td className="py-2 pr-3 whitespace-nowrap">{format(new Date(mock.testDate + "T00:00:00"), "d MMM")}</td>
                    {SECTIONS.map((section) => <td key={section} className="py-2 pr-3">{formatScore(mock[section], mock.courseType)}</td>)}
                    <td className="py-2 pr-3 font-semibold">
                      {formatScore(mock.overall, mock.courseType)}
                      {row.targetScore !== null && mock.overall >= row.targetScore && <span className="ml-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">✓ target</span>}
                    </td>
                    <td className="max-w-48 truncate py-2 pr-3 text-muted-foreground" title={mock.note ?? undefined}>{mock.note ?? "—"}</td>
                    {writable && <td className="py-2 text-right">
                      <Button variant="ghost" size="icon-sm" aria-label="Delete mock test" onClick={() => openConfirm({
                        title: "Delete this mock test?", description: `The ${course} practice test of ${mock.testDate} will be removed.`,
                        confirmLabel: "Delete", variant: "destructive",
                        onConfirm: async () => { await remove.mutateAsync({ type: "mock_delete", id: mock.id }); },
                      })}><Trash2 className="size-4" /></Button>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {adding && <MockTestDialog row={row} today={today} onClose={() => setAdding(false)} />}
    </section>
  );
}

/**
 * Overall score per mock test, oldest → newest, with the target as a dashed reference line.
 * One series: one hue (the primary colour), no legend; the table above-right holds every number.
 */
function ScoreChart({ mocks, target, course }: { mocks: Mock[]; target: number | null; course: "IELTS" | "PTE" }) {
  const width = 560;
  const height = 160;
  const pad = { top: 16, right: 56, bottom: 26, left: 32 };
  const [min, max] = course === "IELTS" ? [Math.max(0, Math.min(...mocks.map((m) => m.overall), target ?? 9) - 1), 9] : [Math.max(10, Math.min(...mocks.map((m) => m.overall), target ?? 90) - 10), 90];
  const x = (index: number) => pad.left + (index * (width - pad.left - pad.right)) / Math.max(1, mocks.length - 1);
  const y = (value: number) => pad.top + ((max - value) * (height - pad.top - pad.bottom)) / (max - min);
  const ticks = course === "IELTS" ? [min, (min + max) / 2, max].map((value) => Math.round(value * 2) / 2) : [min, Math.round((min + max) / 2), max];
  const path = mocks.map((mock, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(mock.overall)}`).join(" ");

  return (
    <figure className="text-primary">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`Overall ${course} score over ${mocks.length} mock tests${target !== null ? `, target ${target}` : ""}`}>
        {/* Recessive grid */}
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
            <text x={pad.left - 6} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px]">{formatScore(tick, course)}</text>
          </g>
        ))}
        {target !== null && target >= min && (
          <g>
            <line x1={pad.left} x2={width - pad.right} y1={y(target)} y2={y(target)} className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="4 4" />
            <text x={width - pad.right + 6} y={y(target)} dy="0.32em" className="fill-muted-foreground text-[10px]">Target {formatScore(target, course)}</text>
          </g>
        )}
        <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {mocks.map((mock, index) => (
          <g key={mock.id}>
            {/* Bigger invisible hit target for the hover tooltip */}
            <circle cx={x(index)} cy={y(mock.overall)} r={12} fill="transparent">
              <title>{`${format(new Date(mock.testDate + "T00:00:00"), "d MMM")}: overall ${formatScore(mock.overall, course)} (L ${formatScore(mock.listening, course)} · R ${formatScore(mock.reading, course)} · W ${formatScore(mock.writing, course)} · S ${formatScore(mock.speaking, course)})`}</title>
            </circle>
            <circle cx={x(index)} cy={y(mock.overall)} r={4.5} fill="currentColor" className="stroke-card pointer-events-none" strokeWidth={2} />
            <text x={x(index)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">{format(new Date(mock.testDate + "T00:00:00"), "d MMM")}</text>
          </g>
        ))}
        {/* Direct label on the latest point only */}
        <text x={x(mocks.length - 1) + 8} y={y(mocks[mocks.length - 1].overall)} dy="-0.6em" className="fill-foreground text-[11px] font-semibold">
          {formatScore(mocks[mocks.length - 1].overall, course)}
        </text>
      </svg>
      <figcaption className="sr-only">Overall score trend. Every score is listed in the table.</figcaption>
    </figure>
  );
}

function MockTestDialog({ row, today, onClose }: { row: TeachingStudent; today: string; onClose: () => void }) {
  const save = useTeachingRecord(row.id, "Mock test saved");
  const course = row.courseType;
  const ielts = course === "IELTS";
  const [date, setDate] = useState(today);
  const [scores, setScores] = useState<Record<(typeof SECTIONS)[number], string>>({ listening: "", reading: "", writing: "", speaking: "" });
  const [overall, setOverall] = useState("");
  const [note, setNote] = useState("");
  const values = SECTIONS.map((section) => Number(scores[section]));
  const complete = SECTIONS.every((section) => scores[section] !== "") && values.every((value) => validScore(course, value));
  const computed = ielts && complete ? ieltsOverall(values as [number, number, number, number]) : null;
  const overallValue = ielts ? computed : overall === "" ? null : Number(overall);
  const valid = complete && overallValue !== null && validScore(course, overallValue) && date >= row.startDate && date <= today;

  return (
    <FormDialog open onOpenChange={onClose} title={`Add ${course} mock test`} description={row.studentName}
      submitLabel="Save mock test" pending={save.isPending} submitDisabled={!valid}
      onSubmit={() => save.mutate({ type: "mock", date, courseType: course, listening: values[0], reading: values[1], writing: values[2], speaking: values[3],
        overall: ielts ? null : overallValue, note: note.trim() || undefined }, { onSuccess: onClose })}>
      <Field><FieldLabel htmlFor="mock-date">Test date</FieldLabel>
        <Input id="mock-date" type="date" min={row.startDate} max={today} value={date} onChange={(event) => setDate(event.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {SECTIONS.map((section) => (
          <Field key={section}><FieldLabel htmlFor={"mock-" + section}>{SECTION_LABEL[section]}</FieldLabel>
            <Input id={"mock-" + section} type="number" inputMode="decimal" min={ielts ? 0 : 10} max={ielts ? 9 : 90} step={ielts ? 0.5 : 1}
              value={scores[section]} onChange={(event) => setScores((current) => ({ ...current, [section]: event.target.value }))} />
          </Field>
        ))}
      </div>
      {ielts ? (
        <p className="text-sm">Overall band: <span className="font-semibold tabular-nums">{computed !== null ? computed.toFixed(1) : "—"}</span>
          <span className="text-muted-foreground"> (average of the four, rounded to the nearest half band)</span></p>
      ) : (
        <Field><FieldLabel htmlFor="mock-overall">Overall score (10–90)</FieldLabel>
          <Input id="mock-overall" type="number" min={10} max={90} step={1} value={overall} onChange={(event) => setOverall(event.target.value)} />
        </Field>
      )}
      <Field><FieldLabel htmlFor="mock-note">Note (optional)</FieldLabel>
        <Input id="mock-note" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Writing task 2 timing improved" />
      </Field>
      {complete === false && SECTIONS.some((section) => scores[section] !== "") && (
        <p className="text-xs text-muted-foreground">{ielts ? "IELTS bands are 0–9 in steps of 0.5." : "PTE scores are whole numbers from 10 to 90."}</p>
      )}
    </FormDialog>
  );
}
