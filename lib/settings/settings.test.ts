import { describe, expect, it, vi } from "vitest";

// No database in unit tests: the settings module only needs these to load.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/audit/audit", () => ({ writeAudit: vi.fn() }));

import { settingsResolver } from "./settings";

// A fake db holding stored rows (scope "" = company, otherwise a branch id).
function db(rows: { key: string; scope: string; value: unknown }[]) {
  return { appSetting: { findMany: async () => rows } } as never;
}

describe("settings lookup: branch → company → default", () => {
  it("uses the default when nothing is stored", async () => {
    const settingsFor = await settingsResolver(["commission.telecaller"], db([]));
    expect(settingsFor("branch-a")["commission.telecaller"]).toBe(1000);
    expect(settingsFor(null)["commission.telecaller"]).toBe(1000);
  });

  it("a branch without its own value follows the company value", async () => {
    const settingsFor = await settingsResolver(["commission.telecaller"], db([{ key: "commission.telecaller", scope: "", value: 1500 }]));
    expect(settingsFor("branch-a")["commission.telecaller"]).toBe(1500);
  });

  it("a branch's own value wins, only for that branch", async () => {
    const settingsFor = await settingsResolver(
      ["office.defaultShift"],
      db([
        { key: "office.defaultShift", scope: "", value: { start: "09:30", end: "18:30" } },
        { key: "office.defaultShift", scope: "branch-a", value: { start: "10:00", end: "19:00" } },
      ]),
    );
    expect(settingsFor("branch-a")["office.defaultShift"]).toEqual({ start: "10:00", end: "19:00" });
    expect(settingsFor("branch-b")["office.defaultShift"]).toEqual({ start: "09:30", end: "18:30" });
  });

  it("ignores a stored value that breaks the setting's rules", async () => {
    const settingsFor = await settingsResolver(["telecalling.escalateAfterMinutes"], db([{ key: "telecalling.escalateAfterMinutes", scope: "branch-a", value: 2 }]));
    expect(settingsFor("branch-a")["telecalling.escalateAfterMinutes"]).toBe(60);
  });
});
