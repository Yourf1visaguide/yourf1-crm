"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format, formatDistanceStrict } from "date-fns";
import { AlertTriangle, CalendarCheck2, CalendarClock, CheckCircle2, ClipboardCheck, FileWarning, Inbox, Loader2, MessageCircleWarning, MessagesSquare, PhoneCall, type LucideIcon, GraduationCap, Siren, Wallet } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePermission } from "@/hooks/use-permission";
import { cn } from "@/lib/utils";
import { useNow } from "@/features/lead-work/components/due-call-bar";
import { useLeadAction } from "@/features/lead-work/api/use-lead-work";
import { LeadActionDialogs, type ActionRequest } from "@/features/lead-work/components/lead-action-dialogs";

import { useActionCenter, useCompleteFollowUp, useCompleteTeachingAction } from "../api/use-action-center";
import { ACTION_TAB_LABEL, type ActionTab, type CounsellingAction, type InboxAction, type TeachingAction, type CallAction, type DocumentAction, type FollowUpAction, type IssueAction } from "../types";

const TAB_ICON: Record<ActionTab, LucideIcon> = { calls: PhoneCall, counselling: MessagesSquare, inbox: Inbox, documents: FileWarning, followUps: CalendarClock, issues: AlertTriangle, teaching: GraduationCap };

const EMPTY_TEXT: Record<ActionTab, string> = {
  calls: "No calls due right now.",
  counselling: "No counselling check-ins due.",
  inbox: "No routed chats to answer and no students waiting too long.",
  documents: "No documents to collect or check.",
  followUps: "No open follow-ups.",
  issues: "No open office issues.",
  teaching: "No open Teaching actions.",
};

const CALL_KIND: Record<CallAction["kind"], string> = { callback: "Call back", visit_confirmation: "Confirm visit", missed_visit: "Missed visit: reschedule" };

/** "Overdue by 2 hours" / "Due in 3 days". */
function dueText(iso: string, now: number) {
  const due = new Date(iso).getTime();
  const distance = formatDistanceStrict(due, now);
  return due <= now ? `Overdue by ${distance}` : `Due in ${distance}`;
}

/**
 * Action center: the things this person must do, in one place. Items disappear when the work is
 * done where it belongs (the call logged, the document received / verified, the follow-up done,
 * the office issue resolved).
 */
export function ActionCenterPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const center = useActionCenter();
  const now = useNow(60_000);

  if (center.isPending) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (center.isError) return <p className="rounded-2xl border border-border/80 bg-card p-8 text-center text-sm text-muted-foreground">{center.error.message}</p>;

  const data = center.data;
  const total = data.tabs.reduce((sum, tab) => sum + tab.count, 0);
  const requested = params.get("tab") as ActionTab | null;
  const fallback = data.tabs.find((tab) => tab.count > 0)?.key ?? data.tabs[0]?.key ?? "followUps";
  const active = data.tabs.some((tab) => tab.key === requested) ? (requested as ActionTab) : fallback;

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Action center</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {total === 0 ? "You are all caught up." : `${total} thing${total === 1 ? "" : "s"} need${total === 1 ? "s" : ""} your action.`} Items leave this list when the work is done.
        </p>
      </div>

      <div role="tablist" aria-label="Action types" className="flex flex-wrap gap-2">
        {data.tabs.map((tab) => {
          const Icon = TAB_ICON[tab.key];
          const selected = tab.key === active;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => router.replace(`${pathname}?tab=${tab.key}`, { scroll: false })}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition-colors",
                selected ? "border-foreground bg-foreground text-background" : "border-border/80 bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {ACTION_TAB_LABEL[tab.key]}
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-xs font-semibold",
                  tab.count === 0 ? "opacity-60" : selected ? "bg-background text-foreground" : "bg-primary text-primary-foreground",
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      <section role="tabpanel" className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        {active === "calls" && <List items={data.calls} empty={EMPTY_TEXT.calls} render={(item) => <CallRow key={item.id} item={item} now={now} />} />}
        {active === "counselling" && (data.counselling.length === 0 ? <List items={[]} empty={EMPTY_TEXT.counselling} render={() => null} /> : <CounsellingCheckInList items={data.counselling} now={now} />)}
        {active === "inbox" && <List items={data.inbox} empty={EMPTY_TEXT.inbox} render={(item) => <InboxRow key={item.id} item={item} now={now} />} />}
        {active === "documents" && <List items={data.documents} empty={EMPTY_TEXT.documents} render={(item) => <DocumentRow key={item.applicationId} item={item} />} />}
        {active === "followUps" && <List items={data.followUps} empty={EMPTY_TEXT.followUps} render={(item) => <FollowUpRow key={item.taskId} item={item} now={now} />} />}
        {active === "teaching" && <List items={data.teaching} empty={EMPTY_TEXT.teaching} render={(item) => <TeachingActionRow key={item.id} item={item} />} />}
        {active === "issues" && <List items={data.issues} empty={EMPTY_TEXT.issues} render={(item) => <IssueRow key={item.id} item={item} />} />}
      </section>
    </div>
  );
}

