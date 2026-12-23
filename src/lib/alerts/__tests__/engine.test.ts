import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  findWatchlistMatches,
  isInQuietHours,
  pruneNotifiedKeysByDate,
  runShopCheck,
} from "@/lib/alerts/engine";
import { LocalFileAdapter } from "@/lib/db/local";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationSettings,
  type PushPayload,
  type ShopItemEntry,
  type ShopSnapshot,
  type WatchlistItem,
} from "@/lib/types";

const tempDirs: string[] = [];

async function makeTempDb(): Promise<LocalFileAdapter> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fn-alert-test-"));
  tempDirs.push(dir);
  return new LocalFileAdapter(dir);
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

function makeEntry(overrides: Partial<ShopItemEntry>): ShopItemEntry {
  return {
    offerId: "offer-default",
    name: "Renegade Raider",
    type: "Outfit",
    rarity: "Rare",
    set: "Storm Scavenger",
    sectionId: "featured",
    sectionName: "Featured",
    isBundle: false,
    regularPrice: 1200,
    finalPrice: 1200,
    discountAmount: 0,
    inDate: "2026-12-23T00:00:00Z",
    outDate: "2026-12-24T00:00:00Z",
    sortPriority: 0,
    items: [
      {
        id: "CID_028_Athena_Commando_F",
        name: "Renegade Raider",
        type: "Outfit",
        rarity: "Rare",
        set: "Storm Scavenger",
      },
    ],
    ...overrides,
  };
}

function makeSnapshot(
  rotationDate: string,
  entries: ShopItemEntry[],
  hash = `hash-${rotationDate}`,
): ShopSnapshot {
  return {
    hash,
    date: `${rotationDate}T00:00:00Z`,
    rotationDate,
    fetchedAt: `${rotationDate}T00:05:00Z`,
    totalEntries: entries.length,
    sections: [
      {
        id: "featured",
        name: "Featured",
        rank: 100,
        entries,
      },
    ],
    entries,
    source: "live",
  };
}

