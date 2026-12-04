import "server-only";

import path from "node:path";

import { STORAGE_DRIVER_NAMES, type StorageDriverName } from "./types";

/**
 * THE single place that decides where uploaded files are stored.
 *
 * To move to AWS S3 / DigitalOcean Spaces later:
 *   1. Add a driver in lib/storage/drivers/ that implements StorageDriver.
 *   2. Add its name to STORAGE_DRIVER_NAMES and register it in lib/storage/index.ts.
 *   3. Add its settings below and set STORAGE_DRIVER in .env.
 * Files already uploaded keep working: each StoredFile row remembers its driver.
 */

function readDriver(): StorageDriverName {
  const value = process.env.STORAGE_DRIVER ?? "local";
  if (!(STORAGE_DRIVER_NAMES as readonly string[]).includes(value)) {
    throw new Error(`Unknown STORAGE_DRIVER "${value}". Expected one of: ${STORAGE_DRIVER_NAMES.join(", ")}.`);
  }
  return value as StorageDriverName;
}

export const storageConfig = {
  /** Driver used for NEW uploads. */
  driver: readDriver(),

  local: {
    /**
     * Outside public/: files are only reachable through /api/files/[id].
     * turbopackIgnore: this is a runtime folder, not source code. Without it the build traces
     * (and ships) the whole project into the server bundle.
     */
    rootDir: path.resolve(
      /*turbopackIgnore: true*/ process.env.STORAGE_LOCAL_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "storage", "uploads"),
    ),
  },
} as const;
