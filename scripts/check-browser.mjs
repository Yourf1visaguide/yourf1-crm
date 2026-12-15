import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import assert from "node:assert/strict";

// Run against the local CRM using a new signed-out browser profile.
const chrome = process.env.CHROME_PATH ?? (process.platform === "win32"
  ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
  : "google-chrome");
const run = promisify(execFile);
const profile = await mkdtemp(join(tmpdir(), "crm-browser-"));
try {
  for (const route of ["/login", "/teaching", "/users", "/settings"]) {
    const { stdout } = await run(chrome, [
      "--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking",
      `--user-data-dir=${profile}`, "--dump-dom", `http://localhost:3000${route}`,
    ], { windowsHide: true, timeout: 45_000, maxBuffer: 8 * 1024 * 1024 });
    assert.ok(stdout.includes("<form") && stdout.includes('type="password"'), `Expected sign-in form at ${route}`);
    console.log(`Signed-out check passed for ${route}`);
  }
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