function makeWatch(overrides: Partial<WatchlistItem>): WatchlistItem {
  const now = "2026-12-01T00:00:00Z";
  return {
    id: "watch-1",
    targetType: "item",
    targetId: "CID_028_Athena_Commando_F",
    name: "Renegade Raider",
    matchScope: "both",
    maxPrice: null,
    enabled: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeSettings(
  overrides?: Partial<NotificationSettings>,
): NotificationSettings {
  return {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    ...overrides,
  };
}

describe("findWatchlistMatches", () => {
  const standalone = makeEntry({
    offerId: "offer-solo",
    name: "Renegade Raider",
    isBundle: false,
    finalPrice: 1200,
  });

  const bundle = makeEntry({
    offerId: "offer-bundle",
    name: "Storm Scavenger Bundle",
    bundleName: "Storm Scavenger Bundle",
    type: "Bundle",
    isBundle: true,
    regularPrice: 3000,
    finalPrice: 2000,
    discountAmount: 1000,
    items: [
      {
        id: "CID_028_Athena_Commando_F",
        name: "Renegade Raider",
        type: "Outfit",
        rarity: "Rare",
        set: "Storm Scavenger",
      },
      {
        id: "Pickaxe_01",
        name: "Raider's Revenge",
        type: "Pickaxe",
        rarity: "Rare",
        set: "Storm Scavenger",
      },
    ],
  });

  it("respects matchScope standalone, bundle, and both", () => {
    expect(
      findWatchlistMatches(
        [makeWatch({ matchScope: "standalone" })],
        [standalone, bundle],
      ).map((m) => m.entry.offerId),
    ).toEqual(["offer-solo"]);

    expect(
      findWatchlistMatches(
        [makeWatch({ matchScope: "bundle" })],
        [standalone, bundle],
      ).map((m) => m.entry.offerId),
    ).toEqual(["offer-bundle"]);

    expect(
      findWatchlistMatches(
        [makeWatch({ matchScope: "both" })],
        [standalone, bundle],
      ).map((m) => m.entry.offerId),
    ).toEqual(["offer-solo", "offer-bundle"]);
  });

  it("filters out entries exceeding maxPrice", () => {
    expect(
      findWatchlistMatches(
        [makeWatch({ matchScope: "both", maxPrice: 1500 })],
        [standalone, bundle],
      ).map((m) => m.entry.offerId),
    ).toEqual(["offer-solo"]);

    expect(
      findWatchlistMatches(
        [makeWatch({ matchScope: "both", maxPrice: 500 })],
        [standalone, bundle],
      ),
    ).toEqual([]);
  });

  it("matches sets case-insensitively across standalone and bundle items", () => {
    const watch = makeWatch({
      id: "watch-set",
      targetType: "set",
      targetId: "storm scavenger",
      name: "Storm Scavenger",
      matchScope: "both",
    });
    expect(
      findWatchlistMatches([watch], [standalone, bundle]).map(
        (m) => m.entry.offerId,
      ),
    ).toEqual(["offer-solo", "offer-bundle"]);
  });

  it("matches bundles by offerId or bundleName regardless of matchScope", () => {
    const byName = makeWatch({
      id: "watch-bundle-name",
      targetType: "bundle",
      targetId: "other-id",
      name: "storm scavenger bundle",
      matchScope: "standalone",
    });
    expect(
      findWatchlistMatches([byName], [standalone, bundle]).map(
        (m) => m.entry.offerId,
      ),
    ).toEqual(["offer-bundle"]);

    const byId = makeWatch({
      id: "watch-bundle-id",
      targetType: "bundle",
      targetId: "offer-bundle",
      name: "Different Name",
      matchScope: "standalone",
    });
    expect(
      findWatchlistMatches([byId], [standalone, bundle]).map(
        (m) => m.entry.offerId,
      ),
    ).toEqual(["offer-bundle"]);
  });

  it("ignores disabled watchlist items", () => {
    expect(
      findWatchlistMatches([makeWatch({ enabled: false })], [standalone]),
    ).toEqual([]);
  });
});

describe("isInQuietHours", () => {
  it("handles overnight quiet hours across timezones", () => {
    const settings = makeSettings({
      quietHoursEnabled: true,
      quietHoursStart: "22:00",
      quietHoursEnd: "08:00",
      timezone: "America/New_York",
    });

    // 2026-12-23T04:00:00Z is 23:00 EST (Dec 22) -> inside quiet hours
    expect(isInQuietHours(new Date("2026-12-23T04:00:00Z"), settings)).toBe(
      true,
    );
    // 2026-12-23T12:30:00Z is 07:30 EST -> inside quiet hours
    expect(isInQuietHours(new Date("2026-12-23T12:30:00Z"), settings)).toBe(
      true,
    );
    // 2026-12-23T13:30:00Z is 08:30 EST -> outside quiet hours
    expect(isInQuietHours(new Date("2026-12-23T13:30:00Z"), settings)).toBe(
      false,
    );
  });

  it("handles same-day quiet hours windows", () => {
    const settings = makeSettings({
      quietHoursEnabled: true,
      quietHoursStart: "09:00",
      quietHoursEnd: "17:00",
      timezone: "UTC",
    });

    expect(isInQuietHours(new Date("2026-12-23T10:00:00Z"), settings)).toBe(
      true,
    );
    expect(isInQuietHours(new Date("2026-12-23T17:00:00Z"), settings)).toBe(
      false,
    );
  });

  it("defers delivery until preferredDeliveryTime", () => {
    const settings = makeSettings({
      quietHoursEnabled: false,
      preferredDeliveryTime: "09:00",
      timezone: "America/Los_Angeles",
    });

    // 16:30Z = 08:30 PST -> before 09:00 -> defer
    expect(isInQuietHours(new Date("2026-12-23T16:30:00Z"), settings)).toBe(
      true,
    );
    // 17:00Z = 09:00 PST -> allowed
    expect(isInQuietHours(new Date("2026-12-23T17:00:00Z"), settings)).toBe(
      false,
    );
  });

  it("falls back safely to UTC for invalid timezone strings", () => {
    const settings = makeSettings({
      quietHoursEnabled: true,
      quietHoursStart: "00:00",
      quietHoursEnd: "06:00",
      timezone: "Invalid/Zone",
    });

    expect(isInQuietHours(new Date("2026-12-23T02:00:00Z"), settings)).toBe(
      true,
    );
    expect(isInQuietHours(new Date("2026-12-23T08:00:00Z"), settings)).toBe(
      false,
    );
  });
});

describe("runShopCheck", () => {
  it("deduplicates same-day checks", async () => {
    const db = await makeTempDb();
    await db.upsertWatchlistItem(makeWatch({}));
    const sent: PushPayload[] = [];
    const sendPush = async (p: PushPayload) => {
      sent.push(p);
      return { delivered: 1, failed: 0, expiredRemoved: 0 };
    };
    const snapshot = makeSnapshot("2026-12-23", [makeEntry({})]);

    const first = await runShopCheck({
      db,
      shopSnapshot: snapshot,
      now: new Date("2026-12-23T00:05:00Z"),
      sendPush,
    });
    const second = await runShopCheck({
      db,
      shopSnapshot: snapshot,
      now: new Date("2026-12-23T01:00:00Z"),
      sendPush,
    });

    expect(first.newNotificationsSent).toBe(1);
    expect(second.newNotificationsSent).toBe(0);
    expect(second.skippedReason).toBe("already_notified");
    expect(sent).toHaveLength(1);
  });

  it("supports once_per_return across consecutive days and re-triggers after leaving", async () => {
    const db = await makeTempDb();
    await db.upsertWatchlistItem(makeWatch({}));
    await db.updateSettings({ notifyFrequency: "once_per_return" });
    const sent: PushPayload[] = [];
    const sendPush = async (p: PushPayload) => {
      sent.push(p);
      return { delivered: 1, failed: 0, expiredRemoved: 0 };
    };

    const item = makeEntry({});

    // Day 1: present -> notify
    const day1 = await runShopCheck({
      db,
      shopSnapshot: makeSnapshot("2026-12-01", [item]),
      now: new Date("2026-12-01T00:05:00Z"),
      sendPush,
    });
    // Day 2: still present -> skip
    const day2 = await runShopCheck({
      db,
      shopSnapshot: makeSnapshot("2026-12-02", [item]),
      now: new Date("2026-12-02T00:05:00Z"),
      sendPush,
    });
    // Day 3: absent -> clears activeReturnKeys
    const day3 = await runShopCheck({
      db,
      shopSnapshot: makeSnapshot("2026-12-03", []),
      now: new Date("2026-12-03T00:05:00Z"),
      sendPush,
    });
    // Day 10: returns -> notify again!
    const day10 = await runShopCheck({
      db,
      shopSnapshot: makeSnapshot("2026-12-10", [item]),
      now: new Date("2026-12-10T00:05:00Z"),
      sendPush,
    });

    expect(day1.newNotificationsSent).toBe(1);
    expect(day2.newNotificationsSent).toBe(0);
    expect(day3.matchedCount).toBe(0);
    expect(day10.newNotificationsSent).toBe(1);
    expect(sent).toHaveLength(2);
  });

  it("supports every_day notifyFrequency on consecutive rotations", async () => {
    const db = await makeTempDb();
    await db.upsertWatchlistItem(makeWatch({}));
    await db.updateSettings({ notifyFrequency: "every_day" });
    const sent: PushPayload[] = [];
    const sendPush = async (p: PushPayload) => {
      sent.push(p);
      return { delivered: 1, failed: 0, expiredRemoved: 0 };
    };
    const item = makeEntry({});

    await runShopCheck({
      db,
      shopSnapshot: makeSnapshot("2026-12-01", [item]),
      now: new Date("2026-12-01T00:05:00Z"),
      sendPush,
    });
    await runShopCheck({
      db,
      shopSnapshot: makeSnapshot("2026-12-02", [item]),
      now: new Date("2026-12-02T00:05:00Z"),
      sendPush,
    });

    expect(sent).toHaveLength(2);
  });

  it("queues during quiet hours and flushes once outside quiet hours", async () => {
    const db = await makeTempDb();
    await db.upsertWatchlistItem(makeWatch({}));
    await db.updateSettings({
      quietHoursEnabled: true,
      quietHoursStart: "22:00",
      quietHoursEnd: "08:00",
      preferredDeliveryTime: "09:00",
      timezone: "UTC",
    });

    const sent: PushPayload[] = [];
    const sendPush = async (p: PushPayload) => {
      sent.push(p);
      return { delivered: 1, failed: 0, expiredRemoved: 0 };
    };
    const snapshot = makeSnapshot("2026-12-23", [makeEntry({})]);

    // 00:05 UTC -> queued
    const queuedRes = await runShopCheck({
      db,
      shopSnapshot: snapshot,
      now: new Date("2026-12-23T00:05:00Z"),
      sendPush,
    });
    expect(queuedRes.queuedForQuietHours).toBe(1);
    expect(queuedRes.newNotificationsSent).toBe(0);
    expect(sent).toHaveLength(0);

    // 08:30 UTC -> still before preferredDeliveryTime 09:00
    const stillWaiting = await runShopCheck({
      db,
      shopSnapshot: snapshot,
      now: new Date("2026-12-23T08:30:00Z"),
      sendPush,
    });
    expect(stillWaiting.flushedQueuedCount).toBe(0);
    expect(sent).toHaveLength(0);

    // 09:00 UTC -> flushed!
    const flushed = await runShopCheck({
      db,
      shopSnapshot: snapshot,
      now: new Date("2026-12-23T09:00:00Z"),
      sendPush,
    });
    expect(flushed.flushedQueuedCount).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it("sends digest (1 push) vs individual (N pushes)", async () => {
    const itemA = makeEntry({
      offerId: "offer-a",
      name: "Renegade Raider",
      finalPrice: 1200,
    });
    const itemB = makeEntry({
      offerId: "offer-b",
      name: "Aerial Assault Trooper",
      finalPrice: 1200,
      items: [
        {
          id: "CID_017",
          name: "Aerial Assault Trooper",
          type: "Outfit",
          rarity: "Rare",
          set: "Storm Scavenger",
        },
      ],
    });
    const watchSet = makeWatch({
      id: "watch-set",
      targetType: "set",
      targetId: "Storm Scavenger",
      name: "Storm Scavenger",
    });

    // Digest
    const digestDb = await makeTempDb();
    await digestDb.upsertWatchlistItem(watchSet);
    await digestDb.updateSettings({ deliveryMode: "digest" });
    const digestSent: PushPayload[] = [];
    await runShopCheck({
      db: digestDb,
      shopSnapshot: makeSnapshot("2026-12-23", [itemA, itemB]),
      now: new Date("2026-12-23T00:05:00Z"),
      sendPush: async (p) => {
        digestSent.push(p);
        return { delivered: 1, failed: 0, expiredRemoved: 0 };
      },
    });
    expect(digestSent).toHaveLength(1);
    expect(digestSent[0].title).toContain("2 Shop Matches");
    expect(digestSent[0].data.url).toBe("/?tab=shop&offer=offer-a");

    // Individual
    const indivDb = await makeTempDb();
    await indivDb.upsertWatchlistItem(watchSet);
    await indivDb.updateSettings({ deliveryMode: "individual" });
    const indivSent: PushPayload[] = [];
    await runShopCheck({
      db: indivDb,
      shopSnapshot: makeSnapshot("2026-12-23", [itemA, itemB]),
      now: new Date("2026-12-23T00:05:00Z"),
      sendPush: async (p) => {
        indivSent.push(p);
        return { delivered: 1, failed: 0, expiredRemoved: 0 };
      },
    });
    expect(indivSent).toHaveLength(2);
    expect(indivSent.map((p) => p.data.offerId)).toEqual([
      "offer-a",
      "offer-b",
    ]);
  });

  it("sends daily summary once per day when no matches exist", async () => {
    const db = await makeTempDb();
    await db.upsertWatchlistItem(makeWatch({}));
    await db.updateSettings({ sendDailySummaryIfNoMatches: true });

    const sent: PushPayload[] = [];
    const sendPush = async (p: PushPayload) => {
      sent.push(p);
      return { delivered: 1, failed: 0, expiredRemoved: 0 };
    };
    const emptyShop = makeSnapshot("2026-12-23", []);

    const first = await runShopCheck({
      db,
      shopSnapshot: emptyShop,
      now: new Date("2026-12-23T00:05:00Z"),
      sendPush,
    });
    const second = await runShopCheck({
      db,
      shopSnapshot: emptyShop,
      now: new Date("2026-12-23T01:00:00Z"),
      sendPush,
    });

    expect(first.dailySummarySent).toBe(true);
    expect(second.dailySummarySent).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0].data.kind).toBe("daily_summary");
  });

  it("prunes notifiedKeysByDate to the last 14 dates", () => {
    const input: Record<string, string[]> = {};
    for (let day = 1; day <= 20; day++) {
      const dd = String(day).padStart(2, "0");
      input[`2026-12-${dd}`] = [`key-${dd}`];
    }
    const pruned = pruneNotifiedKeysByDate(input);
    const keys = Object.keys(pruned);
    expect(keys).toHaveLength(14);
    expect(pruned["2026-12-20"]).toEqual(["key-20"]);
    expect(pruned["2026-12-07"]).toEqual(["key-07"]);
    expect(pruned["2026-12-06"]).toBeUndefined();
  });
});
