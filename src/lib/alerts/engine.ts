import crypto from "node:crypto";
import { getDb, DEFAULT_ROTATION_STATE, type DatabaseAdapter } from "@/lib/db";
import { fetchShopSnapshot } from "@/lib/fortnite/shop";
import { sendPushToAll } from "@/lib/push";
import type {
  AlertHistoryEntry,
  AlertHistoryStatus,
  CheckShopResult,
  NotificationSettings,
  PendingNotification,
  PushPayload,
  RotationState,
  ShopItemEntry,
  ShopSnapshot,
  WatchlistItem,
} from "@/lib/types";

const MAX_ROTATION_DATES_KEPT = 14;

export interface MatchCandidate {
  key: string;
  watch: WatchlistItem;
  entry: ShopItemEntry;
  matchKind: string;
}

export type SendPushFn = (
  payload: PushPayload,
  db: DatabaseAdapter,
) => Promise<{ delivered: number; failed: number; expiredRemoved: number }>;

export function formatVBucks(price: number): string {
  return `${price.toLocaleString("en-US")} V-Bucks`;
}

function parseTimeToMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

export function getLocalMinutesOfDay(date: Date, timezone?: string): number {
  const safeTz = timezone?.trim() || "UTC";
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  const parts = formatter.formatToParts(date);
  const hourPart = Number(
    parts.find((p) => p.type === "hour")?.value ?? "0",
  );
  const minutePart = Number(
    parts.find((p) => p.type === "minute")?.value ?? "0",
  );
  const normalizedHour = hourPart === 24 ? 0 : hourPart;
  return normalizedHour * 60 + minutePart;
}

export function isInQuietHours(
  now: Date,
  settings: NotificationSettings,
): boolean {
  const currentMinutes = getLocalMinutesOfDay(now, settings.timezone);

  if (settings.quietHoursEnabled) {
    const start = parseTimeToMinutes(settings.quietHoursStart);
    const end = parseTimeToMinutes(settings.quietHoursEnd);
    if (start !== null && end !== null && start !== end) {
      if (start < end) {
        if (currentMinutes >= start && currentMinutes < end) {
          return true;
        }
      } else {
        // Overnight window, e.g., 22:00 -> 08:00
        if (currentMinutes >= start || currentMinutes < end) {
          return true;
        }
      }
    }
  }

  const preferred = parseTimeToMinutes(settings.preferredDeliveryTime);
  if (preferred !== null && currentMinutes < preferred) {
    return true;
  }

  return false;
}

function matchesWatchlistRule(
  watch: WatchlistItem,
  entry: ShopItemEntry,
): string | null {
  if (!watch.enabled) return null;

  // Price filter
  if (watch.maxPrice !== null && entry.finalPrice > watch.maxPrice) {
    return null;
  }

  // Scope filter (bundles always allowed when explicitly watching a bundle)
  if (watch.targetType !== "bundle") {
    if (watch.matchScope === "standalone" && entry.isBundle) {
      return null;
    }
    if (watch.matchScope === "bundle" && !entry.isBundle) {
      return null;
    }
  }

  const targetIdLower = watch.targetId.trim().toLowerCase();
  const watchNameLower = watch.name.trim().toLowerCase();

  if (watch.targetType === "bundle") {
    if (!entry.isBundle) return null;
    const offerMatches = entry.offerId.trim().toLowerCase() === targetIdLower;
    const bundleNameMatches =
      entry.bundleName?.trim().toLowerCase() === watchNameLower;
    const entryNameMatches =
      entry.name.trim().toLowerCase() === watchNameLower;
    if (offerMatches || bundleNameMatches || entryNameMatches) {
      return "bundle";
    }
    return null;
  }

  if (watch.targetType === "set") {
    const entrySetLower = entry.set?.trim().toLowerCase();
    const matchesEntrySet =
      entrySetLower !== undefined &&
      (entrySetLower === targetIdLower || entrySetLower === watchNameLower);
    const matchesIncludedSet = entry.items.some((item) => {
      const s = item.set?.trim().toLowerCase();
      return s !== undefined && (s === targetIdLower || s === watchNameLower);
    });
    if (matchesEntrySet || matchesIncludedSet) {
      return entry.isBundle ? "set_bundle" : "set";
    }
    return null;
  }

  // targetType === 'item'
  const includedMatch = entry.items.find(
    (item) =>
      item.id.trim().toLowerCase() === targetIdLower ||
      item.name.trim().toLowerCase() === watchNameLower,
  );
  if (includedMatch) {
    return entry.isBundle ? "item_in_bundle" : "item_standalone";
  }

  if (
    !entry.isBundle &&
    entry.items.length <= 1 &&
    entry.name.trim().toLowerCase() === watchNameLower
  ) {
    return "item_standalone";
  }

  return null;
}

