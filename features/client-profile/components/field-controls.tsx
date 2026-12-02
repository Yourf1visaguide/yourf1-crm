"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { displayValue, getPath, setPath, type FieldDef, type Values } from "../fields";

const NONE = "__none__";
const SPAN: Record<1 | 2 | 3, string> = { 1: "", 2: "sm:col-span-2", 3: "sm:col-span-2 lg:col-span-3" };

export type FieldErrors = Record<string, string>;

/** Small uppercase label used across the profile (one typographic voice). */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground", className)}>{children}</p>;
}

// ------------------------------------------------------------------------------ read view

/** Label / value grid. Empty values show a quiet dash, never "null". */
export function ValueGrid({ fields, values, className }: { fields: FieldDef[]; values: Values; className?: string }) {
  const visible = fields.filter((field) => !field.showIf || field.showIf(values));
  return (
    <dl className={cn("grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {visible.map((field) => {
        const text = displayValue(field, getPath(values, field.key));
        return (
          <div key={field.key} className={cn("min-w-0", SPAN[field.span ?? 1])}>
            <dt className="text-xs text-muted-foreground">{field.label}</dt>
            <dd className={cn("mt-1 break-words text-sm", field.mono && "font-mono text-[13px] tracking-tight", !text && "text-muted-foreground/60")}>{text ?? "—"}</dd>
          </div>
        );
      })}
    </dl>
  );
}

// ------------------------------------------------------------------------------ edit

function FieldControl({ field, value, onChange, invalid, id }: { field: FieldDef; value: unknown; onChange: (value: unknown) => void; invalid: boolean; id: string }) {
  const text = value === null || value === undefined ? "" : String(value);
  const common = { id, "aria-invalid": invalid || undefined };

  switch (field.kind) {
    case "switch":
      return (
        <div className="flex h-9 items-center">
          <Switch id={id} checked={value === true} onCheckedChange={(checked) => onChange(checked)} />
        </div>
      );
    case "textarea":
      return <Textarea {...common} value={text} onChange={(event) => onChange(event.target.value)} rows={3} />;
    case "select": {
      const items = [{ value: NONE, label: "Not set" }, ...(field.options ?? [])];
      return (
        <Select items={items} value={text || NONE} onValueChange={(next) => onChange(!next || next === NONE ? null : next)}>
          <SelectTrigger {...common} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {items.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    default:
      return (
        <Input
          {...common}
          type={field.kind === "decimal" || field.kind === "number" ? "text" : field.kind}
          inputMode={field.kind === "decimal" ? "decimal" : field.kind === "number" ? "numeric" : undefined}
          value={text}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
          className={cn(field.mono && "font-mono")}
        />
      );
  }
}

/** Edit form for an object (dotted keys write into nested objects). */
export function FieldsEditor({ fields, values, onChange, errors, idPrefix }: { fields: FieldDef[]; values: Values; onChange: (values: Values) => void; errors: FieldErrors; idPrefix: string }) {
  return (
    <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields
        .filter((field) => !field.showIf || field.showIf(values))
        .map((field) => {
          const id = `${idPrefix}-${field.key}`;
          const error = errors[field.key];
          return (
            <div key={field.key} className={cn("min-w-0 space-y-1.5", SPAN[field.span ?? 1])}>
              <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
                {field.label}
              </label>
              <FieldControl id={id} field={field} value={getPath(values, field.key)} invalid={Boolean(error)} onChange={(value) => onChange(setPath(values, field.key, value))} />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          );
        })}
    </div>
  );
}

/** Edit form for a list (education, tests...): one bordered row per item, add / remove. */
export function ListEditor({
  fields,
  rows,
  onChange,
  errors,
  idPrefix,
  addLabel,
  newRow,
  rowTitle,
}: {
  fields: FieldDef[];
  rows: Values[];
  onChange: (rows: Values[]) => void;
  errors: FieldErrors;
  idPrefix: string;
  addLabel: string;
  newRow: () => Values;
  rowTitle: (row: Values, index: number) => string;
}) {
  return (
    <div className="space-y-3">
      {rows.length === 0 && <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Nothing added yet.</p>}
      {rows.map((row, index) => {
        const rowErrors = Object.fromEntries(
          Object.entries(errors)
            .filter(([key]) => key.startsWith(`${index}.`))
            .map(([key, message]) => [key.slice(String(index).length + 1), message]),
        );
        return (
          <div key={(row.id as string) ?? `new-${index}`} className="rounded-xl border bg-muted/20 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="truncate text-sm font-medium">{rowTitle(row, index)}</p>
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, position) => position !== index))}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-3.5" /> Remove
              </button>
            </div>
            <FieldsEditor fields={fields} values={row} errors={rowErrors} idPrefix={`${idPrefix}-${index}`} onChange={(next) => onChange(rows.map((item, position) => (position === index ? next : item)))} />
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => onChange([...rows, newRow()])}
        className="inline-flex items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
      >
        <Plus className="size-4" /> {addLabel}
      </button>
    </div>
  );
}
