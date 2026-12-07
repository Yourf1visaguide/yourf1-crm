import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption for client account credentials (the "credentials vault": student e-mail, VFS, DS-160…).
 * AES-256-GCM with its OWN key, separate from integration tokens, so one leaked key never opens both.
 *
 *   Key: CREDENTIALS_ENCRYPTION_KEY in .env = 32 random bytes, base64. Create one with
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 *
 * Each value is bound to its application (additional authenticated data), so an encrypted value
 * copied onto another client's record fails to decrypt instead of showing the wrong password.
 * Format: v1.<iv>.<tag>.<data> (base64url). `keyVersion` on the row allows rotating the key later.
 */

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
export const CURRENT_KEY_VERSION = 1;

function key(): Buffer {
  const encoded = process.env.CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error("CREDENTIALS_ENCRYPTION_KEY is not configured.");
  const value = Buffer.from(encoded, "base64");
  if (value.length !== 32) throw new Error("CREDENTIALS_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  return value;
}

/** True when the key is set up (the screen explains instead of failing). */
export function credentialVaultReady(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string, applicationId: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key(), iv);
  cipher.setAAD(Buffer.from(`application:${applicationId}`, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptSecret(value: string, applicationId: string): string {
  const [version, iv64, tag64, data64] = value.split(".");
  if (version !== "v1" || !iv64 || !tag64 || data64 === undefined) throw new Error("Invalid encrypted credential.");
  const iv = Buffer.from(iv64, "base64url");
  const tag = Buffer.from(tag64, "base64url");
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) throw new Error("Invalid encrypted credential.");
  const decipher = createDecipheriv(ALGORITHM, key(), iv);
  decipher.setAAD(Buffer.from(`application:${applicationId}`, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(data64, "base64url")), decipher.final()]).toString("utf8");
}
