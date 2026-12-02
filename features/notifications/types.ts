import type { NotificationCategoryKey, NotificationPriorityKey, NotificationSection } from "@/lib/notifications/catalogue";

export type { NotificationCategoryKey };

export type NotificationItem = {
  id: string;
  type: string;
  category: NotificationCategoryKey;
  section: NotificationSection | null;
  priority: NotificationPriorityKey;
  title: string;
  message: string;
  context: { studentName?: string | null; leadCode?: string | null; branchName?: string | null; amount?: string | null; detail?: string | null } | null;
  link: string | null;
  dueAt: string | null;
  readAt: string | null;
  archivedAt: string | null;
  createdAt: string;
};

export type NotificationState = "all" | "unread" | "read" | "archived";

export type NotificationListResponse = {
  items: NotificationItem[];
  nextCursor: string | null;
  counts: { unread: number; total: number; priority: number; read: number; archived: number };
  // Inbox (not archived) count per category, for the Categories panel.
  byCategory: Partial<Record<NotificationCategoryKey, number>>;
};

export type NotificationSummary = {
  unread: number;
  // Newest unread id: the bell shows a dot when it changes.
  latestUnreadId: string | null;
  // Sidebar badges (unread per section) + conversations waiting for a reply.
  sections: Partial<Record<NotificationSection, number>>;
};
