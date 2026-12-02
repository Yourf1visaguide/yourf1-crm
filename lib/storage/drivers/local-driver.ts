import "server-only";

import { createReadStream } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";

import type { StorageDriver } from "../types";

// Stores files on this server's disk under rootDir.
export function createLocalDriver(rootDir: string): StorageDriver {
  // Resolve a key inside rootDir; refuse anything that could escape it ("..", absolute paths).
  function resolveKey(key: string): string {
    if (!key || key.includes("\0") || path.isAbsolute(key) || key.split(/[\\/]/).includes("..")) {
      throw new Error("Invalid storage key.");
    }
    const filePath = path.resolve(rootDir, key);
    if (!filePath.startsWith(rootDir + path.sep)) {
      throw new Error("Invalid storage key.");
    }
    return filePath;
  }

  return {
    name: "local",

    async put(key, body) {
      const filePath = resolveKey(key);
      await mkdir(path.dirname(filePath), { recursive: true });

      // Write to a temp file then rename, so a half-written file is never served.
      const tempPath = `${filePath}.${randomUUID()}.tmp`;
      try {
        await writeFile(tempPath, body, { flag: "wx" });
        await rename(tempPath, filePath);
      } catch (error) {
        await rm(tempPath, { force: true });
        throw error;
      }
    },

    async get(key) {
      const filePath = resolveKey(key);
      try {
        await stat(filePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
      return Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>;
    },

    async delete(key) {
      await rm(resolveKey(key), { force: true });
    },
  };
}
