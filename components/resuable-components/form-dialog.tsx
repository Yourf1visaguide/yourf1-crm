"use client";

import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  submitLabel?: string;
  onSubmit: () => void;
  pending?: boolean;
  submitDisabled?: boolean;
  destructive?: boolean;
};

/** Small centred form dialog (same look as the confirm dialog) for quick actions. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  icon,
  children,
  submitLabel = "Save",
  onSubmit,
  pending,
  submitDisabled,
  destructive,
}: FormDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border/70 bg-background p-6 shadow-2xl outline-none transition duration-200 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!pending && !submitDisabled) onSubmit();
            }}
          >
            <div className="flex items-start gap-3">
              {icon && (
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                    destructive ? "border-destructive/20 bg-destructive/10 text-destructive" : "border-primary/20 bg-primary/10 text-primary",
                  )}
                >
                  {icon}
                </span>
              )}
              <div className="min-w-0 space-y-1">
                <Dialog.Title className="text-base font-semibold tracking-tight">{title}</Dialog.Title>
                {description && <Dialog.Description className="text-sm text-muted-foreground">{description}</Dialog.Description>}
              </div>
            </div>

            {children && <div className="mt-5 space-y-4">{children}</div>}

            <div className="mt-6 flex items-center justify-end gap-2">
              <Dialog.Close render={<Button type="button" variant="outline" disabled={pending} />}>Cancel</Dialog.Close>
              <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending || submitDisabled}>
                {pending && <Loader2 className="mr-2 size-4 animate-spin" />}
                {submitLabel}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
