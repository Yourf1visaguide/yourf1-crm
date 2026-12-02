"use client";

import * as React from "react";
import { Loader2, Lock, PencilLine, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api-client-response";
import { cn } from "@/lib/utils";

import { useQueryClient } from "@tanstack/react-query";

import { profileKeys, useSaveSection } from "../api/use-profile";
import { cleanObject, displayValue, isEmptyObject, type FieldDef, type Values } from "../fields";
import { SECTION_SCHEMAS, type EditableSection } from "../schemas";
import { Eyebrow, FieldsEditor, ListEditor, ValueGrid, type FieldErrors } from "./field-controls";

/** Card frame shared by every profile block: quiet border, eyebrow + title, one action. */
export function SectionCard({
  icon: Icon,
  eyebrow,
  title,
  action,
  children,
  className,
  id,
}: {
  icon?: LucideIcon;
  eyebrow?: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("rounded-2xl border border-border/80 bg-card", className)}>
      <header className="flex items-start justify-between gap-4 border-b border-border/60 px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 text-muted-foreground">
              <Icon className="size-4" strokeWidth={1.75} />
            </span>
          )}
          <div className="min-w-0">
            {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
            <h2 className="truncate text-[15px] font-semibold tracking-tight">{title}</h2>
          </div>
        </div>
        {action}
      </header>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}

/** A section this person may not open: say so plainly instead of hiding it. */
export function LockedSection({ icon, title, who }: { icon: LucideIcon; title: string; who: string }) {
  return (
    <SectionCard icon={icon} title={title}>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Lock className="size-3.5" /> Visible to {who}.
      </p>
    </SectionCard>
  );
}

type Common = { section: EditableSection; title: string; eyebrow?: string; icon: LucideIcon; clientId: string; version?: string; canEdit: boolean; values: Values };
type ObjectConfig = Common & { kind: "object"; groups: { title?: string; fields: FieldDef[] }[]; toPayload?: (values: Values) => Values; isEmpty?: (values: Values) => boolean };
type ListConfig = Common & { kind: "list"; listKey: "members" | "records"; fields: FieldDef[]; addLabel: string; rowTitle: (row: Values) => string; newRow: () => Values; emptyText: string };

/** Maps zod issues to field keys ("passport.expiryDate", or "2.percentage" for list row 2). */
function issuesToErrors(issues: { path: PropertyKey[]; message: string }[], listKey?: string): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const path = issue.path.map(String);
    const key = listKey && path[0] === listKey ? path.slice(1).join(".") : path.join(".");
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** One editable profile section: read view, edit form, save with conflict protection. */
export function ProfileSection(config: ObjectConfig | ListConfig) {
  const [draft, setDraft] = React.useState<Values | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [problem, setProblem] = React.useState<{ message: string; stale: boolean } | null>(null);
  const save = useSaveSection(config.clientId);
  const queryClient = useQueryClient();
  const editing = draft !== null;

  function start() {
    setErrors({});
    setProblem(null);
    setDraft(structuredClone(config.values));
  }

  function cancel() {
    setDraft(null);
    setErrors({});
    setProblem(null);
  }

  async function submit() {
    if (!draft || !config.version) return;
    const payload =
      config.kind === "object"
        ? (config.toPayload ?? ((values: Values) => cleanObject(config.groups.flatMap((group) => group.fields), values)))(draft)
        : { [config.listKey]: ((draft[config.listKey] as Values[]) ?? []).map((row) => ({ ...(row.id ? { id: row.id } : {}), ...cleanObject(config.fields, row) })) };

    const parsed = SECTION_SCHEMAS[config.section].safeParse(payload);
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues, config.kind === "list" ? config.listKey : undefined));
      setProblem({ message: "Please check the highlighted fields.", stale: false });
      return;
    }
    try {
      await save.mutateAsync({ section: config.section, version: config.version, data: payload });
      cancel();
    } catch (error) {
      const stale = error instanceof ApiClientError && error.code === "STALE_EDIT";
      setProblem({ message: error instanceof Error ? error.message : "Could not save.", stale });
    }
  }

  const action = config.canEdit ? (
    editing ? null : (
      <Button variant="ghost" size="sm" onClick={start} className="-mr-2 text-muted-foreground hover:text-foreground">
        <PencilLine className="size-3.5" /> Edit
      </Button>
    )
  ) : null;

  return (
    <SectionCard icon={config.icon} eyebrow={config.eyebrow} title={config.title} action={action} id={`section-${config.section}`}>
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="space-y-6"
        >
          {config.kind === "object" ? (
            config.groups.map((group) => (
              <div key={group.title ?? "main"} className="space-y-3">
                {group.title && config.groups.length > 1 && <Eyebrow>{group.title}</Eyebrow>}
                <FieldsEditor fields={group.fields} values={draft} errors={errors} onChange={setDraft} idPrefix={config.section} />
              </div>
            ))
          ) : (
            <ListEditor
              fields={config.fields}
              rows={(draft[config.listKey] as Values[]) ?? []}
              onChange={(rows) => setDraft({ ...draft, [config.listKey]: rows })}
              errors={errors}
              idPrefix={config.section}
              addLabel={config.addLabel}
              newRow={config.newRow}
              rowTitle={(row, index) => config.rowTitle(row) || `Entry ${index + 1}`}
            />
          )}

          {problem && (
            <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm", problem.stale ? "border-amber-500/30 bg-amber-500/5" : "border-destructive/30 bg-destructive/5 text-destructive")}>
              <span>{problem.message}</span>
              {problem.stale && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void queryClient.invalidateQueries({ queryKey: [...profileKeys.all, config.clientId] });
                    cancel();
                  }}
                >
                  Reload their changes
                </Button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-border/60 pt-4">
            <Button type="button" variant="ghost" onClick={cancel} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="size-4 animate-spin" />} Save changes
            </Button>
          </div>
        </form>
      ) : config.kind === "object" ? (
        (config.isEmpty ?? isEmptyObject)(config.values) ? (
          <p className="text-sm text-muted-foreground">Nothing recorded yet.{config.canEdit ? " Use Edit to add details." : ""}</p>
        ) : (
          <div className="space-y-6">
            {config.groups.map((group) => (
              <div key={group.title ?? "main"} className="space-y-3">
                {group.title && config.groups.length > 1 && <Eyebrow>{group.title}</Eyebrow>}
                <ValueGrid fields={group.fields} values={config.values} />
              </div>
            ))}
          </div>
        )
      ) : (
        <RecordList config={config} />
      )}
    </SectionCard>
  );
}

/** Read view of a list: one line per record, key facts after the title. */
function RecordList({ config }: { config: ListConfig }) {
  const rows = (config.values[config.listKey] as Values[]) ?? [];
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{config.emptyText}</p>;
  return (
    <ul className="divide-y divide-border/60">
      {rows.map((row, index) => {
        const facts = config.fields
          .filter((field) => (!field.showIf || field.showIf(row)) && field.kind !== "switch")
          .map((field) => ({ field, text: displayValue(field, row[field.key]) }))
          .filter((item) => item.text && item.text !== config.rowTitle(row));
        return (
          <li key={(row.id as string) ?? index} className="py-3 first:pt-0 last:pb-0">
            <p className="text-sm font-medium">{config.rowTitle(row) || `Entry ${index + 1}`}</p>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {facts.map(({ field, text }) => (
                <span key={field.key}>
                  {field.label} <span className={cn("text-foreground", field.mono && "font-mono")}>{text}</span>
                </span>
              ))}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
