import { connection, NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  getCatalogItemById,
  getCatalogItemsBySet,
} from "@/lib/fortnite/cosmetics";
import { fetchShopSnapshot } from "@/lib/fortnite/shop";
import type {
  CosmeticVariant,
  ItemDetailResponse,
  ShopHistoryRun,
  ShopIncludedItem,
  ShopItemEntry,
} from "@/lib/types";

const ONE_DAY_MS = 86_400_000;
const ONE_DAY_GAP_MS = 1.5 * ONE_DAY_MS;

interface RawSingleCosmetic {
  id?: string;
  name?: string;
  description?: string | null;
  type?: { value?: string; displayValue?: string };
  rarity?: { value?: string; displayValue?: string };
  series?: { value?: string };
  set?: { value?: string; text?: string };
  introduction?: { text?: string | null };
  images?: {
    smallIcon?: string | null;
    icon?: string | null;
    featured?: string | null;
    lego?: { small?: string | null; large?: string | null; wide?: string | null };
    bean?: { small?: string | null; large?: string | null };
  };
  variants?: Array<{
    channel?: string;
    type?: string;
    options?: Array<{
      tag?: string;
      name?: string;
      image?: string | null;
    }>;
  }>;
  gameplayTags?: string[];
  metaTags?: string[];
  showcaseVideo?: string | null;
  added?: string;
  shopHistory?: string[] | null;
}

function analyzeShopHistory(shopHistory?: string[] | null): {
  shopHistory: string[];
  shopHistoryRuns: ShopHistoryRun[];
  lastSeen: string | null;
  previousShopDate: string | null;
  firstSeen: string | null;
  shopAppearances: number;
  averageWaitDays: number | null;
  longestWaitDays: number | null;
} {
  if (!Array.isArray(shopHistory) || shopHistory.length === 0) {
    return {
      shopHistory: [],
      shopHistoryRuns: [],
      lastSeen: null,
      previousShopDate: null,
      firstSeen: null,
      shopAppearances: 0,
      averageWaitDays: null,
      longestWaitDays: null,
    };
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
    return {
      shopHistory: [],
      shopHistoryRuns: [],
      lastSeen: null,
      previousShopDate: null,
      firstSeen: null,
      shopAppearances: 0,
      averageWaitDays: null,
      longestWaitDays: null,
    };
  }

  const sorted = [...uniqueDates].sort();
  const runsAsc: ShopHistoryRun[] = [];
  let runStart = sorted[0];
  let runEnd = sorted[0];
  let runDays = 1;

  for (let i = 1; i < sorted.length; i++) {
    const prevMs = Date.parse(`${sorted[i - 1]}T00:00:00Z`);
    const curMs = Date.parse(`${sorted[i]}T00:00:00Z`);
    if (curMs - prevMs <= ONE_DAY_GAP_MS) {
      runEnd = sorted[i];
      runDays += 1;
    } else {
      runsAsc.push({ startDate: runStart, endDate: runEnd, days: runDays });
      runStart = sorted[i];
      runEnd = sorted[i];
      runDays = 1;
    }
  }
  runsAsc.push({ startDate: runStart, endDate: runEnd, days: runDays });

  const waits: number[] = [];
  for (let i = 1; i < runsAsc.length; i++) {
    const prevEndMs = Date.parse(`${runsAsc[i - 1].endDate}T00:00:00Z`);
    const nextStartMs = Date.parse(`${runsAsc[i].startDate}T00:00:00Z`);
    const gapDays = Math.max(1, Math.round((nextStartMs - prevEndMs) / ONE_DAY_MS));
    waits.push(gapDays);
  }

  const averageWaitDays =
    waits.length > 0
      ? Math.round(waits.reduce((sum, w) => sum + w, 0) / waits.length)
      : null;
  const longestWaitDays = waits.length > 0 ? Math.max(...waits) : null;

  const lastDay = sorted[sorted.length - 1];
  const firstDay = sorted[0];
  const previousShopDate =
    runsAsc.length > 1 ? `${runsAsc[runsAsc.length - 2].endDate}T00:00:00Z` : null;

  return {
    shopHistory: sorted,
    shopHistoryRuns: [...runsAsc].reverse(),
    lastSeen: `${lastDay}T00:00:00Z`,
    previousShopDate,
    firstSeen: `${firstDay}T00:00:00Z`,
    shopAppearances: sorted.length,
    averageWaitDays,
    longestWaitDays,
  };
}