function List<T>({ items, empty, render }: { items: T[]; empty: string; render: (item: T) => React.ReactNode }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
        <CheckCircle2 className="size-8 text-emerald-500" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">{empty}</p>
      </div>
    );
  }
  return <ul className="divide-y divide-border/60">{items.map(render)}</ul>;
}

function Row({ icon: Icon, tone, children, actions }: { icon: LucideIcon; tone: "danger" | "warning" | "neutral"; children: React.ReactNode; actions: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 px-5 py-4 sm:flex-nowrap">
      <span
        className={cn(
          "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/80",
          tone === "danger" ? "text-rose-600 dark:text-rose-400" : tone === "warning" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
        )}
      >
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
      <div className="flex w-full shrink-0 gap-2 sm:w-auto">{actions}</div>
    </li>
  );
}

function OpenButton({ href, label }: { href: string; label: string }) {
  return (
    <Button size="sm" variant="outline" nativeButton={false} render={<Link href={href} />}>
      {label}
    </Button>
  );
}

function CallRow({ item, now }: { item: CallAction; now: number }) {
  const overdue = new Date(item.dueAt).getTime() <= now;
  return (
    <Row icon={PhoneCall} tone={item.escalated ? "danger" : overdue ? "warning" : "neutral"} actions={<OpenButton href={item.link} label="Open lead" />}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {CALL_KIND[item.kind]}: {item.clientName}
        {item.escalated && <Badge variant="danger">Escalated</Badge>}
      </p>
      <p className="text-xs text-muted-foreground">
        <span className="font-mono">{item.leadCode}</span> · {dueText(item.dueAt, now)}
        {item.assignee ? ` · Telecaller: ${item.assignee}` : ""}
      </p>
    </Row>
  );
}

function DocumentRow({ item }: { item: DocumentAction }) {
  return (
    <Row icon={FileWarning} tone={item.toCheck.length > 0 ? "warning" : "danger"} actions={<OpenButton href={item.link} label="Open documents" />}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {item.clientName}
        {item.toCheck.length > 0 && <Badge variant="info">{item.toCheck.length} to check</Badge>}
        {item.missing.length > 0 && <Badge variant="danger">{item.missing.length} missing</Badge>}
      </p>
      <p className="text-xs text-muted-foreground">
        <span className="font-mono">{item.leadCode}</span>
        {item.branchName ? ` · ${item.branchName}` : ""}
      </p>
      {item.toCheck.length > 0 && <p className="text-xs">To check: {item.toCheck.join(", ")}</p>}
      {item.missing.length > 0 && (
        <p className="text-xs">
          Missing: {item.missing.join(", ")}
          {item.nextReminderAt && <span className="text-muted-foreground"> · next reminder {format(new Date(item.nextReminderAt), "d MMM")}</span>}
        </p>
      )}
    </Row>
  );
}

