import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { CatalogCosmetic, CatalogSetSummary } from "@/lib/types";

const COSMETICS_API_URL = "https://fortnite-api.com/v2/cosmetics/br?responseFlags=4";
const COSMETICS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 25_000;
const DISK_CACHE_PATH = path.join(os.tmpdir(), "fn-cosmetics-cache.json");

interface RawCosmeticItem {
  id?: string;
  name?: string;
  description?: string | null;
  type?: { value?: string; displayValue?: string };
  rarity?: { value?: string; displayValue?: string };
  series?: { value?: string };
  set?: { value?: string };
  images?: {
    icon?: string | null;
    smallIcon?: string | null;
    featured?: string | null;
  };
  introduction?: { text?: string | null };
  added?: string;
  shopHistory?: string[] | null;
}

interface CompactCosmeticsCache {
  version: 3;
  cachedAt: string;
  items: CatalogCosmetic[];
  sets: CatalogSetSummary[];
}

export interface CatalogLastSeenLookup {
  byItemId: Map<string, { lastSeen: string | null; shopAppearances: number }>;
  byItemName: Map<string, { lastSeen: string | null; shopAppearances: number }>;
  bySetName: Map<string, string | null>;
}

const globalForCosmetics = globalThis as typeof globalThis & {
  __fnCosmeticsCache?: CompactCosmeticsCache;
  __fnCosmeticsInFlight?: Promise<CompactCosmeticsCache>;
  __fnCosmeticsLookup?: { cachedAt: string; lookup: CatalogLastSeenLookup };
};

function isCacheFresh(cache: CompactCosmeticsCache, nowMs: number): boolean {
  const ts = Date.parse(cache.cachedAt);
  if (Number.isNaN(ts)) return false;
  return nowMs - ts < COSMETICS_CACHE_TTL_MS;
}

function extractLastSeen(shopHistory?: string[] | null): {
  lastSeen: string | null;
  shopAppearances: number;
} {
  if (!Array.isArray(shopHistory) || shopHistory.length === 0) {
    return { lastSeen: null, shopAppearances: 0 };
  }
  const uniqueDates = new Set<string>();
  let latestDay: string | null = null;
  for (const raw of shopHistory) {
    if (typeof raw !== "string") continue;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    if (!match) continue;
    const dayStr = match[1];
    uniqueDates.add(dayStr);
    if (!latestDay || dayStr > latestDay) {
      latestDay = dayStr;
    }
  }
  return {
    lastSeen: latestDay ? `${latestDay}T00:00:00Z` : null,
    shopAppearances: uniqueDates.size,
  };
}

