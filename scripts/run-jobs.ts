/**
 * Development only: calls the background job address every minute, like the scheduler (cron) will
 * when the app is hosted. Runs: visit reminders, follow-up reminders, Sukam IVR polling, retries
 * of incoming events, notification tidy-up.
 *
 *   npm run jobs            # every 60 s (keep `npm run dev` running in another terminal)
 *   npm run jobs -- --once  # one call, then stop
 *
 * Reads CRON_SECRET from .env and sends it as "Authorization: Bearer ..." (never printed).
 * Address: APP_URL / BETTER_AUTH_URL from .env, else http://localhost:3000.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const INTERVAL_MS = 60_000;

async function tick(url: string, secret: string) {
  const started = new Date();
  try {
    const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
    const text = await response.text();
    const time = started.toLocaleTimeString("en-IN");
    if (!response.ok) {
      console.log(`[${time}] jobs failed: HTTP ${response.status}${response.status === 401 ? " (CRON_SECRET does not match the running server; restart npm run dev after changing .env)" : ""}`);
      return;
    }
    console.log(`[${time}] jobs ok ${text}`);
  } catch (error) {
    console.log(`[${started.toLocaleTimeString("en-IN")}] jobs: server not reachable at ${url} (is npm run dev running?) ${error instanceof Error ? error.message : ""}`);
  }
}

async function main() {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    console.error("CRON_SECRET is missing in .env. Add a long random value, restart npm run dev, then run this again.");
    process.exitCode = 1;
    return;
  }
  const base = (process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
  const url = `${base}/api/internal/jobs/tick`;

  console.log(`Calling ${url} ${process.argv.includes("--once") ? "once" : "every 60 s (Ctrl+C to stop)"}.`);
  await tick(url, secret);
  if (process.argv.includes("--once")) return;
  setInterval(() => void tick(url, secret), INTERVAL_MS);
}

void main();
