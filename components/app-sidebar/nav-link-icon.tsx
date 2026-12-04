"use client";

import { useLinkStatus } from "next/link";

import CircleLoader from "@/components/resuable-components/loader";
import { cn } from "@/lib/utils";

/**
 * A sidebar link's icon that turns into a spinner while that page is loading, so a click never
 * looks frozen. Must be rendered inside the <Link> (useLinkStatus reads the nearest link).
 * Same size as the icon, so nothing moves.
 */
export function NavLinkIcon({ icon: Icon, className }: { icon: React.ElementType; className: string }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <CircleLoader className={cn("shrink-0 border-[1.5px]", className)} />
  ) : (
    <Icon className={className} strokeWidth={1.8} />
  );
}
