import type { DatabaseAdapter } from "@/lib/db/types";
import type {
  ShopIncludedItem,
  ShopItemEntry,
  ShopItemType,
  ShopSection,
  ShopSnapshot,
} from "@/lib/types";

const SHOP_API_URL = "https://fortnite-api.com/v2/shop?responseFlags=4";
const SHOP_CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const ONE_DAY_GAP_MS = 1.5 * 86_400_000;

interface RawImageSet {
  smallIcon?: string | null;
  icon?: string | null;
  featured?: string | null;
  small?: string | null;
  large?: string | null;
}

interface RawNamedValue {
  value?: string | null;
  displayValue?: string | null;
  backendValue?: string | null;
  text?: string | null;
}

interface RawBrItem {
  id?: string;
  name?: string;
  description?: string | null;
  type?: RawNamedValue;
  rarity?: RawNamedValue;
  series?: RawNamedValue;
  set?: RawNamedValue;
  images?: RawImageSet;
  introduction?: { text?: string | null };
  shopHistory?: string[] | null;
}

interface RawTrack {
  id?: string;
  title?: string;
  artist?: string;
  albumArt?: string | null;
  releaseYear?: number;
  shopHistory?: string[] | null;
}

interface RawInstrument {
  id?: string;
  name?: string;
  description?: string | null;
  type?: RawNamedValue;
  rarity?: RawNamedValue;
  series?: RawNamedValue;
  images?: RawImageSet;
  shopHistory?: string[] | null;
}

interface RawCar {
  id?: string;
  vehicleId?: string;
  name?: string;
  description?: string | null;
  type?: RawNamedValue;
  rarity?: RawNamedValue;
  series?: RawNamedValue;
  images?: RawImageSet;
  shopHistory?: string[] | null;
}

interface RawLegoKit {
  id?: string;
  name?: string;
  description?: string | null;
  type?: RawNamedValue;
  rarity?: RawNamedValue;
  series?: RawNamedValue;
  set?: RawNamedValue;
  images?: RawImageSet;
  shopHistory?: string[] | null;
}

interface RawShopEntry {
  offerId?: string;
  regularPrice?: number;
  finalPrice?: number;
  inDate?: string;
  outDate?: string;
  giftable?: boolean;
  refundable?: boolean;
  sortPriority?: number;
  layoutId?: string;
  layout?: {
    id?: string;
    name?: string;
    rank?: number;
    index?: number;
  };
  colors?: {
    color1?: string;
    color2?: string;
    color3?: string;
  };
  bundle?: {
    name?: string;
    info?: string;
    image?: string;
  };
  banner?: {
    value?: string;
    intensity?: string;
  };
  offerTag?: {
    id?: string;
    text?: string;
  };
  newDisplayAsset?: {
    renderImages?: Array<{
      image?: string;
      productTag?: string;
    }>;
  };
  brItems?: RawBrItem[];
  tracks?: RawTrack[];
  instruments?: RawInstrument[];
  cars?: RawCar[];
  legoKits?: RawLegoKit[];
}

interface RawShopResponse {
  status?: number;
  data?: {
    hash?: string;
    date?: string;
    vbuckIcon?: string;
    entries?: RawShopEntry[];
  };
}

interface ShopMemoryCache {
  snapshot: ShopSnapshot;
  storedAt: number;
}

const globalForShop = globalThis as typeof globalThis & {
  __fnShopCache?: ShopMemoryCache;
};

