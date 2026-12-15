import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

import { trustedBrowserWrite } from "@/lib/http/browser-origin";

/**
 * Runs before every matched request.
 *
 * 1. Cross-site request protection for the whole API: a change (POST / PUT / PATCH / DELETE) is
 *    accepted only when the browser says it comes from the CRM itself (Origin header = BETTER_AUTH_URL).
 *    Another website open in the same browser therefore cannot use the staff member's login cookie
 *    to change CRM data. Each route still checks the session and permissions as usual.
 *    Not browsers, so not checked here: provider webhooks (own signatures / tokens), the job tick
 *    (CRON_SECRET) and Better Auth (its own trusted-origin check).
 * 2. Signed-out visitors opening "/" go to the login page.
 */

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const ORIGIN_CHECK_EXEMPT = ["/api/webhooks/", "/api/internal/", "/api/auth/"];

function configuredAppUrl() {
  return process.env.BETTER_AUTH_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:3000" : undefined);
}

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith("/api/")) {
    const exempt = ORIGIN_CHECK_EXEMPT.some((prefix) => pathname.startsWith(prefix));
    if (!exempt && WRITE_METHODS.has(request.method) && !trustedBrowserWrite(request, configuredAppUrl())) {
      return NextResponse.json(
        { success: false, error: { code: "FORBIDDEN", message: "Open the CRM to make this change." } },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.next();
  }

  if (pathname === "/" && !getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/api/:path*"],
};
