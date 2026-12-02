"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { NOTIFICATION_CATEGORY_LABEL, type NotificationCategoryKey } from "@/lib/notifications/catalogue";
import { cn } from "@/lib/utils";
import { ROLES } from "@/prisma/generated/prisma/enums";

import type { NotificationRuleInput, NotificationRuleView } from "../server/notification-rules";

// Admins are a separate switch; the role list covers everyone else.
const ROLE_OPTIONS = Object.values(ROLES).filter((role) => role !== ROLES.ADMIN);
const rulesKey = ["notification-rules"] as const;

/** Settings → Notifications: who receives each event, without code changes. */
export function NotificationRulesSettings() {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: rulesKey,
    queryFn: async () => (await apiFetch<NotificationRuleView[]>("/api/notification-rules")).data,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="flex justify-center p-10 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (isError) {
    return (
      <div className="flex flex-col items-center gap-2 p-10 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Unable to load notification rules.</p>
        {/* Show the server's reason (e.g. "database not updated") instead of a generic line. */}
        {error instanceof Error && error.message && <p className="max-w-md text-center">{error.message}</p>}
        <Button variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {data.map((rule) => (
        <RuleCard key={rule.eventType} rule={rule} />
      ))}
    </div>
  );
}

function RuleCard({ rule }: { rule: NotificationRuleView }) {
  const queryClient = useQueryClient();
  const initial: NotificationRuleInput = {
    enabled: rule.enabled,
    priority: rule.priority,
    recipientRoles: rule.recipientRoles,
    includeAssignee: rule.includeAssignee,
    includeAdmins: rule.includeAdmins,
  };
  const [draft, setDraft] = React.useState<NotificationRuleInput>(initial);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  const save = useMutation({
    mutationFn: async () =>
      (await apiFetch(`/api/notification-rules/${rule.eventType}`, { method: "PUT", body: JSON.stringify(draft) })).data,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: rulesKey });
      toast.add({ type: "info", title: "Saved", description: `${rule.label}: recipients updated.` });
    },
    onError: (error) => toast.add({ title: "Could not save", description: error.message }),
  });

  function toggleRole(role: (typeof ROLE_OPTIONS)[number]) {
    setDraft((current) => ({
      ...current,
      recipientRoles: current.recipientRoles.includes(role)
        ? current.recipientRoles.filter((item) => item !== role)
        : [...current.recipientRoles, role],
    }));
  }

  return (
    <div className={cn("rounded-xl border bg-card p-4", !draft.enabled && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">{rule.label}</p>
            <span className="text-xs text-muted-foreground">{NOTIFICATION_CATEGORY_LABEL[rule.category as NotificationCategoryKey]}</span>
            {!rule.available && <Badge variant="neutral">Coming soon</Badge>}
            {rule.customised && <Badge variant="info">Customised</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{rule.description}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={draft.enabled} onCheckedChange={(enabled) => setDraft((current) => ({ ...current, enabled }))} />
          {draft.enabled ? "On" : "Off"}
        </label>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto]">
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Send to roles (in that branch)</p>
          <div className="flex flex-wrap gap-1.5">
            {ROLE_OPTIONS.map((role) => {
              const active = draft.recipientRoles.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleRole(role)}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-medium capitalize transition-colors",
                    active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                >
                  {role.toLowerCase()}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={draft.includeAssignee} onCheckedChange={(value) => setDraft((current) => ({ ...current, includeAssignee: value }))} />
            Assigned person
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={draft.includeAdmins} onCheckedChange={(value) => setDraft((current) => ({ ...current, includeAdmins: value }))} />
            Admins
          </label>
          <label className="flex items-center gap-2 text-sm">
            Priority
            <select
              value={draft.priority}
              onChange={(event) => setDraft((current) => ({ ...current, priority: event.target.value as NotificationRuleInput["priority"] }))}
              className="h-8 rounded-md border bg-background px-2 text-sm"
            >
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </label>
        </div>
      </div>

      {dirty && (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setDraft(initial)} disabled={save.isPending}>
            Reset
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
            Save
          </Button>
        </div>
      )}
    </div>
  );
}
