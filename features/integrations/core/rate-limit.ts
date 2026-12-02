import "server-only";

/**
 * Fixed-window rate limiter kept in memory (per server process).
 * Good enough for one server; with several instances, put Cloudflare/Redis in front instead.
 */

type Window = { count: number; resetAt: number };

const windows = new Map<string, Window>();

// Hard cap so a flood of distinct IPs cannot grow memory without bound.
const MAX_KEYS = 10_000;

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const current = windows.get(key);

  if (!current || current.resetAt <= now) {
    if (windows.size >= MAX_KEYS) pruneExpired(now);
    // Still full after pruning: refuse new keys rather than evict live ones.
    if (windows.size >= MAX_KEYS) return false;
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  current.count += 1;
  return current.count <= limit;
}

function pruneExpired(now: number) {
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}
