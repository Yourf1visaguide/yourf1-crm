import { describe, expect, it } from "vitest";

import { personHandle } from "@/features/activity/describe";

import { firstFreeUsername, usernameBase } from "./username";

describe("usernames from e-mail", () => {
  it("takes the part before @ and keeps only allowed characters", () => {
    expect(usernameBase("Asha.K@yourf1.in")).toBe("asha.k");
    expect(usernameBase("ravi+crm@gmail.com")).toBe("ravi");
    expect(usernameBase("pr-iya_2@x.com")).toBe("priya_2");
    expect(usernameBase("..admin..@x.com")).toBe("admin");
  });

  it("always gives 3 to 30 characters", () => {
    expect(usernameBase("ab@x.com").length).toBeGreaterThanOrEqual(3);
    expect(usernameBase("@x.com")).toMatch(/^user/);
    expect(usernameBase(`${"a".repeat(50)}@x.com`)).toHaveLength(30);
  });

  it("adds a number when the name is taken, within 30 characters", () => {
    expect(firstFreeUsername("asha", new Set())).toBe("asha");
    expect(firstFreeUsername("asha", new Set(["asha", "asha2"]))).toBe("asha3");
    const long = "a".repeat(30);
    expect(firstFreeUsername(long, new Set([long]))).toBe(`${"a".repeat(29)}2`);
  });

  it("people are shown by username, else by e-mail handle", () => {
    expect(personHandle({ username: "asha.k", email: "asha.k@yourf1.in" })).toBe("asha.k");
    expect(personHandle({ username: null, email: "ravi@x.com" })).toBe("ravi");
  });
});