async function fetchSingleBrCosmetic(
  id: string,
): Promise<RawSingleCosmetic | null> {
  try {
    const res = await fetch(
      `https://fortnite-api.com/v2/cosmetics/br/${encodeURIComponent(id)}?responseFlags=7`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: RawSingleCosmetic };
    return json.data?.id ? json.data : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  await connection();
  const { searchParams } = request.nextUrl;
  const rawId = searchParams.get("id")?.trim() ?? "";
  const offerParam = searchParams.get("offer")?.trim() ?? "";
  const nameParam = searchParams.get("name")?.trim() ?? "";

  if (!rawId && !offerParam && !nameParam) {
    return NextResponse.json(
      { error: "Provide id, offer, or name query parameter." },
      { status: 400 },
    );
  }

  const canFetchBrById =
    Boolean(rawId) &&
    rawId.toLowerCase() !== "offer" &&
    rawId.toLowerCase() !== "bundle" &&
    !rawId.includes("/") &&
    !rawId.toLowerCase().startsWith("v2:");

  try {
    const db = getDb();
    const [shopSnapshot, rawBr] = await Promise.all([
      fetchShopSnapshot({ db }).catch(() => null),
      canFetchBrById ? fetchSingleBrCosmetic(rawId) : Promise.resolve(null),
    ]);

    const entries = shopSnapshot?.entries ?? [];
    const offerLower = offerParam.toLowerCase();
    const idLower = rawId.toLowerCase();
    const nameLower = nameParam.toLowerCase();

    let currentOffer: ShopItemEntry | null = null;
    if (offerLower) {
      currentOffer =
        entries.find((e) => e.offerId.toLowerCase() === offerLower) ?? null;
    }

    const shopOffers = entries.filter((e) => {
      if (offerLower && e.offerId.toLowerCase() === offerLower) return true;
      if (canFetchBrById) {
        if (e.items.some((sub) => sub.id.toLowerCase() === idLower)) return true;
      }
      if (!canFetchBrById && nameLower && e.name.toLowerCase() === nameLower) {
        return true;
      }
      return false;
    });

    if (!currentOffer && shopOffers.length > 0) {
      currentOffer =
        shopOffers.find((e) => !e.isBundle) ?? shopOffers[0] ?? null;
    }

    const matchedIncluded: ShopIncludedItem | null = canFetchBrById
      ? (shopOffers
          .flatMap((e) => e.items)
          .find((sub) => sub.id.toLowerCase() === idLower) ?? null)
      : null;

    const catalogFallback =
      !rawBr && canFetchBrById
        ? await getCatalogItemById(rawId).catch(() => null)
        : null;

    if (!rawBr && !currentOffer && !matchedIncluded && !catalogFallback) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    if (rawBr) {
      const stats = analyzeShopHistory(rawBr.shopHistory);
      const variants: CosmeticVariant[] = (rawBr.variants ?? [])
        .filter((v) => v.channel && Array.isArray(v.options) && v.options.length > 0)
        .map((v) => ({
          channel: v.channel!.trim(),
          type: (v.type ?? v.channel!).trim(),
          options: v
            .options!.filter((o) => o && (o.name || o.tag))
            .map((o) => ({
              tag: (o.tag ?? o.name ?? "").trim(),
              name: (o.name ?? o.tag ?? "Default").trim(),
              image: o.image || undefined,
            })),
        }));

      const setName = rawBr.set?.value?.trim() || undefined;
      const sameSetItems = setName
        ? await getCatalogItemsBySet(setName, rawBr.id, 24).catch(() => [])
        : [];

      const renderImages: string[] = [];
      for (const offer of shopOffers) {
        if (offer.imageUrl && !renderImages.includes(offer.imageUrl)) {
          renderImages.push(offer.imageUrl);
        }
      }

      const payload: ItemDetailResponse = {
        id: rawBr.id || rawId,
        name: rawBr.name?.trim() || matchedIncluded?.name || "Cosmetic",
        description:
          rawBr.description?.trim() || matchedIncluded?.description || undefined,
        type: rawBr.type?.displayValue?.trim() || matchedIncluded?.type || "Other",
        rarity:
          rawBr.series?.value?.trim() ||
          rawBr.rarity?.displayValue?.trim() ||
          rawBr.rarity?.value?.trim() ||
          matchedIncluded?.rarity ||
          "Common",
        set: setName,
        setText: rawBr.set?.text?.trim() || undefined,
        introduction: rawBr.introduction?.text?.trim() || undefined,
        added: rawBr.added || undefined,
        showcaseVideo: rawBr.showcaseVideo?.trim() || undefined,
        isBundle: false,
        images: {
          featured: rawBr.images?.featured || undefined,
          icon: rawBr.images?.icon || undefined,
          smallIcon: rawBr.images?.smallIcon || undefined,
          legoLarge: rawBr.images?.lego?.large || undefined,
          legoWide: rawBr.images?.lego?.wide || undefined,
          beanLarge: rawBr.images?.bean?.large || undefined,
          renderImages: renderImages.length > 0 ? renderImages : undefined,
        },
        variants,
        gameplayTags: rawBr.gameplayTags?.length ? rawBr.gameplayTags : undefined,
        metaTags: rawBr.metaTags?.length ? rawBr.metaTags : undefined,
        ...stats,
        currentOffer,
        shopOffers,
        sameSetItems,
      };

      return NextResponse.json(payload);
    }

    // Fallback for Bundles, Jam Tracks, Vehicles, Instruments, LEGO Kits, or catalog fallback
    const resolvedId =
      matchedIncluded?.id ||
      catalogFallback?.id ||
      currentOffer?.offerId ||
      offerParam ||
      rawId;
    const resolvedName =
      matchedIncluded?.name ||
      catalogFallback?.name ||
      currentOffer?.name ||
      nameParam ||
      "Shop Item";
    const resolvedSet =
      matchedIncluded?.set || catalogFallback?.set || currentOffer?.set;
    const isBundle = Boolean(currentOffer?.isBundle && !matchedIncluded);
    const sameSetItems = resolvedSet
      ? await getCatalogItemsBySet(resolvedSet, resolvedId, 24).catch(() => [])
      : [];

    const lastSeen =
      matchedIncluded?.lastSeen ??
      catalogFallback?.lastSeen ??
      currentOffer?.lastSeen ??
      null;
    const previousShopDate =
      matchedIncluded?.previousShopDate ??
      currentOffer?.previousShopDate ??
      null;
    const shopAppearances =
      matchedIncluded?.shopAppearances ??
      catalogFallback?.shopAppearances ??
      currentOffer?.shopAppearances ??
      0;

    const renderImages: string[] = [];
    if (currentOffer?.imageUrl) renderImages.push(currentOffer.imageUrl);
    for (const sub of currentOffer?.items ?? []) {
      const img = sub.featuredUrl || sub.iconUrl;
      if (img && !renderImages.includes(img)) renderImages.push(img);
    }

    const payload: ItemDetailResponse = {
      id: resolvedId,
      name: resolvedName,
      description:
        matchedIncluded?.description ||
        catalogFallback?.description ||
        currentOffer?.description,
      type:
        matchedIncluded?.type ||
        catalogFallback?.type ||
        currentOffer?.type ||
        "Other",
      rarity:
        matchedIncluded?.rarity ||
        catalogFallback?.rarity ||
        currentOffer?.rarity ||
        "Common",
      set: resolvedSet,
      introduction:
        matchedIncluded?.introduction || catalogFallback?.introduction,
      added: catalogFallback?.added,
      isBundle,
      images: {
        featured:
          matchedIncluded?.featuredUrl ||
          catalogFallback?.featuredUrl ||
          currentOffer?.imageUrl,
        icon:
          matchedIncluded?.iconUrl ||
          catalogFallback?.iconUrl ||
          currentOffer?.smallIconUrl,
        smallIcon: currentOffer?.smallIconUrl,
        renderImages: renderImages.length > 0 ? renderImages : undefined,
      },
      variants: [],
      shopHistory: [],
      shopHistoryRuns: [],
      lastSeen,
      previousShopDate,
      firstSeen: null,
      shopAppearances,
      averageWaitDays: null,
      longestWaitDays: null,
      currentOffer,
      shopOffers,
      sameSetItems,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load item details";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