export function findWatchlistMatches(
  watchlist: WatchlistItem[],
  entries: ShopItemEntry[],
): MatchCandidate[] {
  const matches: MatchCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const watch of watchlist) {
    if (!watch.enabled) continue;
    for (const entry of entries) {
      const matchKind = matchesWatchlistRule(watch, entry);
      if (!matchKind) continue;
      const key = `${watch.id}::${entry.offerId}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      matches.push({ key, watch, entry, matchKind });
    }
  }

  return matches;
}

export function pruneNotifiedKeysByDate(
  record: Record<string, string[]>,
): Record<string, string[]> {
  const dates = Object.keys(record).sort((a, b) => b.localeCompare(a));
  const kept = dates.slice(0, MAX_ROTATION_DATES_KEPT);
  const pruned: Record<string, string[]> = {};
  for (const dateKey of kept) {
    pruned[dateKey] = [...new Set(record[dateKey])];
  }
  return pruned;
}

export function buildDigestPayload(
  matches: MatchCandidate[],
  rotationDate: string,
): PushPayload {
  const first = matches[0];
  if (matches.length === 1) {
    const suffix = first.entry.isBundle ? " (Bundle)" : "";
    return {
      title: `Shop Match: ${first.entry.name}${suffix}`,
      body: `${first.entry.name} is in today's shop for ${formatVBucks(first.entry.finalPrice)}.`,
      icon: first.entry.smallIconUrl || first.entry.imageUrl || "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      image: first.entry.imageUrl,
      tag: `fn-match-${rotationDate}-${first.entry.offerId}`,
      data: {
        url: `/?tab=shop&offer=${encodeURIComponent(first.entry.offerId)}`,
        offerId: first.entry.offerId,
        rotationDate,
        kind: "match",
      },
    };
  }

  const previewLines = matches
    .slice(0, 3)
    .map((m) => `${m.entry.name} (${m.entry.finalPrice.toLocaleString("en-US")})`)
    .join(", ");
  const extraCount = matches.length - 3;
  const extraText = extraCount > 0 ? ` +${extraCount} more` : "";

  return {
    title: `${matches.length} Shop Matches Found!`,
    body: `${previewLines}${extraText}`,
    icon: first.entry.smallIconUrl || first.entry.imageUrl || "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    image: first.entry.imageUrl,
    tag: `fn-digest-${rotationDate}`,
    data: {
      url: `/?tab=shop&offer=${encodeURIComponent(first.entry.offerId)}`,
      offerId: first.entry.offerId,
      rotationDate,
      kind: "match",
    },
  };
}

export function buildIndividualPayload(
  match: MatchCandidate,
  rotationDate: string,
): PushPayload {
  const bundleLabel = match.entry.isBundle ? " (Bundle)" : "";
  return {
    title: `${match.entry.name}${bundleLabel}`,
    body: `Back in the Fortnite shop for ${formatVBucks(match.entry.finalPrice)}!`,
    icon: match.entry.smallIconUrl || match.entry.imageUrl || "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    image: match.entry.imageUrl,
    tag: `fn-match-${rotationDate}-${match.entry.offerId}`,
    data: {
      url: `/?tab=shop&offer=${encodeURIComponent(match.entry.offerId)}`,
      offerId: match.entry.offerId,
      rotationDate,
      kind: "match",
    },
  };
}

function buildDailySummaryPayload(
  rotationDate: string,
  totalShopEntries: number,
): PushPayload {
  return {
    title: "FN Shop Watch Daily Summary",
    body: `Today's shop (${rotationDate}) has ${totalShopEntries} offers — no watchlist matches.`,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    tag: `fn-summary-${rotationDate}`,
    data: {
      url: "/?tab=shop",
      rotationDate,
      kind: "daily_summary",
    },
  };
}

function resolveDeliveryStatus(
  delivery: { delivered: number; failed: number },
): AlertHistoryStatus {
  if (delivery.delivered > 0) return "sent";
  if (delivery.failed > 0) return "failed";
  return "no_devices";
}