function normalizeColorHex(color?: string | null): string | undefined {
  if (!color) return undefined;
  const cleaned = color.trim().replace(/^#/, "");
  if (cleaned.length === 8) {
    // Fortnite API sends RRGGBBAA hex strings
    return `#${cleaned.slice(0, 6)}`;
  }
  if (cleaned.length === 6) {
    return `#${cleaned}`;
  }
  return undefined;
}

function normalizeBrType(raw?: RawNamedValue): ShopItemType {
  const display = raw?.displayValue?.trim();
  if (display) return display;
  const val = raw?.value?.trim().toLowerCase();
  switch (val) {
    case "outfit":
      return "Outfit";
    case "emote":
      return "Emote";
    case "pickaxe":
      return "Pickaxe";
    case "backpack":
    case "backbling":
      return "Back Bling";
    case "wrap":
      return "Wrap";
    case "glider":
      return "Glider";
    case "loadingscreen":
      return "Loading Screen";
    case "shoe":
    case "shoes":
      return "Shoes";
    case "sidekick":
      return "Sidekick";
    default:
      return "Other";
  }
}

function pickBestRarity(
  rarity?: RawNamedValue,
  series?: RawNamedValue,
): string {
  const seriesVal = series?.value?.trim();
  if (seriesVal) return seriesVal;
  return rarity?.displayValue?.trim() || rarity?.value?.trim() || "Common";
}

export function summarizeShopHistory(shopHistory?: string[] | null): {
  lastSeen: string | null;
  previousShopDate: string | null;
  shopAppearances: number;
} {
  if (!Array.isArray(shopHistory) || shopHistory.length === 0) {
    return { lastSeen: null, previousShopDate: null, shopAppearances: 0 };
  }

  const uniqueDates = new Set<string>();
  for (const raw of shopHistory) {
    if (typeof raw !== "string") continue;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    if (!match) continue;
    const dayStr = match[1];
    if (!Number.isNaN(Date.parse(`${dayStr}T00:00:00Z`))) {
      uniqueDates.add(dayStr);
    }
  }

  if (uniqueDates.size === 0) {
    return { lastSeen: null, previousShopDate: null, shopAppearances: 0 };
  }

  const sorted = [...uniqueDates].sort();
  const lastDay = sorted[sorted.length - 1];
  const lastSeen = `${lastDay}T00:00:00Z`;

  let idx = sorted.length - 1;
  while (idx > 0) {
    const curMs = Date.parse(`${sorted[idx]}T00:00:00Z`);
    const prevMs = Date.parse(`${sorted[idx - 1]}T00:00:00Z`);
    if (curMs - prevMs <= ONE_DAY_GAP_MS) {
      idx -= 1;
    } else {
      break;
    }
  }

  const previousShopDate = idx > 0 ? `${sorted[idx - 1]}T00:00:00Z` : null;

  return {
    lastSeen,
    previousShopDate,
    shopAppearances: sorted.length,
  };
}

function normalizeIncludedItems(entry: RawShopEntry): ShopIncludedItem[] {
  const items: ShopIncludedItem[] = [];

  for (const item of entry.brItems ?? []) {
    if (!item.id || !item.name) continue;
    const hist = summarizeShopHistory(item.shopHistory);
    items.push({
      id: item.id,
      name: item.name.trim(),
      type: normalizeBrType(item.type),
      rarity: pickBestRarity(item.rarity, item.series),
      description: item.description?.trim() || undefined,
      set: item.set?.value?.trim() || undefined,
      iconUrl: item.images?.icon || item.images?.smallIcon || undefined,
      featuredUrl: item.images?.featured || undefined,
      introduction: item.introduction?.text?.trim() || undefined,
      lastSeen: hist.lastSeen,
      previousShopDate: hist.previousShopDate,
      shopAppearances: hist.shopAppearances,
    });
  }

  for (const track of entry.tracks ?? []) {
    if (!track.id && !track.title) continue;
    const id = track.id || `track-${track.title ?? "unknown"}`;
    const title = track.title?.trim() || "Jam Track";
    const hist = summarizeShopHistory(track.shopHistory);
    items.push({
      id,
      name: title,
      type: "Jam Track",
      rarity: "Common",
      description: track.artist?.trim() || undefined,
      iconUrl: track.albumArt || undefined,
      featuredUrl: track.albumArt || undefined,
      lastSeen: hist.lastSeen,
      previousShopDate: hist.previousShopDate,
      shopAppearances: hist.shopAppearances,
    });
  }

  for (const inst of entry.instruments ?? []) {
    if (!inst.id || !inst.name) continue;
    const hist = summarizeShopHistory(inst.shopHistory);
    items.push({
      id: inst.id,
      name: inst.name.trim(),
      type: inst.type?.displayValue?.trim() || "Instrument",
      rarity: pickBestRarity(inst.rarity, inst.series),
      description: inst.description?.trim() || undefined,
      iconUrl: inst.images?.small || inst.images?.icon || undefined,
      featuredUrl: inst.images?.large || inst.images?.featured || undefined,
      lastSeen: hist.lastSeen,
      previousShopDate: hist.previousShopDate,
      shopAppearances: hist.shopAppearances,
    });
  }

  for (const car of entry.cars ?? []) {
    if (!car.id || !car.name) continue;
    const hist = summarizeShopHistory(car.shopHistory);
    items.push({
      id: car.id,
      name: car.name.trim(),
      type: car.type?.displayValue?.trim() || "Vehicle",
      rarity: pickBestRarity(car.rarity, car.series),
      description: car.description?.trim() || undefined,
      iconUrl: car.images?.small || car.images?.icon || undefined,
      featuredUrl: car.images?.large || car.images?.featured || undefined,
      lastSeen: hist.lastSeen,
      previousShopDate: hist.previousShopDate,
      shopAppearances: hist.shopAppearances,
    });
  }

  for (const lego of entry.legoKits ?? []) {
    if (!lego.id || !lego.name) continue;
    const hist = summarizeShopHistory(lego.shopHistory);
    items.push({
      id: lego.id,
      name: lego.name.trim(),
      type: lego.type?.displayValue?.trim() || "Other",
      rarity: pickBestRarity(lego.rarity, lego.series),
      description: lego.description?.trim() || undefined,
      set: lego.set?.value?.trim() || undefined,
      iconUrl: lego.images?.small || lego.images?.icon || undefined,
      featuredUrl: lego.images?.large || lego.images?.featured || undefined,
      lastSeen: hist.lastSeen,
      previousShopDate: hist.previousShopDate,
      shopAppearances: hist.shopAppearances,
    });
  }

  return items;
}

function normalizeEntryType(
  entry: RawShopEntry,
  items: ShopIncludedItem[],
  isBundle: boolean,
): ShopItemType {
  if (isBundle) return "Bundle";
  if ((entry.tracks?.length ?? 0) > 0 && items.length === entry.tracks?.length) {
    return "Jam Track";
  }
  if ((entry.cars?.length ?? 0) > 0 && items.length === entry.cars?.length) {
    return "Vehicle";
  }
  if (
    (entry.instruments?.length ?? 0) > 0 &&
    items.length === entry.instruments?.length
  ) {
    return "Instrument";
  }
  return items[0]?.type || "Other";
}

function collectEntryTags(entry: RawShopEntry): string[] | undefined {
  const tags: string[] = [];
  if (entry.offerTag?.text?.trim()) tags.push(entry.offerTag.text.trim());
  if (entry.banner?.value?.trim()) tags.push(entry.banner.value.trim());
  return tags.length > 0 ? tags : undefined;
}

export function normalizeShopResponse(
  raw: RawShopResponse,
  fetchedAt: string = new Date().toISOString(),
): ShopSnapshot {
  const data = raw.data;
  if (!data || !Array.isArray(data.entries)) {
    throw new Error("Invalid Fortnite shop API response: missing data.entries");
  }

  const date = data.date ?? fetchedAt;
  const rotationDate = date.slice(0, 10);
  const hash = data.hash ?? `${rotationDate}-${data.entries.length}`;

  const sectionsMap = new Map<string, ShopSection>();
  const normalizedEntries: ShopItemEntry[] = [];
  const seenOfferIds = new Set<string>();

  for (let i = 0; i < data.entries.length; i++) {
    const rawEntry = data.entries[i];
    const offerId = rawEntry.offerId?.trim() || `${rotationDate}-entry-${i}`;
    if (seenOfferIds.has(offerId)) continue;
    seenOfferIds.add(offerId);

    const items = normalizeIncludedItems(rawEntry);
    const isBundle = Boolean(rawEntry.bundle?.name);
    const firstItem = items[0];

    const sectionId =
      rawEntry.layout?.id?.trim() || rawEntry.layoutId?.trim() || "featured";
    const sectionName = rawEntry.layout?.name?.trim() || "Featured";
    const sectionRank =
      typeof rawEntry.layout?.rank === "number" ? rawEntry.layout.rank : 0;

    const regularPrice =
      typeof rawEntry.regularPrice === "number" ? rawEntry.regularPrice : 0;
    const finalPrice =
      typeof rawEntry.finalPrice === "number"
        ? rawEntry.finalPrice
        : regularPrice;
    const discountAmount = Math.max(0, regularPrice - finalPrice);

    const displayImage = rawEntry.newDisplayAsset?.renderImages?.find(
      (img) => img?.image,
    )?.image;
    const imageUrl =
      rawEntry.bundle?.image ||
      displayImage ||
      firstItem?.featuredUrl ||
      firstItem?.iconUrl ||
      undefined;

    const smallIconUrl =
      firstItem?.iconUrl || firstItem?.featuredUrl || imageUrl || undefined;

    const name =
      rawEntry.bundle?.name?.trim() || firstItem?.name || "Shop Offer";
    const description =
      rawEntry.bundle?.info?.trim() || firstItem?.description || undefined;

    const entrySet = items.find((item) => item.set)?.set;
    const entryType = normalizeEntryType(rawEntry, items, isBundle);
    const rarity = firstItem?.rarity || "Common";
    const rarityColor = normalizeColorHex(rawEntry.colors?.color1);

    let lastSeen: string | null = null;
    let previousShopDate: string | null = null;
    let shopAppearances = 0;
    for (const item of items) {
      if (item.lastSeen && (!lastSeen || item.lastSeen > lastSeen)) {
        lastSeen = item.lastSeen;
      }
      if (
        item.previousShopDate &&
        (!previousShopDate || item.previousShopDate > previousShopDate)
      ) {
        previousShopDate = item.previousShopDate;
      }
      if ((item.shopAppearances ?? 0) > shopAppearances) {
        shopAppearances = item.shopAppearances ?? 0;
      }
    }

    const entry: ShopItemEntry = {
      offerId,
      name,
      description,
      type: entryType,
      rarity,
      rarityColor,
      set: entrySet,
      sectionId,
      sectionName,
      isBundle,
      bundleName: rawEntry.bundle?.name?.trim() || undefined,
      bundleInfo: rawEntry.bundle?.info?.trim() || undefined,
      bannerText: rawEntry.banner?.value?.trim() || undefined,
      regularPrice,
      finalPrice,
      discountAmount,
      inDate: rawEntry.inDate ?? date,
      outDate: rawEntry.outDate ?? date,
      sortPriority:
        typeof rawEntry.sortPriority === "number" ? rawEntry.sortPriority : 0,
      imageUrl,
      smallIconUrl,
      items,
      giftable: rawEntry.giftable,
      refundable: rawEntry.refundable,
      tags: collectEntryTags(rawEntry),
      lastSeen,
      previousShopDate,
      shopAppearances,
    };

    normalizedEntries.push(entry);

    let section = sectionsMap.get(sectionId);
    if (!section) {
      section = {
        id: sectionId,
        name: sectionName,
        rank: sectionRank,
        entries: [],
      };
      sectionsMap.set(sectionId, section);
    } else if (sectionRank > section.rank) {
      section.rank = sectionRank;
    }
    section.entries.push(entry);
  }

  const sections = [...sectionsMap.values()].sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    return a.name.localeCompare(b.name);
  });

  for (const section of sections) {
    section.entries.sort((a, b) => {
      if (b.sortPriority !== a.sortPriority) {
        return b.sortPriority - a.sortPriority;
      }
      return a.name.localeCompare(b.name);
    });
  }

  return {
    hash,
    date,
    rotationDate,
    fetchedAt,
    vbuckIcon: data.vbuckIcon,
    totalEntries: normalizedEntries.length,
    sections,
    entries: normalizedEntries,
    source: "live",
  };
}

