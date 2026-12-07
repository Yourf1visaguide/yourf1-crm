
const DATE_FILTER_HIDDEN_ROUTES = [
  "/settings",
  "/profile",
  // Work queues show every lead still being worked, whatever its date.
  "/telecalling",
  "/counselling",
  "/filing",
  "/notifications",
  // To-do lists: everything still open, whatever its date.
  "/action-center",
  "/chat",
] as const;

// Pages whose date filter starts at "All time" instead of the last 7 days (e.g. the staff list).
const ALL_TIME_DEFAULT_ROUTES = ["/users"] as const;

/** "all" = the page opens on All time; "recent" = the usual last 7 days. */
export function defaultDateRangeKind(pathname: string): "all" | "recent" {
  return ALL_TIME_DEFAULT_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`)) ? "all" : "recent";
}

/**
 * Determines whether the global date filter should be visible
 * for the current application route.
 *
 * Routes are matched exactly or by path prefix.
 */
export function shouldShowDateFilter(pathname: string) {
  // A client profile shows the whole story, not a date range.
  if (/^\/clients\/[^/]+/.test(pathname)) return false;
  const shouldHide = DATE_FILTER_HIDDEN_ROUTES.some(
    (route) =>
      pathname === route ||
      pathname.startsWith(`${route}/`),
  );

  return !shouldHide;
}
