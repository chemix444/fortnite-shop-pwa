import type { ShopItemEntry } from "@/lib/types";

export function buildItemHref(params: {
  id?: string | null;
  offerId?: string | null;
  name?: string | null;
}): string {
  const rawId = params.id?.trim() ?? "";
  const rawOffer = params.offerId?.trim() ?? "";
  const rawName = params.name?.trim() ?? "";

  const isSafeRouteId =
    rawId.length > 0 &&
    !rawId.includes("/") &&
    !rawId.includes("\\") &&
    !rawId.toLowerCase().startsWith("v2:");

  const segment = isSafeRouteId ? encodeURIComponent(rawId) : "offer";
  const qs = new URLSearchParams();

  if (rawOffer) {
    qs.set("offer", rawOffer);
  } else if (!isSafeRouteId && rawId) {
    qs.set("offer", rawId);
  }

  if (rawName && !isSafeRouteId) {
    qs.set("name", rawName);
  }

  const query = qs.toString();
  return query ? `/item/${segment}?${query}` : `/item/${segment}`;
}

export function buildShopEntryHref(entry: ShopItemEntry): string {
  if (!entry.isBundle && entry.items.length === 1 && entry.items[0]?.id) {
    return buildItemHref({
      id: entry.items[0].id,
      offerId: entry.offerId,
      name: entry.items[0].name,
    });
  }
  return buildItemHref({
    id: "offer",
    offerId: entry.offerId,
    name: entry.name,
  });
}
