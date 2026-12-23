export type KnownShopItemType =
  | "Outfit"
  | "Emote"
  | "Pickaxe"
  | "Back Bling"
  | "Wrap"
  | "Jam Track"
  | "Glider"
  | "Vehicle"
  | "Instrument"
  | "Shoes"
  | "Sidekick"
  | "Loading Screen"
  | "Bundle"
  | "Other";

export type ShopItemType = KnownShopItemType | (string & {});

export interface ShopIncludedItem {
  id: string;
  name: string;
  type: ShopItemType;
  rarity: string;
  description?: string;
  set?: string;
  iconUrl?: string;
  featuredUrl?: string;
  introduction?: string;
  lastSeen?: string | null;
  previousShopDate?: string | null;
  shopAppearances?: number;
}

export interface ShopItemEntry {
  offerId: string;
  name: string;
  description?: string;
  type: ShopItemType;
  rarity: string;
  rarityColor?: string;
  set?: string;
  sectionId: string;
  sectionName: string;
  isBundle: boolean;
  bundleName?: string;
  bundleInfo?: string;
  bannerText?: string;
  regularPrice: number;
  finalPrice: number;
  discountAmount: number;
  inDate: string;
  outDate: string;
  sortPriority: number;
  imageUrl?: string;
  smallIconUrl?: string;
  items: ShopIncludedItem[];
  giftable?: boolean;
  refundable?: boolean;
  tags?: string[];
  lastSeen?: string | null;
  previousShopDate?: string | null;
  shopAppearances?: number;
}

export interface ShopSection {
  id: string;
  name: string;
  rank: number;
  entries: ShopItemEntry[];
}

export interface ShopSnapshot {
  hash: string;
  date: string;
  rotationDate: string;
  fetchedAt: string;
  vbuckIcon?: string;
  totalEntries: number;
  sections: ShopSection[];
  entries: ShopItemEntry[];
  source: "live" | "cache" | "stale-cache";
}

export interface CatalogCosmetic {
  id: string;
  name: string;
  description?: string;
  type: ShopItemType;
  rarity: string;
  set?: string;
  iconUrl?: string;
  featuredUrl?: string;
  introduction?: string;
  added?: string;
  lastSeen?: string | null;
  shopAppearances?: number;
}

export interface CatalogSetSummary {
  name: string;
  count: number;
  previewIconUrl?: string;
  types: string[];
  lastSeen?: string | null;
}

export type WatchTargetType = "item" | "set" | "bundle";
export type MatchScope = "standalone" | "bundle" | "both";

export interface WatchlistItem {
  id: string;
  targetType: WatchTargetType;
  targetId: string;
  name: string;
  itemType?: ShopItemType;
  set?: string;
  iconUrl?: string;
  matchScope: MatchScope;
  maxPrice: number | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastSeen?: string | null;
  previousShopDate?: string | null;
  shopAppearances?: number;
}

export type NotifyFrequency = "once_per_return" | "every_day";
export type DeliveryMode = "digest" | "individual";

export interface NotificationSettings {
  notifyFrequency: NotifyFrequency;
  deliveryMode: DeliveryMode;
  sendDailySummaryIfNoMatches: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  preferredDeliveryTime: string | null;
  timezone: string;
  updatedAt: string;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  notifyFrequency: "once_per_return",
  deliveryMode: "digest",
  sendDailySummaryIfNoMatches: false,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "08:00",
  preferredDeliveryTime: null,
  timezone: "UTC",
  updatedAt: new Date(0).toISOString(),
};

export type PushSubscriptionStatus = "active" | "expired" | "error";

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  deviceLabel?: string;
  status: PushSubscriptionStatus;
  createdAt: string;
  lastSuccessAt: string | null;
  lastError: string | null;
}

export type AlertHistoryStatus =
  | "sent"
  | "queued"
  | "no_devices"
  | "failed"
  | "simulated"
  | "test";

export type AlertHistoryKind = "match" | "daily_summary" | "test" | "simulated";

export interface AlertHistoryEntry {
  id: string;
  rotationDate: string;
  shopHash: string;
  kind: AlertHistoryKind;
  watchlistItemId: string | null;
  offerId: string | null;
  itemName: string;
  itemType?: ShopItemType;
  price: number | null;
  iconUrl: string | null;
  isBundle: boolean;
  matchKind: string;
  sentAt: string;
  deliveryCount: number;
  failedCount: number;
  status: AlertHistoryStatus;
  message?: string;
}

export interface PushPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  image?: string;
  tag?: string;
  data: {
    url: string;
    offerId?: string;
    rotationDate?: string;
    kind?: AlertHistoryKind;
  };
}

export interface PendingNotification {
  id: string;
  rotationDate: string;
  shopHash: string;
  payload: PushPayload;
  historyEntry: Omit<
    AlertHistoryEntry,
    "status" | "deliveryCount" | "failedCount" | "sentAt"
  >;
  queuedAt: string;
}

export interface RotationState {
  lastRotationDate: string | null;
  lastShopHash: string | null;
  lastCheckedAt: string | null;
  lastDailySummaryDate: string | null;
  notifiedKeysByDate: Record<string, string[]>;
  activeReturnKeys: string[];
  lastActiveRotationDate: string | null;
  pendingQuietHoursNotifications: PendingNotification[];
}

export interface CheckShopResult {
  checkedAt: string;
  rotationDate: string;
  shopHash: string;
  totalShopEntries: number;
  matchedCount: number;
  newNotificationsSent: number;
  queuedForQuietHours: number;
  dailySummarySent: boolean;
  flushedQueuedCount: number;
  skippedReason?: string;
  delivered: number;
  failed: number;
  expiredRemoved: number;
  matches: Array<{
    offerId: string;
    name: string;
    price: number;
    isBundle: boolean;
    watchlistItemId: string;
  }>;
}

export type StorageBackendName = "postgres" | "vercel-blob" | "local-file";

export interface CosmeticVariantOption {
  tag: string;
  name: string;
  image?: string;
}

export interface CosmeticVariant {
  channel: string;
  type: string;
  options: CosmeticVariantOption[];
}

export interface ShopHistoryRun {
  startDate: string;
  endDate: string;
  days: number;
}

export interface ItemDetailResponse {
  id: string;
  name: string;
  description?: string;
  type: ShopItemType;
  rarity: string;
  set?: string;
  setText?: string;
  introduction?: string;
  added?: string;
  showcaseVideo?: string;
  isBundle: boolean;
  images: {
    featured?: string;
    icon?: string;
    smallIcon?: string;
    legoLarge?: string;
    legoWide?: string;
    beanLarge?: string;
    renderImages?: string[];
  };
  variants: CosmeticVariant[];
  gameplayTags?: string[];
  metaTags?: string[];
  shopHistory: string[];
  shopHistoryRuns: ShopHistoryRun[];
  lastSeen: string | null;
  previousShopDate: string | null;
  firstSeen: string | null;
  shopAppearances: number;
  averageWaitDays: number | null;
  longestWaitDays: number | null;
  currentOffer: ShopItemEntry | null;
  shopOffers: ShopItemEntry[];
  sameSetItems: CatalogCosmetic[];
}
