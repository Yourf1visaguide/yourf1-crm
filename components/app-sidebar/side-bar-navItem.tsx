import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";

import { SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

import { isRouteActive, type NavItem } from "./nav-config";
import { NavLinkIcon } from "./nav-link-icon";

export default function SidebarNavItem({ item, count = 0 }: { item: NavItem; count?: number }) {
  const pathname = usePathname();
  const Icon = item.icon;

  // Planned page: visible to the roles that will use it, but not clickable yet.
  if (item.status === "soon") {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          aria-disabled="true"
          tooltip={`${item.title} (coming soon)`}
          className="mt-1 h-10 cursor-default rounded-lg font-semibold opacity-50 hover:bg-transparent"
        >
          <Icon className="size-[18px]" strokeWidth={1.8} />
          <span>{item.title}</span>
          <SoonTag />
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  const active = isRouteActive(pathname, item.href);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={item.href} />}
        tooltip={count > 0 ? `${item.title} (${count} new)` : item.title}
        className={cn("mt-1 h-10 rounded-lg font-semibold hover:bg-accent", active && "bg-secondary")}
      >
        {active && <span className="absolute bottom-2 left-0 top-2.5 w-[3px] rounded-r-full bg-primary" />}
        <NavLinkIcon icon={Icon} className="size-[18px]" />
        <span>{item.title}</span>
      </SidebarMenuButton>

      {/* Unread notifications for this section; drops as they are read or cleared. */}
      {count > 0 && <CountBadge count={count} />}
    </SidebarMenuItem>
  );
}

export function CountBadge({ count }: { count: number }) {
  return (
    // The base badge switches its text colour on hover / active; keep it readable on the primary fill.
    <SidebarMenuBadge
      className="mt-1 rounded-md bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground"
      aria-label={`${count} new`}
    >
      {count > 99 ? "99+" : count}
    </SidebarMenuBadge>
  );
}

export function SoonTag() {
  return <span className="ml-auto rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Soon</span>;
}
