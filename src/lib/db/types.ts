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
import { DEFAULT_NOTIFICATION_SETTINGS } from "@/lib/types";

export const MAX_ALERT_HISTORY = 200;

export const DEFAULT_ROTATION_STATE: RotationState = {
  lastRotationDate: null,
  lastShopHash: null,
  lastCheckedAt: null,
  lastDailySummaryDate: null,
  notifiedKeysByDate: {},
  activeReturnKeys: [],
  lastActiveRotationDate: null,
  pendingQuietHoursNotifications: [],
};

export type WatchlistItemPatch = Partial<
  Pick<
    WatchlistItem,
    "matchScope" | "maxPrice" | "enabled" | "name" | "iconUrl" | "set" | "itemType"
  >
>;

export interface StoredDatabaseState {
  watchlist: WatchlistItem[];
  settings: NotificationSettings;
  pushSubscriptions: PushSubscriptionRecord[];
  alertHistory: AlertHistoryEntry[];
  rotationState: RotationState;
}

export function createDefaultDbState(): StoredDatabaseState {
  return {
    watchlist: [],
    settings: { ...DEFAULT_NOTIFICATION_SETTINGS },
    pushSubscriptions: [],
    alertHistory: [],
    rotationState: {
      ...DEFAULT_ROTATION_STATE,
      notifiedKeysByDate: {},
      activeReturnKeys: [],
      pendingQuietHoursNotifications: [],
    },
  };
}

export function normalizeSettings(
  raw?: Partial<NotificationSettings> | null,
): NotificationSettings {
  return {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    ...(raw ?? {}),
  };
}

export function normalizeRotationState(
  raw?: Partial<RotationState> | null,
): RotationState {
  return {
    lastRotationDate: raw?.lastRotationDate ?? null,
    lastShopHash: raw?.lastShopHash ?? null,
    lastCheckedAt: raw?.lastCheckedAt ?? null,
    lastDailySummaryDate: raw?.lastDailySummaryDate ?? null,
    notifiedKeysByDate:
      raw?.notifiedKeysByDate && typeof raw.notifiedKeysByDate === "object"
        ? { ...raw.notifiedKeysByDate }
        : {},
    activeReturnKeys: Array.isArray(raw?.activeReturnKeys)
      ? [...raw.activeReturnKeys]
      : [],
    lastActiveRotationDate: raw?.lastActiveRotationDate ?? null,
    pendingQuietHoursNotifications: Array.isArray(
      raw?.pendingQuietHoursNotifications,
    )
      ? [...raw.pendingQuietHoursNotifications]
      : [],
  };
}

export function capAlertHistory(
  entries: AlertHistoryEntry[],
): AlertHistoryEntry[] {
  if (entries.length <= MAX_ALERT_HISTORY) {
    return entries;
  }
  return [...entries]
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
    .slice(0, MAX_ALERT_HISTORY);
}

export interface DatabaseAdapter {
  getWatchlist(): Promise<WatchlistItem[]>;
  upsertWatchlistItem(item: WatchlistItem): Promise<WatchlistItem>;
  updateWatchlistItem(
    id: string,
    patch: WatchlistItemPatch,
  ): Promise<WatchlistItem | null>;
  deleteWatchlistItem(id: string): Promise<boolean>;

  getSettings(): Promise<NotificationSettings>;
  updateSettings(
    patch: Partial<NotificationSettings>,
  ): Promise<NotificationSettings>;

  getPushSubscriptions(): Promise<PushSubscriptionRecord[]>;
  upsertPushSubscription(
    sub: PushSubscriptionRecord,
  ): Promise<PushSubscriptionRecord>;
  deletePushSubscription(idOrEndpoint: string): Promise<boolean>;
  markSubscriptionStatus(
    id: string,
    status: PushSubscriptionStatus,
    error?: string | null,
    successAt?: string | null,
  ): Promise<void>;

  getAlertHistory(kind?: AlertHistoryKind): Promise<AlertHistoryEntry[]>;
  appendAlertHistory(entries: AlertHistoryEntry[]): Promise<void>;
  clearAlertHistory(): Promise<void>;

  getRotationState(): Promise<RotationState>;
  saveRotationState(state: RotationState): Promise<void>;

  getCachedShop(): Promise<ShopSnapshot | null>;
  saveCachedShop(snapshot: ShopSnapshot): Promise<void>;
}
