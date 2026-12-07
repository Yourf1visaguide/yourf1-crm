import { randomBytes } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { credentialVaultReady, decryptSecret, encryptSecret } from "./credential-vault";

beforeAll(() => {
  process.env.CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("credentials vault encryption", () => {
  it("round-trips a password", () => {
    const encrypted = encryptSecret("S3cret!pass", "app-1");
    expect(encrypted).not.toContain("S3cret");
    expect(decryptSecret(encrypted, "app-1")).toBe("S3cret!pass");
  });

  it("gives a different ciphertext every time (random IV)", () => {
    expect(encryptSecret("same", "app-1")).not.toBe(encryptSecret("same", "app-1"));
  });

  it("refuses a value copied onto another application's record", () => {
    const encrypted = encryptSecret("S3cret!pass", "app-1");
    expect(() => decryptSecret(encrypted, "app-2")).toThrow();
  });

  it("refuses a tampered value", () => {
    const [v, iv, tag, data] = encryptSecret("S3cret!pass", "app-1").split(".");
    const flipped = data.slice(0, -2) + (data.at(-2) === "A" ? "B" : "A") + data.at(-1);
    expect(() => decryptSecret([v, iv, tag, flipped].join("."), "app-1")).toThrow();
  });

  it("reports when the key is set up", () => {
    expect(credentialVaultReady()).toBe(true);
  });
});
