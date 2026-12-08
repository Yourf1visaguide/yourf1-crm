import { ApiError } from "@/lib/api-error";

/** Cookie-authenticated CRM writes must originate at the configured public app URL. */
export function trustedBrowserWrite(request: Request, configuredUrl: string | undefined): boolean {
  if (!configuredUrl) return false;
  try {
    const url = new URL(configuredUrl);
    return (url.protocol === "https:" || url.protocol === "http:") && request.headers.get("origin") === url.origin;
  } catch {
    return false;
  }
}

export function requireBrowserOrigin(request: Request) {
  const url = process.env.BETTER_AUTH_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:3000" : undefined);
  if (!trustedBrowserWrite(request, url)) throw new ApiError("FORBIDDEN", "Open the CRM to make this change.", 403);
}
