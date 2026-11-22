
const DATE_FILTER_HIDDEN_ROUTES = [
  "/settings",
  "/profile",
] as const;

/**
 * Determines whether the global date filter should be visible
 * for the current application route.
 *
 * Routes are matched exactly or by path prefix.
 */
export function shouldShowDateFilter(pathname: string) {
  const shouldHide = DATE_FILTER_HIDDEN_ROUTES.some(
    (route) =>
      pathname === route ||
      pathname.startsWith(`${route}/`),
  );

  return !shouldHide;
}
