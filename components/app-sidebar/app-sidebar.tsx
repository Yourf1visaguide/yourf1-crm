"use client";

import * as React from "react";
import { LogOut, XCircle } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { FullScreenLoader, LineLoader } from "@/components/resuable-components/loader";
import { useSignOut } from "@/hooks/use-sign-out";
import { useSessionUser } from "@/providers/permission-provider";
import { useNotificationSummary } from "@/features/notifications/api/use-notifications";
import { useChatUnread } from "@/features/chat/api/use-chat";

import Brand from "./Brand";
import { visibleNavigation, type NavItem } from "./nav-config";
import SidebarNavGroup from "./side-bar-navGroup";
import SidebarNavItem from "./side-bar-navItem";

export { isRouteActive, type NavItem } from "./nav-config";

export default function AppSidebar() {
  const { setOpenMobile, openMobile, state } = useSidebar();
  const { roles, name, email } = useSessionUser();

  // Only the links this person's permissions allow (see nav-config.ts).
  const sections = React.useMemo(() => visibleNavigation(roles), [roles]);

  // Badges: unread notifications per section (+ conversations waiting for a reply on Inbox).
  const summary = useNotificationSummary({ poll: false }).data;
  // Chat has its own count (updated by real-time events; every 3 minutes without them).
  const chatUnread = useChatUnread(roles.length > 0).data?.unread ?? 0;
  const countFor = (item: NavItem) => {
    if (item.badge === "CHAT") return chatUnread;
    return !item.badge || !summary ? 0 : item.badge === "NOTIFICATIONS" ? summary.unread : (summary.sections[item.badge] ?? 0);
  };

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader className="p-0">
        <div className="flex justify-between pr-4">
          <Brand collapsedState={state} />
          {openMobile && (
            <XCircle className="mt-5 size-5 cursor-pointer text-foreground" onClick={() => setOpenMobile(!openMobile)} />
          )}
        </div>
        <Separator />
      </SidebarHeader>

      <SidebarContent className="gap-0 overflow-y-scroll">
        {sections.map((section) => (
          <SidebarGroup key={section.label}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarMenu>
              {section.kind === "items" ? (
                section.items.map((item) => <SidebarNavItem key={item.href} item={item} count={countFor(item)} />)
              ) : (
                <SidebarNavGroup group={section} countFor={countFor} />
              )}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <UserFooter name={name} email={email} role={roles[0] ?? null} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function UserFooter({ name, email, role }: { name: string | null; email: string; role: string | null }) {
  const { signOut, signingOut } = useSignOut();

  const displayName = name?.trim() || email;
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <>
      {signingOut && <FullScreenLoader loader={<LineLoader />} text="Signing out…" />}
      <SidebarMenuButton
        tooltip="Sign out"
        onClick={signOut}
        disabled={signingOut}
        className="h-auto min-h-12 rounded-xl py-2"
        aria-label={`Signed in as ${displayName}. Sign out`}
      >
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
          {initials || "?"}
        </div>
        <div className="grid flex-1 text-left text-sm leading-tight">
          <span className="truncate font-medium">{displayName}</span>
          <span className="truncate text-xs capitalize text-muted-foreground">{role ? role.toLowerCase().replaceAll("_", " ") : "User"}</span>
        </div>
        <LogOut className="ml-auto size-4" />
      </SidebarMenuButton>
    </>
  );
}