function FollowUpRow({ item, now }: { item: FollowUpAction; now: number }) {
  const complete = useCompleteFollowUp();
  const overdue = item.dueAt !== null && new Date(item.dueAt).getTime() <= now;
  return (
    <Row
      icon={CalendarClock}
      tone={overdue ? "warning" : "neutral"}
      actions={
        <>
          <OpenButton href={item.link} label="Open" />
          {item.canComplete && (
            <Button size="sm" disabled={complete.isPending} onClick={() => complete.mutate({ clientId: item.clientId, noteId: item.noteId })}>
              {complete.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Done
            </Button>
          )}
        </>
      }
    >
      <p className="text-sm font-medium">{item.clientName}</p>
      <p className="text-sm text-muted-foreground">{item.text}</p>
      <p className={cn("text-xs", overdue ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
        {item.dueAt ? dueText(item.dueAt, now) : "No due date"}
        {item.assignee ? ` · For ${item.assignee}` : ""}
      </p>
    </Row>
  );
}

function IssueRow({ item }: { item: IssueAction }) {
  return (
    <Row icon={AlertTriangle} tone={item.followUpRequired ? "danger" : "warning"} actions={<OpenButton href={item.link} label="Open reports" />}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {item.label}
        {item.followUpRequired && <Badge variant="warning">Follow-up needed</Badge>}
      </p>
      <p className="text-sm text-muted-foreground">{item.note}</p>
      <p className="text-xs text-muted-foreground">
        {item.category} · {item.branchName} · open since {format(new Date(item.openedAt), "d MMM")}
      </p>
    </Row>
  );
}

const TEACHING_KIND: Record<TeachingAction["kind"], { icon: LucideIcon; tone: "danger" | "warning" | "neutral" }> = {
  urgent_prep: { icon: Siren, tone: "danger" },
  parent_contact: { icon: PhoneCall, tone: "warning" },
  exam_fee: { icon: Wallet, tone: "neutral" },
  attendance_due: { icon: ClipboardCheck, tone: "warning" },
  exam_due: { icon: CalendarCheck2, tone: "neutral" },
};

const TEACHING_OPEN_LABEL: Partial<Record<TeachingAction["kind"], string>> = {
  urgent_prep: "Open student", attendance_due: "Mark attendance", exam_due: "Book exam",
};

function TeachingActionRow({ item }: { item: TeachingAction }) {
  const complete = useCompleteTeachingAction(item.id);
  const kind = TEACHING_KIND[item.kind];
  return (
    <Row icon={kind.icon} tone={kind.tone} actions={<>
      {item.contacts.map((contact) => <Button key={contact.id} size="sm" variant="outline" nativeButton={false}
        render={<a href={contact.href} target="_blank" rel="noopener noreferrer" />}>WhatsApp {contact.label}</Button>)}
      {item.link && <OpenButton href={item.link} label={TEACHING_OPEN_LABEL[item.kind] ?? "Open profile"} />}
      {item.canComplete && <Button size="sm" disabled={complete.isPending} onClick={() => complete.mutate()}>Mark done</Button>}
    </>}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {item.title}
        {item.kind === "urgent_prep" && <Badge variant="danger">Urgent</Badge>}
      </p>
      <p className="text-sm text-muted-foreground">{item.student}{item.assignee ? ` · For ${item.assignee}` : ""}</p>
      {item.note && <p className={cn("text-sm", item.kind !== "urgent_prep" && "text-muted-foreground")}>{item.kind === "urgent_prep" ? `Filing: ${item.note}` : item.note}</p>}
      {item.parentContact && item.canComplete && item.contacts.length === 0 &&
        <p className="text-sm text-muted-foreground">No parent phone number on the profile. Add it in the Family section.</p>}
    </Row>
  );
}

// ------------------------------------------------------------------------- counselling check-in

/** How long since the counsellor last moved the lead ("No update for 2 days"). */
function waitingText(since: string, now: number) {
  return `No update for ${formatDistanceStrict(new Date(since).getTime(), now)}`;
}

/**
 * Counselling check-ins: the counsellor answers here. Continue / Start counselling restarts the
 * clock; Mark cold, Reject and Convert end it. Admin sees everyone's and opens the lead.
 */
function CounsellingCheckInList({ items, now }: { items: CounsellingAction[]; now: number }) {
  const [request, setRequest] = React.useState<ActionRequest | null>(null);
  const [checkIn, setCheckIn] = React.useState<{ item: CounsellingAction; status: "COUNSELLING" | "COLD" } | null>(null);
  return (
    <>
      <ul className="divide-y divide-border/60">
        {items.map((item) => (
          <CounsellingRow
            key={item.leadId}
            item={item}
            now={now}
            onStatus={(status) => setCheckIn({ item, status })}
            onAction={(kind) => setRequest({ kind, lead: { id: item.leadId, clientName: item.clientName, leadCode: item.leadCode, applicationType: item.applicationType } })}
          />
        ))}
      </ul>
      <LeadActionDialogs request={request} onClose={() => setRequest(null)} />
      {checkIn && <CheckInDialog key={`${checkIn.item.leadId}:${checkIn.status}`} {...checkIn} onClose={() => setCheckIn(null)} />}
    </>
  );
}

function CounsellingRow({ item, now, onStatus, onAction }: {
  item: CounsellingAction;
  now: number;
  onStatus: (status: "COUNSELLING" | "COLD") => void;
  onAction: (kind: "reject" | "convert") => void;
}) {
  const canConvert = usePermission("LEAD_CONVERT");
  const started = item.status === "COUNSELLING";
  return (
    <Row
      icon={MessagesSquare}
      tone="warning"
      actions={
        <div className="flex flex-wrap gap-2">
          <OpenButton href={item.link} label="Open lead" />
          {item.canAct && (
            <>
              <Button size="sm" onClick={() => onStatus("COUNSELLING")}>{started ? "Continue" : "Start counselling"}</Button>
              <Button size="sm" variant="outline" onClick={() => onStatus("COLD")}>Mark cold</Button>
              <Button size="sm" variant="outline" onClick={() => onAction("reject")}>Reject</Button>
              {canConvert && <Button size="sm" variant="outline" onClick={() => onAction("convert")}>Convert</Button>}
            </>
          )}
        </div>
      }
    >
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        Check-in: {item.clientName}
        <Badge variant="neutral">{started ? "Counselling" : "Not started"}</Badge>
      </p>
      <p className="text-xs text-muted-foreground">
        <span className="font-mono">{item.leadCode}</span> · {waitingText(item.since, now)}
        {item.assignee ? ` · Counsellor: ${item.assignee}` : ""}
      </p>
      {item.canAct && <p className="text-xs text-muted-foreground">Still working on it? Continue. Otherwise mark it cold, reject or convert.</p>}
    </Row>
  );
}

function CheckInDialog({ item, status, onClose }: { item: CounsellingAction; status: "COUNSELLING" | "COLD"; onClose: () => void }) {
  const action = useLeadAction();
  const [note, setNote] = React.useState("");
  const cold = status === "COLD";
  const title = cold ? "Mark as cold?" : item.status === "COUNSELLING" ? "Continue counselling?" : "Start counselling?";
  const submitLabel = cold ? "Mark cold" : item.status === "COUNSELLING" ? "Continue" : "Start counselling";
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={
        <>
          <span className="font-medium text-foreground">{item.clientName}</span> · <span className="font-mono text-xs">{item.leadCode}</span>
          {!cold && <span className="mt-1 block">You will be asked again if there is no update in the next check-in period.</span>}
        </>
      }
      icon={<MessagesSquare className="size-5" />}
      submitLabel={submitLabel}
      pending={action.isPending}
      onSubmit={() =>
        action.mutate(
          { leadId: item.leadId, input: { type: "counselling_status", status, note }, successMessage: cold ? "Marked cold" : "Check-in saved" },
          { onSuccess: onClose },
        )
      }
    >
      <div className="space-y-2">
        <Label htmlFor="check-in-note">What happened? (optional)</Label>
        <Textarea id="check-in-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={3} />
      </div>
    </FormDialog>
  );
}

// ------------------------------------------------------------------------------------- inbox

function InboxRow({ item, now }: { item: InboxAction; now: number }) {
  const routed = item.kind === "routed";
  const waited = formatDistanceStrict(new Date(item.since).getTime(), now);
  return (
    <Row icon={routed ? Inbox : MessageCircleWarning} tone={routed ? "warning" : "danger"} actions={<OpenButton href={item.link} label={routed ? "Open chat & answer" : "Open chat"} />}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {routed ? `${item.department}: question about ${item.student}` : `${item.student} is waiting for a reply`}
        {!routed && <Badge variant="danger">Overdue</Badge>}
      </p>
      {routed && item.text && <p className="text-sm text-muted-foreground">{item.text}</p>}
      <p className="text-xs text-muted-foreground">
        {routed ? `Routed ${waited} ago${item.by ? ` by ${item.by}` : ""}. Answer with an internal note.` : `Student's message ${waited} ago, no staff reply yet.`} · {item.branchName}
      </p>
    </Row>
  );
}
