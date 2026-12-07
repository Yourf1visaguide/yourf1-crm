"use client";

import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Shows an image in a popup on the same page (no new tab). Same look as the other dialogs.
 * `src` is an authenticated app URL, e.g. /api/call-performance/proofs/<id>.
 */
export function ImagePreviewDialog({
  open,
  onOpenChange,
  src,
  title,
  description,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  title: string;
  description?: React.ReactNode;
}) {
  // Key on src: a new image starts in the loading state again.
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border/70 bg-background shadow-2xl outline-none transition duration-200 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="flex items-start justify-between gap-3 border-b border-border/60 px-5 py-3.5">
            <div className="min-w-0">
              <Dialog.Title className="text-sm font-semibold tracking-tight">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-xs text-muted-foreground">{description}</Dialog.Description>}
            </div>
            <Dialog.Close render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <PreviewImage key={src} src={src} alt={title} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PreviewImage({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = React.useState<"loading" | "ready" | "error">("loading");
  return (
    <div className="relative flex min-h-60 flex-1 items-center justify-center overflow-auto bg-muted/40 p-4">
      {state === "loading" && <Loader2 className="absolute size-5 animate-spin text-muted-foreground" />}
      {state === "error" ? (
        <p className="text-sm text-muted-foreground">The image could not be loaded.</p>
      ) : (
        // Authenticated, access-checked route: a plain <img> (next/image would cache it publicly).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          onLoad={() => setState("ready")}
          onError={() => setState("error")}
          className={state === "ready" ? "max-h-[75vh] w-auto rounded-lg object-contain shadow-sm" : "invisible max-h-[75vh]"}
        />
      )}
    </div>
  );
}
