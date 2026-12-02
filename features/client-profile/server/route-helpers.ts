import "server-only";

import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";

/** Ids in the URL: short and simple, else "not found" (never echo odd input back). */
export function routeId(value: string | undefined, what = "Client") {
  if (!value || value.length > 64 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new ApiError("NOT_FOUND", `${what} not found.`, 404);
  return value;
}

export async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
  }
}

export function optionalParam(request: NextRequest, name: string) {
  const value = request.nextUrl.searchParams.get(name)?.trim();
  return value && value.length <= 64 && /^[A-Za-z0-9_-]+$/.test(value) ? value : null;
}
