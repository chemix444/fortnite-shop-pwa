import type { StorageBackendName } from "@/lib/types";
import { VercelBlobAdapter } from "@/lib/db/blob";
import { LocalFileAdapter } from "@/lib/db/local";
import { PostgresAdapter } from "@/lib/db/postgres";
import type { DatabaseAdapter } from "@/lib/db/types";

export type { DatabaseAdapter, WatchlistItemPatch } from "@/lib/db/types";
export { DEFAULT_ROTATION_STATE, MAX_ALERT_HISTORY } from "@/lib/db/types";

let cachedAdapter: DatabaseAdapter | null = null;
let cachedBackend: StorageBackendName | null = null;

export function getStorageBackendName(): StorageBackendName {
  if (process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL) {
    return "postgres";
  }
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    return "vercel-blob";
  }
  return "local-file";
}

export function getDb(): DatabaseAdapter {
  const backend = getStorageBackendName();
  if (cachedAdapter && cachedBackend === backend) {
    return cachedAdapter;
  }

  switch (backend) {
    case "postgres":
      cachedAdapter = new PostgresAdapter();
      break;
    case "vercel-blob":
      cachedAdapter = new VercelBlobAdapter();
      break;
    default:
      cachedAdapter = new LocalFileAdapter();
      break;
  }
  cachedBackend = backend;
  return cachedAdapter;
}
