"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, RotateCcw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { getAllBranches } from "@/features/branches/api/get-branches";
import { branchKeys } from "@/features/branches/api/branch-keys";
import { apiFetch } from "@/lib/api-fetch";
import { SETTINGS, SETTING_GROUPS, WEEKDAY_LABELS, type SettingGroup, type SettingKey } from "@/lib/settings/registry";
import type { SettingView } from "@/lib/settings/settings";
import { cn } from "@/lib/utils";

const COMPANY = "company";
const settingsKeys = {
  all: ["app-settings"] as const,
  scope: (scope: string) => ["app-settings", scope] as const,
};

/**
 * Settings → General. Pick "Company default" (applies to every branch that has no value of its own)
 * or one branch (its own values; anything not changed follows the company). Built from the
 * registry, so a new setting is a new row here without other changes.
 */
export function GeneralSettings() {
  const [scope, setScope] = React.useState<string>(COMPANY);
  const branches = useQuery({ queryKey: [...branchKeys.all, "options", "all"], queryFn: getAllBranches, retry: false });
  const branchId = scope === COMPANY ? null : scope;
  const branchName = branches.data?.find((branch) => branch.id === branchId)?.name ?? null;

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: settingsKeys.scope(scope),
    queryFn: async () => (await apiFetch<SettingView[]>(`/api/settings${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ""}`)).data,
    retry: false,
  });

  const scopeOptions = [
    { value: COMPANY, label: "Company default (all branches)" },
    ...(branches.data ?? []).map((branch) => ({ value: branch.id, label: branch.isActive ? branch.name : `${branch.name} (inactive)` })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/80 text-muted-foreground">
            <Building2 className="size-4" />
          </span>
          <div>
            <p className="text-sm font-medium">{branchId ? `Settings for ${branchName ?? "this branch"}` : "Company default"}</p>
            <p className="text-xs text-muted-foreground">
              {branchId
                ? "Change a value to make it different for this branch. Anything you don't change follows the company default."
                : "Applies to every branch that has no value of its own."}
            </p>
          </div>
        </div>
        <Select items={scopeOptions} value={scope} onValueChange={(value) => value && setScope(value)}>
          <SelectTrigger className="w-full sm:w-72" aria-label="Apply settings to">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {scopeOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isPending ? (
        <div className="flex justify-center p-10 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-2 p-10 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Unable to load settings.</p>
          {error instanceof Error && error.message && <p className="max-w-md text-center">{error.message}</p>}
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        (Object.keys(SETTING_GROUPS) as SettingGroup[]).map((group) => (
          <section key={group} className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
            <header className="border-b border-border/60 px-5 py-4 sm:px-6">
              <h2 className="text-base font-semibold tracking-tight">{SETTING_GROUPS[group].label}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{SETTING_GROUPS[group].description}</p>
            </header>
            <div className="divide-y divide-border/60">
              {data
                .filter((setting) => SETTINGS[setting.key].group === group)
                .map((setting) => (
                  // Remount when the scope or saved value changes, so the draft starts from it.
                  <SettingRow key={`${scope}:${setting.key}:${JSON.stringify(setting.value)}`} setting={setting} branchId={branchId} />
                ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function SourceBadge({ setting, branchId }: { setting: SettingView; branchId: string | null }) {
  if (branchId) {
    return setting.source === "branch" ? <Badge variant="secondary">This branch</Badge> : <Badge variant="outline">Company default</Badge>;
  }
  return setting.source === "company" ? <Badge variant="secondary">Changed</Badge> : null;
}

function SettingRow({ setting, branchId }: { setting: SettingView; branchId: string | null }) {
  const queryClient = useQueryClient();
  const definition = SETTINGS[setting.key];
  const [draft, setDraft] = React.useState<unknown>(setting.value);
  const dirty = JSON.stringify(draft) !== JSON.stringify(setting.value);
  const check = definition.schema.safeParse(draft);
  // What "reset" means here: a branch goes back to the company value; the company to the default.
  const ownValue = branchId ? setting.source === "branch" : setting.source === "company";

  const save = useMutation({
    mutationFn: async (body: { key: SettingKey; branchId: string | null; value?: unknown; reset?: true }) =>
      (await apiFetch("/api/settings", { method: "PATCH", body: JSON.stringify(body) })).data,
    onSuccess: async (_data, body) => {
      // A company change also changes every branch that follows it.
      await queryClient.invalidateQueries({ queryKey: settingsKeys.all });
      toast.add({ type: "success", title: body.reset ? (branchId ? "Follows the company default" : "Back to default") : "Saved", description: definition.label });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not save", description: error.message }),
  });

  return (
    <div className="grid gap-3 px-5 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center lg:gap-8">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {definition.label}
          <SourceBadge setting={setting} branchId={branchId} />
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{definition.description}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        <SettingInput kind={definition.kind} value={draft} onChange={setDraft} />
        <div className="flex shrink-0 items-center gap-1.5">
          {ownValue && !dirty && (
            <Button
              variant="ghost"
              size="sm"
              disabled={save.isPending}
              onClick={() => save.mutate({ key: setting.key, branchId, reset: true })}
              title={branchId ? "Use the company default for this branch" : "Back to the default"}
            >
              <RotateCcw className="size-3.5" /> {branchId ? "Use company" : "Default"}
            </Button>
          )}
          {dirty && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setDraft(setting.value)}>
                Cancel
              </Button>
              <Button size="sm" disabled={!check.success || save.isPending} onClick={() => save.mutate({ key: setting.key, branchId, value: draft })}>
                {save.isPending ? <Loader2 className="size-3.5 animate-spin" /> : branchId ? "Save for branch" : "Save"}
              </Button>
            </>
          )}
        </div>
      </div>
      {dirty && !check.success && <p className="text-xs text-destructive lg:col-span-2 lg:text-right">{check.error.issues[0]?.message}</p>}
    </div>
  );
}

const SUFFIX: Partial<Record<(typeof SETTINGS)[SettingKey]["kind"], string>> = {
  minutes: "min",
  hours: "hours",
  days: "days",
  count: "times",
  percent: "%",
};

function SettingInput({ kind, value, onChange }: { kind: (typeof SETTINGS)[SettingKey]["kind"]; value: unknown; onChange: (value: unknown) => void }) {
  if (kind === "shift") {
    const shift = value as { start: string; end: string };
    return (
      <div className="flex items-center gap-2">
        <Input type="time" aria-label="Start" className="w-32" value={shift.start} onChange={(event) => onChange({ ...shift, start: event.target.value })} />
        <span className="text-sm text-muted-foreground">to</span>
        <Input type="time" aria-label="End" className="w-32" value={shift.end} onChange={(event) => onChange({ ...shift, end: event.target.value })} />
      </div>
    );
  }

  if (kind === "weekdays") {
    const days = value as number[];
    return (
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days off">
        {WEEKDAY_LABELS.map((label, day) => {
          const off = days.includes(day);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={off}
              onClick={() => onChange(off ? days.filter((item) => item !== day) : [...days, day].sort())}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs transition-colors",
                off ? "border-foreground/80 bg-foreground text-background" : "border-border/80 text-muted-foreground hover:text-foreground",
              )}
            >
              {label.slice(0, 3)}
            </button>
          );
        })}
      </div>
    );
  }

  const number = value as number;
  return (
    <div className="flex items-center gap-2">
      {kind === "money" && <span className="text-sm text-muted-foreground">₹</span>}
      <Input
        type="number"
        inputMode="decimal"
        className="w-32"
        value={Number.isFinite(number) ? number : ""}
        onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))}
      />
      {SUFFIX[kind] && <span className="text-sm text-muted-foreground">{SUFFIX[kind]}</span>}
    </div>
  );
}
