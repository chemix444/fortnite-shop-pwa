import { connection, NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { fetchShopSnapshot } from "@/lib/fortnite/shop";
import type { ShopItemEntry, ShopSection } from "@/lib/types";

function filterEntry(
  entry: ShopItemEntry,
  searchLower: string,
  typeLower: string,
): boolean {
  if (typeLower && typeLower !== "all") {
    const entryTypeMatches = entry.type.toLowerCase() === typeLower;
    const itemTypeMatches = entry.items.some(
      (item) => item.type.toLowerCase() === typeLower,
    );
    if (!entryTypeMatches && !itemTypeMatches) {
      return false;
    }
  }

  if (searchLower) {
    const haystack = [
      entry.name,
      entry.description ?? "",
      entry.set ?? "",
      entry.sectionName,
      entry.bundleName ?? "",
      ...entry.items.flatMap((i) => [i.name, i.set ?? "", i.description ?? ""]),
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(searchLower)) {
      return false;
    }
  }

  return true;
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const db = getDb();
    const { searchParams } = request.nextUrl;
    const refresh = searchParams.get("refresh") === "1";
    const searchLower = searchParams.get("search")?.trim().toLowerCase() ?? "";
    const typeLower = searchParams.get("type")?.trim().toLowerCase() ?? "";

    const [snapshot, watchlist] = await Promise.all([
      fetchShopSnapshot({ forceRefresh: refresh, db }),
      db.getWatchlist(),
    ]);

    const watchlistIds = [
      ...new Set(watchlist.filter((w) => w.enabled).map((w) => w.targetId)),
    ];

    if (!searchLower && (!typeLower || typeLower === "all")) {
      return NextResponse.json({
        ...snapshot,
        watchlistIds,
      });
    }

    const filteredEntries = snapshot.entries.filter((entry) =>
      filterEntry(entry, searchLower, typeLower),
    );
    const filteredSections: ShopSection[] = snapshot.sections
      .map((section) => ({
        ...section,
        entries: section.entries.filter((entry) =>
          filterEntry(entry, searchLower, typeLower),
        ),
      }))
      .filter((section) => section.entries.length > 0);

    return NextResponse.json({
      ...snapshot,
      totalEntries: filteredEntries.length,
      entries: filteredEntries,
      sections: filteredSections,
      watchlistIds,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Fortnite shop";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