function hasShopHistoryMetadata(snapshot: ShopSnapshot): boolean {
  if (snapshot.entries.length === 0) return true;
  return snapshot.entries.some(
    (e) => e.shopAppearances !== undefined || e.lastSeen !== undefined,
  );
}

function isSnapshotFresh(snapshot: ShopSnapshot, nowMs: number): boolean {
  if (!hasShopHistoryMetadata(snapshot)) return false;
  const fetchedMs = Date.parse(snapshot.fetchedAt);
  if (Number.isNaN(fetchedMs)) return false;
  return nowMs - fetchedMs < SHOP_CACHE_TTL_MS;
}

export async function fetchShopSnapshot(options?: {
  forceRefresh?: boolean;
  db?: DatabaseAdapter;
}): Promise<ShopSnapshot> {
  const forceRefresh = options?.forceRefresh ?? false;
  const db = options?.db;
  const nowMs = Date.now();

  const memCached = globalForShop.__fnShopCache;
  if (!forceRefresh && memCached && isSnapshotFresh(memCached.snapshot, nowMs)) {
    return { ...memCached.snapshot, source: "cache" };
  }

  let dbCached: ShopSnapshot | null = null;
  if (db) {
    try {
      dbCached = await db.getCachedShop();
    } catch {
      dbCached = null;
    }
  }

  if (!forceRefresh && dbCached && isSnapshotFresh(dbCached, nowMs)) {
    globalForShop.__fnShopCache = { snapshot: dbCached, storedAt: nowMs };
    return { ...dbCached, source: "cache" };
  }

  try {
    const res = await fetch(SHOP_API_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      throw new Error(`Fortnite shop API returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as RawShopResponse;
    const snapshot = normalizeShopResponse(json, new Date(nowMs).toISOString());

    globalForShop.__fnShopCache = { snapshot, storedAt: nowMs };
    if (db) {
      await db.saveCachedShop(snapshot).catch(() => {});
    }

    return snapshot;
  } catch (err) {
    const fallback = memCached?.snapshot ?? dbCached;
    if (fallback) {
      return { ...fallback, source: "stale-cache" };
    }
    throw err;
  }
}