function buildPendingForMatches(
  matches: MatchCandidate[],
  snapshot: ShopSnapshot,
  deliveryMode: NotificationSettings["deliveryMode"],
  nowIso: string,
): PendingNotification[] {
  if (matches.length === 0) return [];

  if (deliveryMode === "digest") {
    const first = matches[0];
    const payload = buildDigestPayload(matches, snapshot.rotationDate);
    return [
      {
        id: crypto.randomUUID(),
        rotationDate: snapshot.rotationDate,
        shopHash: snapshot.hash,
        payload,
        queuedAt: nowIso,
        historyEntry: {
          id: crypto.randomUUID(),
          rotationDate: snapshot.rotationDate,
          shopHash: snapshot.hash,
          kind: "match",
          watchlistItemId: matches.length === 1 ? first.watch.id : null,
          offerId: first.entry.offerId,
          itemName:
            matches.length === 1
              ? first.entry.name
              : `${matches.length} matched items`,
          itemType: matches.length === 1 ? first.entry.type : undefined,
          price: matches.length === 1 ? first.entry.finalPrice : null,
          iconUrl: first.entry.smallIconUrl || first.entry.imageUrl || null,
          isBundle: matches.length === 1 ? first.entry.isBundle : false,
          matchKind: matches.length === 1 ? first.matchKind : "digest",
          message: payload.body,
        },
      },
    ];
  }

  return matches.map((match) => {
    const payload = buildIndividualPayload(match, snapshot.rotationDate);
    return {
      id: crypto.randomUUID(),
      rotationDate: snapshot.rotationDate,
      shopHash: snapshot.hash,
      payload,
      queuedAt: nowIso,
      historyEntry: {
        id: crypto.randomUUID(),
        rotationDate: snapshot.rotationDate,
        shopHash: snapshot.hash,
        kind: "match",
        watchlistItemId: match.watch.id,
        offerId: match.entry.offerId,
        itemName: match.entry.name,
        itemType: match.entry.type,
        price: match.entry.finalPrice,
        iconUrl: match.entry.smallIconUrl || match.entry.imageUrl || null,
        isBundle: match.entry.isBundle,
        matchKind: match.matchKind,
        message: payload.body,
      },
    };
  });
}

