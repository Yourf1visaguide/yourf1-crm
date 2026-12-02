"use client";

import * as React from "react";
import { AlertCircle, Loader2, RefreshCw, RotateCcw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InboundEventSource, InboundEventStatus } from "@/prisma/generated/prisma/enums";

import type { InboundEventListItem } from "./types";
import { useInboundEvents, useReprocessInboundEvent } from "./use-inbound-events";

const STATUS_STYLE: Record<InboundEventStatus, { label: string; variant: "success" | "info" | "neutral" | "warning" | "danger" }> = {
  RECEIVED: { label: "Waiting", variant: "info" },
  PROCESSED: { label: "Lead created", variant: "success" },
  KNOWN_CONTACT: { label: "Known contact", variant: "neutral" },
  IGNORED: { label: "Ignored", variant: "neutral" },
  UNROUTED: { label: "Unrouted", variant: "warning" },
  BRANCH_INACTIVE: { label: "Branch inactive", variant: "warning" },
  FAILED: { label: "Failed", variant: "danger" },
};

const SOURCE_LABEL: Record<InboundEventSource, string> = {
  META: "Meta",
  SUKAM: "Sukam IVR",
  DEV_TEST: "Dev test",
};

const EVENT_LABEL: Record<string, string> = {
  "whatsapp.message": "WhatsApp message",
  leadgen: "Lead form",
  "call.ended": "IVR call",
  contact: "Test contact",
};

const ALL = "ALL";

export function InboundEventsTable() {
  const [status, setStatus] = React.useState<string>(ALL);
  const [source, setSource] = React.useState<string>(ALL);
  const [page, setPage] = React.useState(1);

  const { data, isPending, isError, isFetching, refetch } = useInboundEvents({
    status: status === ALL ? undefined : status,
    source: source === ALL ? undefined : source,
    page,
  });
  const reprocess = useReprocessInboundEvent();

  function changeFilter(setter: (value: string) => void) {
    return (value: string | null) => {
      setter(value ?? ALL);
      setPage(1);
    };
  }

  return (
    <div className="space-y-4">
      {/* Status counts double as quick filters. */}
      <div className="flex flex-wrap gap-2">
        {Object.values(InboundEventStatus).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => changeFilter(setStatus)(status === item ? ALL : item)}
            className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${status === item ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/50"}`}
          >
            <span className="block text-xs text-muted-foreground">{STATUS_STYLE[item].label}</span>
            <span className="font-semibold">{data?.counts[item] ?? "—"}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Select value={status} onValueChange={changeFilter(setStatus)}>
          <SelectTrigger className="w-full sm:w-47.5">
            <SelectValue>{(value: string) => (value === ALL ? "All statuses" : STATUS_STYLE[value as InboundEventStatus]?.label ?? value)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {Object.values(InboundEventStatus).map((item) => (
              <SelectItem key={item} value={item}>{STATUS_STYLE[item].label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={source} onValueChange={changeFilter(setSource)}>
          <SelectTrigger className="w-full sm:w-42.5">
            <SelectValue>{(value: string) => (value === ALL ? "All sources" : SOURCE_LABEL[value as InboundEventSource] ?? value)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All sources</SelectItem>
            {Object.values(InboundEventSource).map((item) => (
              <SelectItem key={item} value={item}>{SOURCE_LABEL[item]}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button variant="outline" size="sm" className="sm:ml-auto" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? <Loader2 className="mr-2 size-4 animate-spin" /> : <RefreshCw className="mr-2 size-4" />}
          Refresh
        </Button>
      </div>

      {isError ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-xl border bg-card text-center">
          <AlertCircle className="size-5 text-destructive" />
          <p className="text-sm text-muted-foreground">Unable to load events.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Received</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Integration / branch</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                    <Loader2 className="mx-auto size-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : data.events.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-sm text-muted-foreground">
                    No events yet.
                  </TableCell>
                </TableRow>
              ) : (
                data.events.map((event) => (
                  <EventRow
                    key={event.id}
                    event={event}
                    isReprocessing={reprocess.isPending && reprocess.variables === event.id}
                    onReprocess={() => reprocess.mutate(event.id)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {data && data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">
            Page {data.pagination.page} of {data.pagination.totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={page >= data.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

function EventRow({ event, isReprocessing, onReprocess }: { event: InboundEventListItem; isReprocessing: boolean; onReprocess: () => void }) {
  const style = STATUS_STYLE[event.status];

  return (
    <TableRow>
      <TableCell className="whitespace-nowrap text-sm">{new Date(event.receivedAt).toLocaleString()}</TableCell>
      <TableCell>
        <p className="text-sm font-medium">{EVENT_LABEL[event.eventType] ?? event.eventType}</p>
        <p className="text-xs text-muted-foreground">{SOURCE_LABEL[event.source]}</p>
      </TableCell>
      <TableCell>
        <p className="text-sm">{event.endpointName ?? "—"}</p>
        <p className="text-xs text-muted-foreground">{event.branchName ?? "No branch"}</p>
      </TableCell>
      <TableCell>
        <Badge variant={style.variant}>{style.label}</Badge>
        {event.attempts > 1 && <p className="mt-1 text-xs text-muted-foreground">{event.attempts} attempts</p>}
      </TableCell>
      <TableCell className="max-w-72">
        {/* Plain code for now; link it once a lead detail page exists. */}
        {event.lead ? (
          <span className="font-mono text-xs font-medium">{event.lead.leadCode}</span>
        ) : (
          <p className="line-clamp-2 text-xs text-muted-foreground" title={event.lastError ?? undefined}>
            {event.lastError ?? "—"}
          </p>
        )}
      </TableCell>
      <TableCell className="text-right">
        {event.canReprocess && (
          <Button variant="outline" size="sm" onClick={onReprocess} disabled={isReprocessing}>
            {isReprocessing ? <Loader2 className="mr-2 size-4 animate-spin" /> : <RotateCcw className="mr-2 size-4" />}
            Reprocess
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
