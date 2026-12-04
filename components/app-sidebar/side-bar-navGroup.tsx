import React from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "cn";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "../ui/sidebar";

import { isRouteActive, type NavItem } from "./nav-config";
import SidebarNavItem, { SoonTag } from "./side-bar-navItem";
import { NavLinkIcon } from "./nav-link-icon";

type Group = { title: string; icon: React.ElementType; items: NavItem[] };

export default function SidebarNavGroup({ group, countFor }: { group: Group; countFor?: (item: NavItem) => number }) {
  const pathname = usePathname();
  const { state } = useSidebar();

  const groupActive = group.items.some((item) => item.status === "ready" && isRouteActive(pathname, item.href));
  const [collapseOpen, setCollapseOpen] = React.useState(groupActive);
  const Icon = group.icon;

  // Collapsed sidebar: show the child links directly instead of hiding them inside a group.
  if (state === "collapsed") {
    return (
      <>
        {group.items.map((item) => (
          <SidebarNavItem key={item.href} item={item} count={countFor?.(item)} />
        ))}
      </>
    );
  }

  return (
    <Collapsible open={collapseOpen} onOpenChange={setCollapseOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger render={<SidebarMenuButton tooltip={group.title} className="h-10 rounded-md hover:bg-accent" />}>
          <Icon className="size-[18px]" strokeWidth={1.8} />
          <span className="font-semibold">{group.title}</span>
          <ChevronDown className={`ml-auto size-4 transition-transform ${collapseOpen ? "rotate-180" : ""}`} />
        </CollapsibleTrigger>

        <CollapsibleContent>
          <SidebarMenuSub className="mr-0">
            {group.items.map((item) => {
              const ItemIcon = item.icon;

              // Planned page: greyed, not clickable.
              if (item.status === "soon") {
                return (
                  <SidebarMenuSubItem key={item.href}>
                    <SidebarMenuSubButton aria-disabled="true" className="cursor-default rounded-md py-4 opacity-50 hover:bg-transparent">
                      <ItemIcon className="size-4" strokeWidth={1.8} />
                      <span>{item.title}</span>
                      <SoonTag />
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                );
              }

              const active = isRouteActive(pathname, item.href);
              return (
                <SidebarMenuSubItem key={item.href}>
                  <SidebarMenuSubButton render={<Link href={item.href} />} className={cn("rounded-md py-4 hover:bg-accent", active && "bg-secondary")}>
                    {active && <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-primary" />}
                    <NavLinkIcon icon={ItemIcon} className="size-4" />
                    <span>{item.title}</span>
                    {(countFor?.(item) ?? 0) > 0 && (
                      <span className="ml-auto rounded-md bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{countFor?.(item)}</span>
                    )}
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}
