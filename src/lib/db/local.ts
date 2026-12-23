import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  AlertHistoryEntry,
  AlertHistoryKind,
  NotificationSettings,
  PushSubscriptionRecord,
  PushSubscriptionStatus,
  RotationState,
  ShopSnapshot,
  WatchlistItem,
} from "@/lib/types";
import {
  capAlertHistory,
  createDefaultDbState,
  normalizeRotationState,
  normalizeSettings,
  type DatabaseAdapter,
  type StoredDatabaseState,
  type WatchlistItemPatch,
} from "@/lib/db/types";

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  const serialized = JSON.stringify(data, null, 2);
  await fs.writeFile(tmpPath, serialized, "utf8");
  try {
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    // Fallback on Windows when target file may be briefly locked
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EPERM" || code === "EBUSY" || code === "EEXIST") {
      await fs.copyFile(tmpPath, filePath);
      await fs.unlink(tmpPath).catch(() => {});
    } else {
      await fs.unlink(tmpPath).catch(() => {});
      throw err;
    }
  }
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

export class LocalFileAdapter implements DatabaseAdapter {
  private readonly dbFilePath: string;
  private readonly shopCacheFilePath: string;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(baseDir?: string) {
    const root = baseDir ?? path.join(process.cwd(), ".data");
    this.dbFilePath = path.join(root, "db.json");
    this.shopCacheFilePath = path.join(root, "shop-cache.json");
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeChain.then(fn, fn);
    this.writeChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async readState(): Promise<StoredDatabaseState> {
    const parsed = await readJsonFile<Partial<StoredDatabaseState>>(
      this.dbFilePath,
    );
    if (!parsed) {
      return createDefaultDbState();
    }
    return {
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
      settings: normalizeSettings(parsed.settings),
      pushSubscriptions: Array.isArray(parsed.pushSubscriptions)
        ? parsed.pushSubscriptions
        : [],
      alertHistory: Array.isArray(parsed.alertHistory)
        ? parsed.alertHistory
        : [],
      rotationState: normalizeRotationState(parsed.rotationState),
    };
  }

  private async writeState(state: StoredDatabaseState): Promise<void> {
    await atomicWriteJson(this.dbFilePath, state);
  }

  private async mutate<T>(
    fn: (state: StoredDatabaseState) => T | Promise<T>,
  ): Promise<T> {
    return this.runSerialized(async () => {
      const state = await this.readState();
      const result = await fn(state);
      await this.writeState(state);
      return result;
    });
  }

  async getWatchlist(): Promise<WatchlistItem[]> {
    const state = await this.readState();
    return [...state.watchlist].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }

  async upsertWatchlistItem(item: WatchlistItem): Promise<WatchlistItem> {
    return this.mutate((state) => {
      const idx = state.watchlist.findIndex(
        (existing) =>
          existing.id === item.id ||
          (existing.targetType === item.targetType &&
            existing.targetId.toLowerCase() === item.targetId.toLowerCase()),
      );
      if (idx >= 0) {
        const existing = state.watchlist[idx];
        const merged: WatchlistItem = {
          ...existing,
          ...item,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: item.updatedAt,
        };
        state.watchlist[idx] = merged;
        return merged;
      }
      state.watchlist.push(item);
      return item;
    });
  }

  async updateWatchlistItem(
    id: string,
    patch: WatchlistItemPatch,
  ): Promise<WatchlistItem | null> {
    return this.mutate((state) => {
      const idx = state.watchlist.findIndex((item) => item.id === id);
      if (idx < 0) return null;
      const updated: WatchlistItem = {
        ...state.watchlist[idx],
        ...patch,
        id: state.watchlist[idx].id,
        updatedAt: new Date().toISOString(),
      };
      state.watchlist[idx] = updated;
      return updated;
    });
  }

  async deleteWatchlistItem(id: string): Promise<boolean> {
    return this.mutate((state) => {
      const before = state.watchlist.length;
      state.watchlist = state.watchlist.filter((item) => item.id !== id);
      return state.watchlist.length !== before;
    });
  }

  async getSettings(): Promise<NotificationSettings> {
    const state = await this.readState();
    return normalizeSettings(state.settings);
  }

  async updateSettings(
    patch: Partial<NotificationSettings>,
  ): Promise<NotificationSettings> {
    return this.mutate((state) => {
      const updated: NotificationSettings = {
        ...normalizeSettings(state.settings),
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      state.settings = updated;
      return updated;
    });
  }

  async getPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    const state = await this.readState();
    return [...state.pushSubscriptions].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  async upsertPushSubscription(
    sub: PushSubscriptionRecord,
  ): Promise<PushSubscriptionRecord> {
    return this.mutate((state) => {
      const idx = state.pushSubscriptions.findIndex(
        (existing) =>
          existing.id === sub.id || existing.endpoint === sub.endpoint,
      );
      if (idx >= 0) {
        const existing = state.pushSubscriptions[idx];
        const merged: PushSubscriptionRecord = {
          ...existing,
          ...sub,
          id: existing.id,
          createdAt: existing.createdAt,
        };
        state.pushSubscriptions[idx] = merged;
        return merged;
      }
      state.pushSubscriptions.push(sub);
      return sub;
    });
  }

  async deletePushSubscription(idOrEndpoint: string): Promise<boolean> {
    return this.mutate((state) => {
      const before = state.pushSubscriptions.length;
      state.pushSubscriptions = state.pushSubscriptions.filter(
        (sub) => sub.id !== idOrEndpoint && sub.endpoint !== idOrEndpoint,
      );
      return state.pushSubscriptions.length !== before;
    });
  }

  async markSubscriptionStatus(
    id: string,
    status: PushSubscriptionStatus,
    error?: string | null,
    successAt?: string | null,
  ): Promise<void> {
    await this.mutate((state) => {
      const sub = state.pushSubscriptions.find((item) => item.id === id);
      if (!sub) return;
      sub.status = status;
      if (error !== undefined) {
        sub.lastError = error;
      }
      if (successAt !== undefined) {
        sub.lastSuccessAt = successAt;
      }
    });
  }

  async getAlertHistory(kind?: AlertHistoryKind): Promise<AlertHistoryEntry[]> {
    const state = await this.readState();
    const sorted = [...state.alertHistory].sort((a, b) =>
      b.sentAt.localeCompare(a.sentAt),
    );
    if (!kind) return sorted;
    return sorted.filter((entry) => entry.kind === kind);
  }

  async appendAlertHistory(entries: AlertHistoryEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.mutate((state) => {
      state.alertHistory = capAlertHistory([...entries, ...state.alertHistory]);
    });
  }

  async clearAlertHistory(): Promise<void> {
    await this.mutate((state) => {
      state.alertHistory = [];
    });
  }

  async getRotationState(): Promise<RotationState> {
    const state = await this.readState();
    return normalizeRotationState(state.rotationState);
  }

  async saveRotationState(rotationState: RotationState): Promise<void> {
    await this.mutate((state) => {
      state.rotationState = normalizeRotationState(rotationState);
    });
  }

  async getCachedShop(): Promise<ShopSnapshot | null> {
    return readJsonFile<ShopSnapshot>(this.shopCacheFilePath);
  }

  async saveCachedShop(snapshot: ShopSnapshot): Promise<void> {
    await this.runSerialized(async () => {
      await atomicWriteJson(this.shopCacheFilePath, snapshot);
    });
  }
}
