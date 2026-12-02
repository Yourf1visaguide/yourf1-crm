
const DATE_FILTER_HIDDEN_ROUTES = [
  "/settings",
  "/profile",
  // Work queues show every lead still being worked, whatever its date.
  "/telecalling",
  "/counselling",
  "/filing",
  "/notifications",
] as const;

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
