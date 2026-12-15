import { Activity, Bell, BellRing, BarChart3, BookOpen, Building2, CalendarDays, CreditCard, FileCheck2, FilePenLine, FolderKanban, Gauge, Headset, HeadsetIcon, Inbox, LayoutDashboard, ListTodo, Megaphone, MessageCircle, MessagesSquare, Plug, Settings, ShieldCheck, Speech, UserRound, UserRoundPlus, Users, Wallet } from "lucide-react";

import type { ElementType } from "react";

import { hasPermission } from "@/lib/auth/has-permission-client";
import type { Permission } from "@/lib/auth/permissions";
import type { NotificationSection } from "@/lib/notifications/catalogue";
import type { ROLES } from "@/prisma/generated/prisma/enums";

/**
 * The sidebar, with who may see each link. Permissions come from
 * lib/auth/role-permission-mapping.ts, so changing a role there changes the sidebar too.
 *
 * - access: "signed-in" or the permissions that show the link (any one is enough).
 * - status: "ready" = working page; "soon" = shown greyed as "Coming soon" (not clickable)
 *   to the roles that will use it. Set to "ready" the day the page is built.
 */
export type NavAccess = "signed-in" | readonly Permission[];

export type NavItem = {
  title: string;
  href: string;
  icon: ElementType;
  access: NavAccess;
  status: "ready" | "soon";
  // Sidebar count: unread notifications of this section ("NOTIFICATIONS" = all unread,
  // "CHAT" = unread chat messages).
  badge?: NotificationSection | "NOTIFICATIONS" | "CHAT";
};

export type NavSection =
  | { kind: "items"; label: string; items: NavItem[] }
  | { kind: "group"; label: string; title: string; icon: ElementType; items: NavItem[] };

