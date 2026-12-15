import type { Instrumentation } from "next";
import { logError } from "@/lib/log-error";

// Use the route pattern only. The request URL and headers can contain private data.
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  if (process.env.NODE_ENV === "production") {
    logError(`next.${context.routeType}.${context.routePath}`, error);
  }
};