function buildCompactCache(
  rawItems: RawCosmeticItem[],
  cachedAt: string,
): CompactCosmeticsCache {
  const items: CatalogCosmetic[] = [];
  const setsMap = new Map<
    string,
    {
      count: number;
      previewIconUrl?: string;
      types: Set<string>;
      lastSeen: string | null;
    }
  >();

  for (const raw of rawItems) {
    if (!raw.id || !raw.name) continue;
    const name = raw.name.trim();
    if (!name || name === "TBD") continue;

    const type = raw.type?.displayValue?.trim() || "Other";
    const rarity =
      raw.series?.value?.trim() ||
      raw.rarity?.displayValue?.trim() ||
      raw.rarity?.value?.trim() ||
      "Common";
    const set = raw.set?.value?.trim() || undefined;
    const iconUrl = raw.images?.icon || raw.images?.smallIcon || undefined;
    const featuredUrl = raw.images?.featured || undefined;
    const hist = extractLastSeen(raw.shopHistory);

    items.push({
      id: raw.id,
      name,
      description: raw.description?.trim() || undefined,
      type,
      rarity,
      set,
      iconUrl,
      featuredUrl,
      introduction: raw.introduction?.text?.trim() || undefined,
      added: raw.added || undefined,
      lastSeen: hist.lastSeen,
      shopAppearances: hist.shopAppearances,
    });

    if (set) {
      let summary = setsMap.get(set);
      if (!summary) {
        summary = {
          count: 0,
          previewIconUrl: iconUrl || featuredUrl,
          types: new Set<string>(),
          lastSeen: null,
        };
        setsMap.set(set, summary);
      }
      summary.count += 1;
      if (!summary.previewIconUrl && (iconUrl || featuredUrl)) {
        summary.previewIconUrl = iconUrl || featuredUrl;
      }
      if (hist.lastSeen && (!summary.lastSeen || hist.lastSeen > summary.lastSeen)) {
        summary.lastSeen = hist.lastSeen;
      }
      summary.types.add(type);
    }
  }

  items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const sets: CatalogSetSummary[] = [...setsMap.entries()]
    .map(([name, info]) => ({
      name,
      count: info.count,
      previewIconUrl: info.previewIconUrl,
      types: [...info.types].sort(),
      lastSeen: info.lastSeen,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    version: 3,
    cachedAt,
    items,
    sets,
  };
}

async function readDiskCache(): Promise<CompactCosmeticsCache | null> {
  try {
    const raw = await fs.readFile(DISK_CACHE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<CompactCosmeticsCache>;
    if (
      parsed &&
      parsed.version === 3 &&
      typeof parsed.cachedAt === "string" &&
      Array.isArray(parsed.items) &&
      Array.isArray(parsed.sets)
    ) {
      return parsed as CompactCosmeticsCache;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeDiskCache(cache: CompactCosmeticsCache): Promise<void> {
  try {
    const tmpPath = `${DISK_CACHE_PATH}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(cache), "utf8");
    await fs.rename(tmpPath, DISK_CACHE_PATH).catch(async () => {
      await fs.copyFile(tmpPath, DISK_CACHE_PATH);
      await fs.unlink(tmpPath).catch(() => {});
    });
  } catch {
    // Disk cache is best-effort only
  }
}

async function loadCatalog(): Promise<CompactCosmeticsCache> {
  const nowMs = Date.now();
  const mem = globalForCosmetics.__fnCosmeticsCache;
  if (mem && isCacheFresh(mem, nowMs)) {
    return mem;
  }

  const disk = await readDiskCache();
  if (disk && isCacheFresh(disk, nowMs)) {
    globalForCosmetics.__fnCosmeticsCache = disk;
    return disk;
  }

  if (globalForCosmetics.__fnCosmeticsInFlight) {
    return globalForCosmetics.__fnCosmeticsInFlight;
  }

  const promise = (async () => {
    try {
      const res = await fetch(COSMETICS_API_URL, {
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: {
          Accept: "application/json",
        },
      });
      if (!res.ok) {
        throw new Error(`Fortnite cosmetics API returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data?: RawCosmeticItem[] };
      const rawItems = Array.isArray(json.data) ? json.data : [];
      const compact = buildCompactCache(rawItems, new Date().toISOString());
      globalForCosmetics.__fnCosmeticsCache = compact;
      await writeDiskCache(compact);
      return compact;
    } catch (err) {
      const fallback = mem ?? disk;
      if (fallback) {
        return fallback;
      }
      throw err;
    } finally {
      globalForCosmetics.__fnCosmeticsInFlight = undefined;
    }
  })();

  globalForCosmetics.__fnCosmeticsInFlight = promise;
  return promise;
}

export async function getCatalogLastSeenLookup(): Promise<CatalogLastSeenLookup> {
  const catalog = await loadCatalog();
  if (
    globalForCosmetics.__fnCosmeticsLookup &&
    globalForCosmetics.__fnCosmeticsLookup.cachedAt === catalog.cachedAt
  ) {
    return globalForCosmetics.__fnCosmeticsLookup.lookup;
  }

  const byItemId = new Map<
    string,
    { lastSeen: string | null; shopAppearances: number }
  >();
  const byItemName = new Map<
    string,
    { lastSeen: string | null; shopAppearances: number }
  >();
  const bySetName = new Map<string, string | null>();

  for (const item of catalog.items) {
    const info = {
      lastSeen: item.lastSeen ?? null,
      shopAppearances: item.shopAppearances ?? 0,
    };
    byItemId.set(item.id.toLowerCase(), info);
    const nameKey = item.name.toLowerCase();
    const existing = byItemName.get(nameKey);
    if (
      !existing ||
      (info.lastSeen && (!existing.lastSeen || info.lastSeen > existing.lastSeen))
    ) {
      byItemName.set(nameKey, info);
    }
  }

  for (const setInfo of catalog.sets) {
    bySetName.set(setInfo.name.toLowerCase(), setInfo.lastSeen ?? null);
  }

  const lookup: CatalogLastSeenLookup = { byItemId, byItemName, bySetName };
  globalForCosmetics.__fnCosmeticsLookup = { cachedAt: catalog.cachedAt, lookup };
  return lookup;
}

export async function getCatalogItemById(
  id: string,
): Promise<CatalogCosmetic | null> {
  const catalog = await loadCatalog();
  const target = id.trim().toLowerCase();
  if (!target) return null;
  return catalog.items.find((item) => item.id.toLowerCase() === target) ?? null;
}

export async function getCatalogItemsBySet(
  setName: string,
  excludeId?: string,
  limit = 24,
): Promise<CatalogCosmetic[]> {
  const catalog = await loadCatalog();
  const targetSet = setName.trim().toLowerCase();
  if (!targetSet) return [];
  const excludeLower = excludeId?.trim().toLowerCase();
  const results: CatalogCosmetic[] = [];
  for (const item of catalog.items) {
    if (!item.set || item.set.toLowerCase() !== targetSet) continue;
    if (excludeLower && item.id.toLowerCase() === excludeLower) continue;
    results.push(item);
    if (results.length >= limit) break;
  }
  return results;
}

function rankTextMatch(text: string, queryLower: string): number {
  const lower = text.toLowerCase();
  if (lower === queryLower) return 0;
  if (lower.startsWith(queryLower)) return 1;
  if (lower.includes(queryLower)) return 2;
  return 99;
}

export async function searchCatalog(params: {
  q?: string;
  type?: string;
  rarity?: string;
  mode?: "items" | "sets";
  limit?: number;
  offset?: number;
}): Promise<{
  items?: CatalogCosmetic[];
  sets?: CatalogSetSummary[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number | null;
  cachedAt: string;
}> {
  const catalog = await loadCatalog();
  const mode = params.mode === "sets" ? "sets" : "items";
  const queryLower = params.q?.trim().toLowerCase() ?? "";
  const typeLower = params.type?.trim().toLowerCase() ?? "";
  const rarityLower = params.rarity?.trim().toLowerCase() ?? "";
  const rawLimit = typeof params.limit === "number" ? params.limit : 50;
  const limit = Math.max(1, Math.min(100, Math.floor(rawLimit)));
  const offset = Math.max(
    0,
    typeof params.offset === "number" && Number.isFinite(params.offset)
      ? Math.floor(params.offset)
      : 0,
  );

  if (mode === "sets") {
    let matched = catalog.sets;
    if (typeLower && typeLower !== "all") {
      matched = matched.filter((s) =>
        s.types.some((t) => t.toLowerCase() === typeLower),
      );
    }
    if (queryLower) {
      matched = matched
        .map((s) => ({ set: s, rank: rankTextMatch(s.name, queryLower) }))
        .filter((entry) => entry.rank < 99)
        .sort((a, b) => {
          if (a.rank !== b.rank) return a.rank - b.rank;
          if (b.set.count !== a.set.count) return b.set.count - a.set.count;
          return a.set.name.localeCompare(b.set.name);
        })
        .map((entry) => entry.set);
    }
    const page = matched.slice(offset, offset + limit);
    const hasMore = offset + page.length < matched.length;
    return {
      sets: page,
      total: matched.length,
      offset,
      limit,
      hasMore,
      nextOffset: hasMore ? offset + page.length : null,
      cachedAt: catalog.cachedAt,
    };
  }

  let matched = catalog.items;
  if (typeLower && typeLower !== "all") {
    matched = matched.filter((item) => item.type.toLowerCase() === typeLower);
  }
  if (rarityLower && rarityLower !== "all") {
    matched = matched.filter(
      (item) => item.rarity.toLowerCase() === rarityLower,
    );
  }
  if (queryLower) {
    const scored: Array<{ item: CatalogCosmetic; rank: number }> = [];
    for (const item of matched) {
      const nameRank = rankTextMatch(item.name, queryLower);
      const idRank = rankTextMatch(item.id, queryLower);
      const setRank = item.set ? rankTextMatch(item.set, queryLower) + 2 : 99;
      const best = Math.min(nameRank, idRank, setRank);
      if (best < 99) {
        scored.push({ item, rank: best });
      }
    }
    scored.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.item.name.localeCompare(b.item.name) || a.item.id.localeCompare(b.item.id);
    });
    const sorted = scored.map((entry) => entry.item);
    const page = sorted.slice(offset, offset + limit);
    const hasMore = offset + page.length < sorted.length;
    return {
      items: page,
      total: sorted.length,
      offset,
      limit,
      hasMore,
      nextOffset: hasMore ? offset + page.length : null,
      cachedAt: catalog.cachedAt,
    };
  }

  const page = matched.slice(offset, offset + limit);
  const hasMore = offset + page.length < matched.length;
  return {
    items: page,
    total: matched.length,
    offset,
    limit,
    hasMore,
    nextOffset: hasMore ? offset + page.length : null,
    cachedAt: catalog.cachedAt,
  };
}
