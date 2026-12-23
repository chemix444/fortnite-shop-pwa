import crypto from "node:crypto";
import { connection, NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import { getCatalogLastSeenLookup } from "@/lib/fortnite/cosmetics";
import type {
  MatchScope,
  ShopSnapshot,
  WatchlistItem,
  WatchTargetType,
} from "@/lib/types";

const VALID_TARGET_TYPES = new Set<WatchTargetType>(["item", "set", "bundle"]);
const VALID_MATCH_SCOPES = new Set<MatchScope>(["standalone", "bundle", "both"]);

async function enrichWatchlistWithLastSeen(
  items: WatchlistItem[],
  db: DatabaseAdapter,
): Promise<WatchlistItem[]> {
  if (items.length === 0) return items;

  let lookup: Awaited<ReturnType<typeof getCatalogLastSeenLookup>> | null = null;
  let cachedShop: ShopSnapshot | null = null;

  try {
    [lookup, cachedShop] = await Promise.all([
      getCatalogLastSeenLookup().catch(() => null),
      db.getCachedShop().catch(() => null),
    ]);
  } catch {
    return items;
  }

  const shopEntries = cachedShop?.entries ?? [];

  return items.map((watch) => {
    const targetLower = watch.targetId.toLowerCase();
    const nameLower = watch.name.toLowerCase();

    if (watch.targetType === "bundle") {
      const matchedBundle = shopEntries.find(
        (e) =>
          e.isBundle &&
          (e.offerId.toLowerCase() === targetLower ||
            e.bundleName?.toLowerCase() === nameLower ||
            e.name.toLowerCase() === nameLower),
      );
      if (matchedBundle) {
        return {
          ...watch,
          lastSeen: matchedBundle.lastSeen ?? null,
          previousShopDate: matchedBundle.previousShopDate ?? null,
          shopAppearances: matchedBundle.shopAppearances ?? 0,
        };
      }
      if (watch.set && lookup) {
        const setLastSeen = lookup.bySetName.get(watch.set.toLowerCase()) ?? null;
        return {
          ...watch,
          lastSeen: setLastSeen,
          previousShopDate: null,
          shopAppearances: 0,
        };
      }
      return watch;
    }

    if (watch.targetType === "set") {
      const setLastSeen =
        lookup?.bySetName.get(targetLower) ??
        lookup?.bySetName.get(nameLower) ??
        null;
      const liveSetEntry = shopEntries.find(
        (e) =>
          e.set?.toLowerCase() === targetLower ||
          e.set?.toLowerCase() === nameLower,
      );
      return {
        ...watch,
        lastSeen: liveSetEntry?.lastSeen ?? setLastSeen,
        previousShopDate: liveSetEntry?.previousShopDate ?? null,
        shopAppearances: liveSetEntry?.shopAppearances ?? 0,
      };
    }

    // targetType === "item"
    const catInfo =
      lookup?.byItemId.get(targetLower) ?? lookup?.byItemName.get(nameLower);
    const liveItem = shopEntries
      .flatMap((e) => e.items)
      .find(
        (i) =>
          i.id.toLowerCase() === targetLower || i.name.toLowerCase() === nameLower,
      );

    if (liveItem) {
      return {
        ...watch,
        lastSeen: liveItem.lastSeen ?? catInfo?.lastSeen ?? null,
        previousShopDate: liveItem.previousShopDate ?? null,
        shopAppearances: liveItem.shopAppearances ?? catInfo?.shopAppearances ?? 0,
      };
    }

    if (catInfo) {
      return {
        ...watch,
        lastSeen: catInfo.lastSeen,
        previousShopDate: null,
        shopAppearances: catInfo.shopAppearances,
      };
    }

    return watch;
  });
}

export async function GET() {
  await connection();
  try {
    const db = getDb();
    const rawItems = await db.getWatchlist();
    const items = await enrichWatchlistWithLastSeen(rawItems, db);
    return NextResponse.json({ items });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch watchlist";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Partial<{
      targetType: WatchTargetType;
      targetId: string;
      name: string;
      itemType?: string;
      set?: string;
      iconUrl?: string;
      matchScope?: MatchScope;
      maxPrice?: number | null;
      enabled?: boolean;
    }> | null;

    if (!body || !body.targetType || !body.targetId?.trim() || !body.name?.trim()) {
      return NextResponse.json(
        { error: "targetType, targetId, and name are required." },
        { status: 400 },
      );
    }

    if (!VALID_TARGET_TYPES.has(body.targetType)) {
      return NextResponse.json(
        { error: "Invalid targetType. Expected item, set, or bundle." },
        { status: 400 },
      );
    }

    const matchScope: MatchScope =
      body.matchScope && VALID_MATCH_SCOPES.has(body.matchScope)
        ? body.matchScope
        : "both";

    const maxPrice =
      body.maxPrice === null || body.maxPrice === undefined
        ? null
        : Number.isFinite(Number(body.maxPrice)) && Number(body.maxPrice) >= 0
          ? Math.round(Number(body.maxPrice))
          : null;

    const nowIso = new Date().toISOString();
    const newItem: WatchlistItem = {
      id: crypto.randomUUID(),
      targetType: body.targetType,
      targetId: body.targetId.trim(),
      name: body.name.trim(),
      itemType: body.itemType?.trim() || undefined,
      set: body.set?.trim() || undefined,
      iconUrl: body.iconUrl?.trim() || undefined,
      matchScope,
      maxPrice,
      enabled: body.enabled ?? true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const db = getDb();
    const saved = await db.upsertWatchlistItem(newItem);
    const [item] = await enrichWatchlistWithLastSeen([saved], db);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save watchlist item";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
