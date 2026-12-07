"use client";

import * as React from "react";
import { format } from "date-fns";
import { Copy, ImageIcon } from "lucide-react";

import { ImagePreviewDialog } from "@/components/resuable-components/image-preview-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import type { ProofRef } from "../types";

/**
 * "Screenshot" button: opens the call's proof in a popup on the same page. A reused image (the exact
 * same file used before) is marked so Admin can check it.
 */
export function ProofButton({ proof, leadName, at }: { proof: ProofRef; leadName: string; at: string | null }) {
  const [open, setOpen] = React.useState(false);
  if (!proof) return <span className="text-xs text-muted-foreground">No screenshot</span>;

  return (
    <span className="inline-flex items-center gap-1.5">
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <ImageIcon className="size-3.5" /> Screenshot
      </Button>
      {proof.reused && (
        <Badge variant="danger" title="The exact same image was already used for another call">
          <Copy className="size-3" /> Reused
        </Badge>
      )}
      {open && (
        <ImagePreviewDialog
          open
          onOpenChange={setOpen}
          src={`/api/call-performance/proofs/${proof.callId}`}
          title={`Call screenshot · ${leadName}`}
          description={
            <>
              {at ? `Call logged ${format(new Date(at), "d MMM yyyy, h:mm a")}` : null}
              {proof.reused ? " · This exact image was already used for another call." : null}
            </>
          }
        />
      )}
    </span>
  );
}
