import { describe, expect, it } from "vitest";

import { maskPhone, normalizePhone } from "./normalize-phone";

describe("normalizePhone (E.164, default India)", () => {
  it.each(["9876543210", "09876543210", "+91 98765 43210", "919876543210", "0091 98765 43210", "+91-98765-43210"])(
    "treats %s as the same person",
    (input) => {
      expect(normalizePhone(input)).toBe("+919876543210");
    },
  );

  it("keeps foreign numbers typed with +", () => {
    expect(normalizePhone("+1 416 555 0199")).toBe("+14165550199");
    expect(normalizePhone("+44 7911 123456")).toBe("+447911123456");
  });

  it.each(["", "   ", "98765", "abc", "9".repeat(40)])("rejects %j", (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it("handles null/undefined", () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
});

describe("maskPhone (logs)", () => {
  it("keeps only the country code and last two digits", () => {
    expect(maskPhone("+919876543210")).toBe("+91********10");
    expect(maskPhone(null)).toBe("(none)");
  });
});
