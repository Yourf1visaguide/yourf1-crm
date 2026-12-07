"use client";

import * as React from "react";
import { format } from "date-fns";
import { Eye, EyeOff, ExternalLink, KeyRound, Loader2, MoreHorizontal, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";

import { CopyButton } from "@/components/resuable-components/copy-button";
import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CREDENTIAL_KIND_LABEL, VISA_TYPES, credentialTitle, visaType } from "@/features/applications/visa-types";
import type { ApplicationCredentialType } from "@/prisma/generated/prisma/enums";
import { useConfirmDialogStore } from "@/store/confirm-dialog-store";

import { useCredentials, useDeleteCredential, useRevealCredential, useSaveCredential } from "../api/use-credentials";
import { createCredentialSchema, type CredentialListItem, type RevealedCredential } from "../credential-schemas";
import { Eyebrow } from "./field-controls";

// How long a revealed password stays on screen.
const REVEAL_SECONDS = 30;

/**
 * Credentials vault of the selected lead's application: client accounts (student e-mail, portals,
 * VFS, DS-160…). Filing + Admin only. Secrets are fetched only on "Reveal" (each reveal recorded).
 */
export function CredentialsPanel({ clientId, leadId }: { clientId: string; leadId: string }) {
  const list = useCredentials(clientId, leadId);
  const [editing, setEditing] = React.useState<CredentialListItem | "new" | null>(null);

  if (list.isPending) {
    return (
      <div className="flex justify-center rounded-2xl border border-border/80 bg-card p-12 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (list.isError) {
    return <div className="rounded-2xl border border-border/80 bg-card p-8 text-center text-sm text-muted-foreground">{list.error.message}</div>;
  }

  const { items, canManage, vaultReady, applicationType } = list.data;
  const visa = visaType(applicationType);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border/60 px-6 py-5">
        <div>
          <Eyebrow>{visa ? `${visa.label} · Restricted` : "Restricted"}</Eyebrow>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Credentials vault</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Accounts used for this application. Only Filing and Admin can see this. Passwords are encrypted and every reveal is recorded.
          </p>
        </div>
        {canManage && vaultReady && (
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" /> Add credential
          </Button>
        )}
      </header>

      {!vaultReady && (
        <p className="m-6 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-800 dark:text-amber-300">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          The vault&apos;s encryption key is not set up on the server yet, so credentials cannot be saved or shown. The administrator needs to add
          CREDENTIALS_ENCRYPTION_KEY.
        </p>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
          <span className="flex size-11 items-center justify-center rounded-xl border border-border/80 text-muted-foreground">
            <KeyRound className="size-5" strokeWidth={1.75} />
          </span>
          <p className="text-sm font-medium">No credentials yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">Add the student&apos;s e-mail, portal and visa-form logins here instead of notes or chats.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border/60">
          {items.map((item) => (
            <CredentialRow key={item.id} clientId={clientId} item={item} canManage={canManage && vaultReady} onEdit={() => setEditing(item)} />
          ))}
        </ul>
      )}

      {editing && (
        <CredentialDialog
          clientId={clientId}
          leadId={leadId}
          kinds={visa?.credentialKinds ?? VISA_TYPES.STUDY.credentialKinds}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function CredentialRow({ clientId, item, canManage, onEdit }: { clientId: string; item: CredentialListItem; canManage: boolean; onEdit: () => void }) {
  const reveal = useRevealCredential(clientId);
  const remove = useDeleteCredential(clientId);
  const openConfirm = useConfirmDialogStore((state) => state.openConfirm);
  const [secret, setSecret] = React.useState<RevealedCredential | null>(null);
  const [secondsLeft, setSecondsLeft] = React.useState(0);

  // Hide the secret again after 30 seconds (countdown shown on the button).
  React.useEffect(() => {
    if (!secret) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((left) => {
        if (left <= 1) {
          setSecret(null);
          return 0;
        }
        return left - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secret]);

  function show() {
    reveal.mutate(item.id, {
      onSuccess: (value) => {
        setSecret(value);
        setSecondsLeft(REVEAL_SECONDS);
      },
    });
  }

  return (
    <li className="px-6 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-muted/40 text-muted-foreground">
            <KeyRound className="size-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{credentialTitle(item.type, item.label)}</p>
            {item.url && (
              <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-xs text-primary hover:underline">
                {item.url} <ExternalLink className="size-3 shrink-0" />
              </a>
            )}
            <p className="text-xs text-muted-foreground">
              Updated {format(new Date(item.updatedAt), "d MMM yyyy")}
              {item.updatedBy ? ` by ${item.updatedBy}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {secret ? (
            <Button size="sm" variant="outline" onClick={() => setSecret(null)}>
              <EyeOff className="size-3.5" /> Hide ({secondsLeft}s)
            </Button>
          ) : (
            <Button size="sm" variant="outline" disabled={reveal.isPending} onClick={show}>
              {reveal.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Eye className="size-3.5" />} Reveal
            </Button>
          )}
          {canManage && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Credential actions" />}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem onClick={onEdit}>
                  <Pencil className="size-4" /> Edit
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() =>
                    openConfirm({
                      title: "Delete this credential?",
                      description: `${credentialTitle(item.type, item.label)} will be removed from the vault. This is recorded.`,
                      confirmLabel: "Delete",
                      variant: "destructive",
                      onConfirm: async () => {
                        await remove.mutateAsync(item.id);
                      },
                    })
                  }
                >
                  <Trash2 className="size-4" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {secret && (
        <dl className="mt-3 grid gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm sm:grid-cols-[140px_minmax(0,1fr)]">
          {secret.username && <SecretLine label="Username / e-mail" value={secret.username} />}
          <SecretLine label="Password" value={secret.password} mono />
          {secret.notes && (
            <>
              <dt className="text-xs text-muted-foreground">Notes</dt>
              <dd className="whitespace-pre-wrap break-words">{secret.notes}</dd>
            </>
          )}
        </dl>
      )}
    </li>
  );
}

function SecretLine({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <>
      <dt className="text-xs text-muted-foreground sm:pt-1">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2">
        <span className={mono ? "truncate font-mono" : "truncate"}>{value}</span>
        <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} />
      </dd>
    </>
  );
}

function CredentialDialog({
  clientId,
  leadId,
  kinds,
  item,
  onClose,
}: {
  clientId: string;
  leadId: string;
  kinds: readonly ApplicationCredentialType[];
  item: CredentialListItem | null;
  onClose: () => void;
}) {
  const save = useSaveCredential(clientId);
  const [type, setType] = React.useState<ApplicationCredentialType>(item?.type ?? kinds[0]);
  const [label, setLabel] = React.useState(item?.label ?? "");
  const [url, setUrl] = React.useState(item?.url ?? "");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const options = [...new Set([...kinds, ...(item ? [item.type] : [])])].map((value) => ({ value, label: CREDENTIAL_KIND_LABEL[value] }));

  function submit() {
    const values = { type, label, url, username, notes, password };
    if (!item) {
      const parsed = createCredentialSchema.safeParse({ leadId, ...values });
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Please check the form.");
      save.mutate({ values: parsed.data }, { onSuccess: onClose });
      return;
    }
    if (type === "OTHER" && !label.trim()) return setError("Give this account a name.");
    save.mutate({ id: item.id, values }, { onSuccess: onClose });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={item ? "Edit credential" : "Add credential"}
      description={item ? "Saved secrets are not shown here. Leave username, password or notes empty to keep what is saved; type to replace." : "Saved encrypted. Only Filing and Admin can reveal it."}
      icon={<KeyRound className="size-5" />}
      submitLabel={item ? "Save changes" : "Save credential"}
      pending={save.isPending}
      onSubmit={submit}
    >
      <div className="space-y-2">
        <Label htmlFor="credential-kind">Account</Label>
        <Select items={options} value={type} onValueChange={(value) => value && setType(value as ApplicationCredentialType)}>
          <SelectTrigger id="credential-kind" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="credential-label">{type === "OTHER" ? "Account name *" : "Extra label (optional)"}</Label>
        <Input id="credential-label" value={label} maxLength={120} onChange={(event) => setLabel(event.target.value)} placeholder={type === "OTHER" ? "e.g. UCAS portal" : "e.g. University of Toronto"} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="credential-url">Website (optional)</Label>
        <Input id="credential-url" value={url} maxLength={500} onChange={(event) => setUrl(event.target.value)} placeholder="https://" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="credential-username">Username / e-mail</Label>
        <Input id="credential-username" value={username} maxLength={200} autoComplete="off" onChange={(event) => setUsername(event.target.value)} placeholder={item?.hasUsername ? "Saved (type to replace)" : ""} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="credential-password">{item ? "Password (blank = keep)" : "Password *"}</Label>
        <div className="flex gap-2">
          <Input
            id="credential-password"
            type={showPassword ? "text" : "password"}
            value={password}
            maxLength={500}
            autoComplete="new-password"
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button type="button" variant="outline" size="icon" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </Button>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="credential-notes">Notes (optional)</Label>
        <Textarea id="credential-notes" value={notes} maxLength={2000} rows={3} onChange={(event) => setNotes(event.target.value)} placeholder={item?.hasNotes ? "Saved (type to replace)" : "Security questions, PIN…"} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </FormDialog>
  );
}