export const NAVIGATION: NavSection[] = [
  {
    kind: "items",
    label: "Workspace",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard, access: "signed-in", status: "ready" },
      // Everything I must do (calls due, documents, follow-ups, office issues). Admin: everyone's.
      { title: "Action center", href: "/action-center", icon: ListTodo, access: ["ACTION_CENTER_READ"], status: "ready" /* DEMO: hidden until reviewed; set back to "ready" */, badge: "ACTION_CENTER" },
      // Every lead (manual, WhatsApp, Facebook, IVR): Admin + Reception.
      { title: "Clients", href: "/clients", icon: UserRoundPlus, access: ["LEAD_READ_ALL"], status: "ready", badge: "CLIENTS" },
      // Filing / Teaching / Finance: only chats routed to them (answer with internal notes).
      { title: "Inbox", href: "/inbox", icon: MessageCircle, access: ["CONVERSATION_READ_ALL", "CONVERSATION_READ_ASSIGNED", "CONVERSATION_READ_ROUTED"], status: "ready", badge: "INBOX" },
      { title: "Notifications", href: "/notifications", icon: Bell, access: "signed-in", status: "ready", badge: "NOTIFICATIONS" },
      // Staff chat: one-to-one with colleagues of the same branch (Admin with everyone).
      { title: "Chat", href: "/chat", icon: MessagesSquare, access: ["CHAT_USE"], status: "ready" /* DEMO: hidden until reviewed; set back to "ready" */, badge: "CHAT" },
      // Leads assigned to me for calling (any status).
      { title: "Telecalling", href: "/telecalling", icon: HeadsetIcon, access: ["TELECALLING_READ"], status: "ready", badge: "TELECALLING" },
      // Telecaller: own calls and alerts. Admin: every telecaller (team table → one person).
      { title: "Call performance", href: "/call-performance", icon: Gauge, access: ["CALL_PERFORMANCE_READ_OWN", "CALL_PERFORMANCE_READ_ALL"], status: "ready" /* DEMO: hidden until reviewed; set back to "ready" */ },
      // Leads assigned to me for counselling.
      { title: "Counselling", href: "/counselling", icon: Speech, access: ["COUNSELLING_READ"], status: "ready", badge: "COUNSELLING" },
      // Converted leads in the filing process.
      { title: "Filing", href: "/filing", icon: FilePenLine, access: ["FILING_READ"], status: "ready", badge: "FILING" },
      // { title: "Follow-ups", href: "/follow-ups", icon: CalendarClock, access: ["LEAD_READ_ALL", "TELECALLING_READ", "COUNSELLING_READ"], status: "soon" },
      { title: "Students", href: "/students", icon: Users, access: ["APPLICATION_READ_ALL", "APPLICATION_READ_ASSIGNED"], status: "soon" },
      // No "Documents" page: documents live in each client's profile (Documents tab).
      { title: "Payments", href: "/payments", icon: Wallet, access: ["PAYMENT_READ"], status: "soon" },
    ],
  },
  {
    kind: "group",
    label: "People",
    title: "People",
    icon: Users,
    items: [
      // Employees: Admin + HR.
      { title: "Users", href: "/users", icon: UserRound, access: ["EMPLOYEE_READ"], status: "ready" },
      { title: "Attendance", href: "/attendance", icon: CalendarDays, access: ["ATTENDANCE_READ"], status: "soon" },
      { title: "Roles & Permissions", href: "/roles", icon: ShieldCheck, access: ["EMPLOYEE_ROLE_MANAGE"], status: "soon" },
    ],
  },
  {
    kind: "group",
    label: "Operations",
    title: "Operations",
    icon: FolderKanban,
    items: [
      { title: "Teaching", href: "/teaching", icon: BookOpen, access: ["TEACHING_READ"], status: "ready" },
      { title: "Helpdesk", href: "/helpdesk", icon: Headset, access: ["CONVERSATION_READ_ALL"], status: "soon" },
    ],
  },
  {
    kind: "group",
    label: "Settings",
    title: "Settings",
    icon: Settings,
    // Admin only (BRANCH_UPDATE). The header branch selector is separate and for everyone.
    items: [
      { title: "General", href: "/settings", icon: Settings, access: ["SETTINGS_MANAGE"], status: "ready" },
      { title: "Documents", href: "/settings/documents", icon: FileCheck2, access: ["SETTINGS_MANAGE"], status: "ready" /* DEMO: hidden until reviewed; set back to "ready" */ },
      { title: "Branches", href: "/settings/branches", icon: Building2, access: ["BRANCH_UPDATE"], status: "ready" },
      { title: "Integrations", href: "/settings/integrations", icon: Plug, access: ["BRANCH_UPDATE"], status: "ready" },
      { title: "Inbound events", href: "/settings/integrations/events", icon: Inbox, access: ["BRANCH_UPDATE"], status: "ready" },
      { title: "Notifications", href: "/settings/notifications", icon: BellRing, access: ["NOTIFICATION_RULE_MANAGE"], status: "ready" },
    ],
  },
  {
    kind: "items",
    label: "Management",
    items: [
      { title: "Finance", href: "/finance", icon: CreditCard, access: ["FINANCE_REPORT_READ"], status: "soon" },
      // Lead success / conversion rates by source (WhatsApp, Facebook/Instagram, IVR).
      { title: "Marketing", href: "/marketing", icon: Megaphone, access: ["MARKETING_REPORT_READ"], status: "soon" },
      // Number = open office issues (not notifications); it drops when issues are fixed.
      { title: "Reports", href: "/office-reports", icon: BarChart3, access: ["OFFICE_REPORT_READ"], status: "ready", badge: "OFFICE_REPORTS" },
      { title: "Activity", href: "/activity", icon: Activity, access: ["AUDIT_LOG_READ"], status: "ready" },
      // { title: "Activity", href: "/activity", icon: Activity, access: ["AUDIT_LOG_READ"], status: "soon" },
    ],
  },
];

export function canSee(roles: readonly ROLES[], access: NavAccess): boolean {
  if (access === "signed-in") return true;
  return access.some((permission) => hasPermission([...roles], permission));
}

/** The sidebar for these roles: only allowed links; sections with nothing left are dropped. */
export function visibleNavigation(roles: readonly ROLES[], navigation: NavSection[] = NAVIGATION): NavSection[] {
  return navigation
    .map((section) => ({ ...section, items: section.items.filter((item) => canSee(roles, item.access)) }))
    .filter((section) => section.items.length > 0);
}

export function isRouteActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === href;
  // "/settings" (General) must not light up for /settings/branches etc.
  if (href === "/settings") return pathname === href;
  if (href === "/settings/integrations") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
