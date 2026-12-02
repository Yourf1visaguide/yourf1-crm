import "server-only";

import { storageConfig } from "./storage.config";
import { createLocalDriver } from "./drivers/local-driver";
import { STORAGE_DRIVER_NAMES, type StorageDriver, type StorageDriverName } from "./types";

// Register new drivers here (e.g. s3: () => createS3Driver(storageConfig.s3)).
const factories: Record<StorageDriverName, () => StorageDriver> = {
  local: () => createLocalDriver(storageConfig.local.rootDir),
};

const instances = new Map<StorageDriverName, StorageDriver>();

/** Driver for new uploads, or the one a stored file was saved with. */
export function getStorage(name: string = storageConfig.driver): StorageDriver {
  if (!(STORAGE_DRIVER_NAMES as readonly string[]).includes(name)) {
    throw new Error(`Storage driver "${name}" is not available.`);
  }
  const driverName = name as StorageDriverName;
  let driver = instances.get(driverName);
  if (!driver) {
    driver = factories[driverName]();
    instances.set(driverName, driver);
  }
  return driver;
}

export type { StorageDriver, StorageDriverName } from "./types";