export async function runShopCheck(options?: {
  forceRefresh?: boolean;
  ignoreQuietHours?: boolean;
  db?: DatabaseAdapter;
  shopSnapshot?: ShopSnapshot;
  now?: Date;
  sendPush?: SendPushFn;
}): Promise<CheckShopResult> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const ignoreQuietHours = options?.ignoreQuietHours ?? false;
  const sendPush: SendPushFn = options?.sendPush ?? sendPushToAll;

  const snapshot =
    options?.shopSnapshot ??
    (await fetchShopSnapshot({
      forceRefresh: options?.forceRefresh,
      db,
    }));

  const [watchlist, settings, rawRotationState] = await Promise.all([
    db.getWatchlist(),
    db.getSettings(),
    db.getRotationState(),
  ]);

  const rotationState: RotationState = {
    ...DEFAULT_ROTATION_STATE,
    ...rawRotationState,
    notifiedKeysByDate: { ...(rawRotationState.notifiedKeysByDate ?? {}) },
    activeReturnKeys: [...(rawRotationState.activeReturnKeys ?? [])],
    pendingQuietHoursNotifications: [
      ...(rawRotationState.pendingQuietHoursNotifications ?? []),
    ],
  };

  const { rotationDate } = snapshot;
  const deferred = !ignoreQuietHours && isInQuietHours(now, settings);

  let totalDelivered = 0;
  let totalFailed = 0;
  let totalExpiredRemoved = 0;
  let flushedQueuedCount = 0;
  let newNotificationsSent = 0;
  let queuedForQuietHours = 0;
  let dailySummarySent = false;
  const historyToAppend: AlertHistoryEntry[] = [];

  // 1. Flush any previously queued notifications if no longer in quiet hours
  if (!deferred && rotationState.pendingQuietHoursNotifications.length > 0) {
    const toFlush = rotationState.pendingQuietHoursNotifications;
    rotationState.pendingQuietHoursNotifications = [];
    for (const pending of toFlush) {
      const delivery = await sendPush(pending.payload, db);
      totalDelivered += delivery.delivered;
      totalFailed += delivery.failed;
      totalExpiredRemoved += delivery.expiredRemoved;
      flushedQueuedCount += 1;
      historyToAppend.push({
        ...pending.historyEntry,
        sentAt: nowIso,
        deliveryCount: delivery.delivered,
        failedCount: delivery.failed,
        status: resolveDeliveryStatus(delivery),
      });
    }
  }

  // 2. Match watchlist items against current shop
  const allMatches = findWatchlistMatches(watchlist, snapshot.entries);
  const currentActiveKeys = [...new Set(allMatches.map((m) => m.key))];
  const previousActiveKeys = new Set(rotationState.activeReturnKeys);
  const alreadyNotifiedToday = new Set(
    rotationState.notifiedKeysByDate[rotationDate] ?? [],
  );
  const isNewRotationDate = rotationState.lastActiveRotationDate !== rotationDate;

  const newMatches = allMatches.filter((match) => {
    if (alreadyNotifiedToday.has(match.key)) {
      return false;
    }
    if (
      settings.notifyFrequency === "once_per_return" &&
      isNewRotationDate &&
      previousActiveKeys.has(match.key)
    ) {
      return false;
    }
    return true;
  });

  // Update activeReturnKeys for continuity tracking
  if (isNewRotationDate) {
    rotationState.activeReturnKeys = currentActiveKeys;
    rotationState.lastActiveRotationDate = rotationDate;
  } else {
    rotationState.activeReturnKeys = [
      ...new Set([...rotationState.activeReturnKeys, ...currentActiveKeys]),
    ];
  }

  // 3. Dispatch or queue notifications for new matches
  if (newMatches.length > 0) {
    const pendingItems = buildPendingForMatches(
      newMatches,
      snapshot,
      settings.deliveryMode,
      nowIso,
    );

    const updatedNotified = new Set(alreadyNotifiedToday);
    for (const match of newMatches) {
      updatedNotified.add(match.key);
    }
    rotationState.notifiedKeysByDate[rotationDate] = [...updatedNotified];

    if (deferred) {
      rotationState.pendingQuietHoursNotifications.push(...pendingItems);
      queuedForQuietHours = pendingItems.length;
      for (const item of pendingItems) {
        historyToAppend.push({
          ...item.historyEntry,
          sentAt: nowIso,
          deliveryCount: 0,
          failedCount: 0,
          status: "queued",
        });
      }
    } else {
      for (const item of pendingItems) {
        const delivery = await sendPush(item.payload, db);
        totalDelivered += delivery.delivered;
        totalFailed += delivery.failed;
        totalExpiredRemoved += delivery.expiredRemoved;
        newNotificationsSent += 1;
        historyToAppend.push({
          ...item.historyEntry,
          sentAt: nowIso,
          deliveryCount: delivery.delivered,
          failedCount: delivery.failed,
          status: resolveDeliveryStatus(delivery),
        });
      }
    }
  } else if (
    settings.sendDailySummaryIfNoMatches &&
    !deferred &&
    allMatches.length === 0 &&
    (rotationState.notifiedKeysByDate[rotationDate]?.length ?? 0) === 0 &&
    rotationState.lastDailySummaryDate !== rotationDate
  ) {
    const summaryPayload = buildDailySummaryPayload(
      rotationDate,
      snapshot.totalEntries,
    );
    const delivery = await sendPush(summaryPayload, db);
    totalDelivered += delivery.delivered;
    totalFailed += delivery.failed;
    totalExpiredRemoved += delivery.expiredRemoved;
    dailySummarySent = true;
    rotationState.lastDailySummaryDate = rotationDate;
    historyToAppend.push({
      id: crypto.randomUUID(),
      rotationDate,
      shopHash: snapshot.hash,
      kind: "daily_summary",
      watchlistItemId: null,
      offerId: null,
      itemName: "Daily Shop Summary",
      price: null,
      iconUrl: null,
      isBundle: false,
      matchKind: "daily_summary",
      sentAt: nowIso,
      deliveryCount: delivery.delivered,
      failedCount: delivery.failed,
      status: resolveDeliveryStatus(delivery),
      message: summaryPayload.body,
    });
  }

  // 4. Finalize & persist rotation state + history
  rotationState.lastRotationDate = rotationDate;
  rotationState.lastShopHash = snapshot.hash;
  rotationState.lastCheckedAt = nowIso;
  rotationState.notifiedKeysByDate = pruneNotifiedKeysByDate(
    rotationState.notifiedKeysByDate,
  );

  await Promise.all([
    db.saveRotationState(rotationState),
    historyToAppend.length > 0
      ? db.appendAlertHistory(historyToAppend)
      : Promise.resolve(),
  ]);

  let skippedReason: string | undefined;
  if (allMatches.length === 0 && !dailySummarySent && flushedQueuedCount === 0) {
    skippedReason = "no_matches";
  } else if (
    allMatches.length > 0 &&
    newMatches.length === 0 &&
    flushedQueuedCount === 0
  ) {
    skippedReason = "already_notified";
  } else if (queuedForQuietHours > 0) {
    skippedReason = "quiet_hours";
  }

  return {
    checkedAt: nowIso,
    rotationDate,
    shopHash: snapshot.hash,
    totalShopEntries: snapshot.totalEntries,
    matchedCount: allMatches.length,
    newNotificationsSent,
    queuedForQuietHours,
    dailySummarySent,
    flushedQueuedCount,
    skippedReason,
    delivered: totalDelivered,
    failed: totalFailed,
    expiredRemoved: totalExpiredRemoved,
    matches: allMatches.map((m) => ({
      offerId: m.entry.offerId,
      name: m.entry.name,
      price: m.entry.finalPrice,
      isBundle: m.entry.isBundle,
      watchlistItemId: m.watch.id,
    })),
  };
}
