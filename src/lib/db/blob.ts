import { get, put } from "@vercel/blob";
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

const DB_BLOB_KEY = "state/db.json";
const SHOP_CACHE_BLOB_KEY = "cache/shop.json";

async function readPrivateJson<T>(key: string): Promise<T | null> {
  const result = await get(key, {
    access: "private",
    useCache: false,
  });
  if (!result || result.statusCode !== 200 || !result.stream) {
    return null;
  }
  const text = await new Response(result.stream).text();
  if (!text.trim()) {
    return null;
  }
  return JSON.parse(text) as T;
}

async function writePrivateJson(key: string, data: unknown): Promise<void> {
  await put(key, JSON.stringify(data), {
    access: "private",
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

export class VercelBlobAdapter implements DatabaseAdapter {
  private writeChain: Promise<void> = Promise.resolve();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeChain.then(fn, fn);
    this.writeChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async readState(): Promise<StoredDatabaseState> {
    const parsed = await readPrivateJson<Partial<StoredDatabaseState>>(
      DB_BLOB_KEY,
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

  private async mutate<T>(
    fn: (state: StoredDatabaseState) => T | Promise<T>,
  ): Promise<T> {
    return this.runSerialized(async () => {
      const state = await this.readState();
      const result = await fn(state);
      await writePrivateJson(DB_BLOB_KEY, state);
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
    return readPrivateJson<ShopSnapshot>(SHOP_CACHE_BLOB_KEY);
  }

  async saveCachedShop(snapshot: ShopSnapshot): Promise<void> {
    await writePrivateJson(SHOP_CACHE_BLOB_KEY, snapshot);
  }
}
