// Every storage provider (local disk, AWS S3, DigitalOcean Spaces, ...) implements this.

/** Add a name here when a new driver is implemented in lib/storage/drivers/. */
export const STORAGE_DRIVER_NAMES = ["local"] as const;

export type StorageDriverName = (typeof STORAGE_DRIVER_NAMES)[number];

export interface StorageDriver {
  readonly name: StorageDriverName;
  /** Save bytes under a key like "branches/letterheads/2026/11/<id>.png". */
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Stream the file, or null if it does not exist. */
  get(key: string): Promise<ReadableStream<Uint8Array> | null>;
  /** Delete the file; succeeds if it is already gone. */
  delete(key: string): Promise<void>;
}
