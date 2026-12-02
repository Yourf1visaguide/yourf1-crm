import { describe, expect, it } from "vitest";

import { callOutcome, callTime, sukamCallSchema, sukamGuidSchema, toIstDate } from "./sukam-client";
import { parseSukamHookBody } from "./sukam-hook";

// Call object exactly as in https://mycalls2.sukamapps.com/api-docs (Get Single Call Log).
const docCall = {
  hot: 0,
  cli: "8533867123",
  uid: "16d53978-7c9a-4619-a65e-48fd5b018711",
  time: "2026-03-13T22:25:51+05:30",
  active: false,
  duration: 0,
  type: "",
  circle: "default",
  nn: "8533867123",
  carrier: "default",
  aguid: "11f1212c-2048-c028-abc7-36bee795a727",
  an: "xlite",
  log: [{ desc: "CALL EVENT", id: 8657 }],
  transfer: [{ attemptId: "1773420951.440", du: 0, name: "air tel", seq: 1, time: null, to: "999721****", group: "default", disposition: "CANCEL" }],
};

describe("Sukam call parsing (mycalls2 docs)", () => {
  it("parses the documented call (null transfer time, numeric duration, UUID ids)", () => {
    const parsed = sukamCallSchema.parse(docCall);
    expect(parsed.uid).toBe(docCall.uid);
    expect(parsed.cli).toBe("8533867123");
    expect(callOutcome(parsed)).toBe("missed");
    expect(callTime(parsed)?.toISOString()).toBe("2026-03-13T16:55:51.000Z");
  });

  it("detects an answered call in any letter case", () => {
    expect(callOutcome({ transfer: [{ disposition: "ANSWERED" }] })).toBe("answered");
    expect(callOutcome({ transfer: [{ disposition: "answered" }] })).toBe("answered");
    // Real mycalls2 calls use "ANSWER".
    expect(callOutcome({ transfer: [{ disposition: "CANCEL" }, { disposition: "ANSWER" }] })).toBe("answered");
    expect(callOutcome({ transfer: null })).toBe("missed");
  });

  it("accepts short numeric and UUID app ids, rejects path tricks", () => {
    expect(sukamGuidSchema.safeParse("165").success).toBe(true);
    expect(sukamGuidSchema.safeParse("11f1212c-2048-c028-abc7-36bee795a727").success).toBe(true);
    expect(sukamGuidSchema.safeParse("../admin").success).toBe(false);
    expect(sukamGuidSchema.safeParse("165?x=1").success).toBe(false);
  });

  it("formats the poll date in India time", () => {
    // 20:00 UTC = 01:30 next day in India.
    expect(toIstDate(new Date("2026-11-25T20:00:00Z"))).toBe("2026-11-26");
  });
});

describe("parseSukamHookBody", () => {
  const form = "application/x-www-form-urlencoded";

  it("old format: hang-up event triggers a call check", () => {
    expect(parseSukamHookBody(form, "app=165&event=H&uniqueid=1498110438.13&cli=7717208880&duration=19")).toEqual({
      kind: "call",
      app: "165",
      uid: "1498110438.13",
    });
  });

  it("ignores in-progress events", () => {
    expect(parseSukamHookBody(form, "app=165&event=IN&uniqueid=1&cli=1")).toEqual({ kind: "ignore" });
    expect(parseSukamHookBody(form, "app=165&event=TA&uniqueid=1")).toEqual({ kind: "ignore" });
  });

  it("JSON with other field names (and a data wrapper) works too", () => {
    const body = JSON.stringify({ data: { aguid: docCall.aguid, uid: docCall.uid, event: "HANGUP" } });
    expect(parseSukamHookBody("application/json; charset=utf-8", body)).toEqual({ kind: "call", app: docCall.aguid, uid: docCall.uid });
  });

  it("reports only field names for an unknown shape", () => {
    expect(parseSukamHookBody(form, "foo=1&bar=secret-value")).toEqual({ kind: "unknown", fields: ["foo", "bar"] });
    expect(parseSukamHookBody("application/json", "not json")).toEqual({ kind: "unknown", fields: [] });
    expect(parseSukamHookBody("text/xml", "<x/>")).toEqual({ kind: "unknown", fields: [] });
  });
});
