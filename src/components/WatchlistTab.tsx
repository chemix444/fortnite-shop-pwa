"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Loader2,
  Package,
  Pause,
  Play,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  CatalogCosmetic,
  CatalogSetSummary,
  MatchScope,
  ShopSnapshot,
  WatchlistItem,
} from "@/lib/types";
import type { AddWatchPayload } from "./ItemDetailModal";
import { buildItemHref, buildShopEntryHref } from "@/lib/itemUrl";
import {
  VBuckIcon,
  formatLastSeen,
  formatPrice,
  getLastSeenToneClass,
  getRarityStyle,
} from "./RarityUtils";

const CATALOG_PAGE_SIZE = 60;

const CATALOG_TYPES = [
  "All",
  "Outfit",
  "Emote",
  "Pickaxe",
  "Back Bling",
  "Wrap",
  "Jam Track",
  "Glider",
  "Vehicle",
  "Instrument",
  "Shoes",
  "Sidekick",
] as const;

const SCOPE_OPTIONS: Array<{ value: MatchScope; label: string }> = [
  { value: "standalone", label: "Standalone" },
  { value: "bundle", label: "Bundle" },
  { value: "both", label: "Both" },
];

function WatchlistRow({
  item,
  onUpdate,
  onRemove,
}: {
  item: WatchlistItem;
  onUpdate: (
    id: string,
    patch: Partial<Pick<WatchlistItem, "matchScope" | "maxPrice" | "enabled">>
  ) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [maxPriceEdit, setMaxPriceEdit] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const serverDraft = item.maxPrice !== null ? String(item.maxPrice) : "";
  const maxPriceDraft = maxPriceEdit !== null ? maxPriceEdit : serverDraft;

  const commitMaxPrice = async () => {
    const trimmed = maxPriceDraft.trim();
    const nextVal = trimmed === "" ? null : Number.parseInt(trimmed, 10);
    if (nextVal !== null && (Number.isNaN(nextVal) || nextVal < 0)) {
      setMaxPriceEdit(null);
      return;
    }
    if (nextVal === item.maxPrice) {
      setMaxPriceEdit(null);
      return;
    }
    setSaving(true);
    try {
      await onUpdate(item.id, { maxPrice: nextVal });
      setMaxPriceEdit(null);
    } finally {
      setSaving(false);
    }
  };

  const isDirty =
    (maxPriceDraft.trim() === "" ? null : Number.parseInt(maxPriceDraft, 10)) !==
    item.maxPrice;

  const targetBadgeClass =
    item.targetType === "bundle"
      ? "border-violet-400/35 bg-violet-500/20 text-violet-200"
      : item.targetType === "set"
      ? "border-amber-400/35 bg-amber-500/20 text-amber-200"
      : "border-cyan-400/35 bg-cyan-500/20 text-cyan-200";

  const lastSeenInfo = formatLastSeen({
    lastSeen: item.lastSeen,
    previousShopDate: item.previousShopDate,
    shopAppearances: item.shopAppearances,
  });

  const itemHref =
    item.targetType === "item"
      ? buildItemHref({ id: item.targetId, name: item.name })
      : item.targetType === "bundle"
        ? buildItemHref({ id: "offer", offerId: item.targetId, name: item.name })
        : null;

  return (
    <div
      className={`glass-card rounded-2xl p-3 transition ${
        item.enabled ? "" : "opacity-65"
      }`}
    >
      <div className="flex items-start gap-3">
        {itemHref ? (
          <Link
            href={itemHref}
            className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0d1424] transition hover:border-cyan-400/40"
          >
            {item.iconUrl ? (
              <img
                src={item.iconUrl}
                alt={item.name}
                className="h-full w-full object-contain"
              />
            ) : item.targetType === "bundle" ? (
              <Package className="h-5 w-5 text-violet-300" />
            ) : (
              <Sparkles className="h-5 w-5 text-cyan-300" />
            )}
          </Link>
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0d1424]">
            {item.iconUrl ? (
              <img
                src={item.iconUrl}
                alt={item.name}
                className="h-full w-full object-contain"
              />
            ) : (
              <Layers className="h-5 w-5 text-amber-300" />
            )}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {itemHref ? (
                <Link
                  href={itemHref}
                  className="block truncate text-sm font-bold text-white transition hover:text-cyan-300"
                >
                  {item.name}
                </Link>
              ) : (
                <p className="truncate text-sm font-bold text-white">{item.name}</p>
              )}
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${targetBadgeClass}`}
                >
                  {item.targetType}
                </span>
                {item.itemType ? (
                  <span className="text-[11px] text-slate-400">
                    {item.itemType}
                  </span>
                ) : null}
                {item.set && item.targetType !== "set" ? (
                  <span className="truncate text-[11px] text-slate-400">
                    · {item.set}
                  </span>
                ) : null}
              </div>
              {item.lastSeen !== undefined || item.previousShopDate !== undefined ? (
                <p
                  className={`mt-1 flex items-center gap-1 truncate text-[10px] font-medium tabular-nums ${getLastSeenToneClass(lastSeenInfo.tone)}`}
                >
                  <Clock className="h-2.5 w-2.5 shrink-0 opacity-80" />
                  <span className="truncate">{lastSeenInfo.fullText}</span>
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void onUpdate(item.id, { enabled: !item.enabled })}
                title={item.enabled ? "Pause alert" : "Resume alert"}
                aria-label={item.enabled ? "Pause alert" : "Resume alert"}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                  item.enabled
                    ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                    : "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10"
                }`}
              >
                {item.enabled ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void onRemove(item.id)}
                title="Remove from watchlist"
                aria-label={`Remove ${item.name}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/10 text-rose-300 transition hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Inline matchScope + maxPrice controls */}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-0.5">
              {SCOPE_OPTIONS.map((opt) => {
                const active = item.matchScope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      void onUpdate(item.id, { matchScope: opt.value })
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "bg-cyan-400 text-slate-950 shadow-sm"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <VBuckIcon className="h-3.5 w-3.5 shrink-0" />
              <input
                type="number"
                min={0}
                step={50}
                inputMode="numeric"
                value={maxPriceDraft}
                onChange={(e) => setMaxPriceEdit(e.target.value)}
                onBlur={() => void commitMaxPrice()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Any max price"
                aria-label={`Max V-Bucks price for ${item.name}`}
                className="w-28 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/50 focus:outline-none tabular-nums"
              />
              {isDirty ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void commitMaxPrice()}
                  className="rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
                >
                  Save
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WatchlistTab({
  watchlist,
  shop,
  catalogJump,
  onAddWatch,
  onUpdateWatch,
  onRemoveWatch,
}: {
  watchlist: WatchlistItem[];
  shop: ShopSnapshot | null;
  catalogJump?: { id: number; rarity: string; type?: string } | null;
  onAddWatch: (payload: AddWatchPayload) => Promise<void>;
  onUpdateWatch: (
    id: string,
    patch: Partial<Pick<WatchlistItem, "matchScope" | "maxPrice" | "enabled">>
  ) => Promise<void>;
  onRemoveWatch: (id: string) => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<"mine" | "catalog">(() =>
    catalogJump ? "catalog" : "mine"
  );
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"items" | "sets">("items");
  const [typeFilter, setTypeFilter] = useState<string>(() =>
    catalogJump?.type && catalogJump.type.toLowerCase() !== "bundle"
      ? catalogJump.type
      : "All"
  );
  const [rarityFilter, setRarityFilter] = useState<string | null>(
    () => catalogJump?.rarity ?? null
  );
  const [bundlesOpen, setBundlesOpen] = useState(true);

  const [catalogItems, setCatalogItems] = useState<CatalogCosmetic[]>([]);
  const [catalogSets, setCatalogSets] = useState<CatalogSetSummary[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const requestVersionRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const liveBundles = useMemo(
    () => (shop?.entries ?? []).filter((e) => e.isBundle),
    [shop]
  );

  const handleSelectRarity = useCallback((rarity: string, itemType?: string) => {
    setSubTab("catalog");
    setMode("items");
    setQuery("");
    setRarityFilter(rarity);
    setTypeFilter(
      itemType && itemType.toLowerCase() !== "bundle" ? itemType : "All"
    );
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const visibleTypes = useMemo(() => {
    if (
      typeFilter !== "All" &&
      !CATALOG_TYPES.some((t) => t.toLowerCase() === typeFilter.toLowerCase())
    ) {
      return [...CATALOG_TYPES, typeFilter];
    }
    return [...CATALOG_TYPES];
  }, [typeFilter]);

  useEffect(() => {
    if (subTab !== "catalog") return;
    abortRef.current?.abort();
    const version = ++requestVersionRef.current;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      setCatalogLoading(true);
      setCatalogError(null);
      setLoadMoreError(null);
      setLoadingMore(false);
      setHasMore(false);
      setNextOffset(null);
      try {
        const params = new URLSearchParams({
          mode,
          limit: String(CATALOG_PAGE_SIZE),
          offset: "0",
        });
        if (query.trim()) params.set("q", query.trim());
        if (mode === "items" && typeFilter !== "All") {
          params.set("type", typeFilter);
        }
        if (mode === "items" && rarityFilter) {
          params.set("rarity", rarityFilter);
        }
        const res = await fetch(`/api/cosmetics?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Catalog search failed (${res.status})`);
        }
        const data = (await res.json()) as {
          items?: CatalogCosmetic[];
          sets?: CatalogSetSummary[];
          total: number;
          hasMore?: boolean;
          nextOffset?: number | null;
        };
        if (cancelled || version !== requestVersionRef.current) return;
        const pageItems = data.items ?? [];
        const pageSets = data.sets ?? [];
        const total = data.total ?? 0;
        const loaded = mode === "sets" ? pageSets.length : pageItems.length;
        const more =
          typeof data.hasMore === "boolean" ? data.hasMore : loaded < total;
        setCatalogItems(pageItems);
        setCatalogSets(pageSets);
        setCatalogTotal(total);
        setHasMore(more);
        setNextOffset(
          data.nextOffset !== undefined
            ? data.nextOffset
            : more
            ? loaded
            : null
        );
      } catch (err) {
        if (
          cancelled ||
          version !== requestVersionRef.current ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setCatalogError(
          err instanceof Error ? err.message : "Could not search catalog."
        );
      } finally {
        if (!cancelled && version === requestVersionRef.current) {
          setCatalogLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [subTab, query, mode, typeFilter, rarityFilter]);

  const loadMore = useCallback(async () => {
    if (
      subTab !== "catalog" ||
      catalogLoading ||
      loadingMore ||
      !hasMore ||
      nextOffset === null
    ) {
      return;
    }

    const version = requestVersionRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingMore(true);
    setLoadMoreError(null);

    try {
      const params = new URLSearchParams({
        mode,
        limit: String(CATALOG_PAGE_SIZE),
        offset: String(nextOffset),
      });
      if (query.trim()) params.set("q", query.trim());
      if (mode === "items" && typeFilter !== "All") {
        params.set("type", typeFilter);
      }
      if (mode === "items" && rarityFilter) {
        params.set("rarity", rarityFilter);
      }
      const res = await fetch(`/api/cosmetics?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Could not load more (${res.status})`);
      }
      const data = (await res.json()) as {
        items?: CatalogCosmetic[];
        sets?: CatalogSetSummary[];
        total: number;
        hasMore?: boolean;
        nextOffset?: number | null;
      };
      if (version !== requestVersionRef.current) return;

      const total = data.total ?? catalogTotal;
      if (mode === "sets") {
        const incoming = data.sets ?? [];
        setCatalogSets((prev) => {
          const seen = new Set(prev.map((s) => s.name));
          const merged = [...prev];
          for (const s of incoming) {
            if (!seen.has(s.name)) {
              seen.add(s.name);
              merged.push(s);
            }
          }
          return merged;
        });
        const newCount = nextOffset + incoming.length;
        const more =
          typeof data.hasMore === "boolean"
            ? data.hasMore
            : incoming.length > 0 && newCount < total;
        setHasMore(more);
        setNextOffset(
          data.nextOffset !== undefined
            ? data.nextOffset
            : more
            ? newCount
            : null
        );
      } else {
        const incoming = data.items ?? [];
        setCatalogItems((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const item of incoming) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        const newCount = nextOffset + incoming.length;
        const more =
          typeof data.hasMore === "boolean"
            ? data.hasMore
            : incoming.length > 0 && newCount < total;
        setHasMore(more);
        setNextOffset(
          data.nextOffset !== undefined
            ? data.nextOffset
            : more
            ? newCount
            : null
        );
      }
      setCatalogTotal(total);
    } catch (err) {
      if (
        version !== requestVersionRef.current ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setLoadMoreError(
        err instanceof Error ? err.message : "Could not load more results."
      );
    } finally {
      if (version === requestVersionRef.current) {
        setLoadingMore(false);
      }
    }
  }, [
    subTab,
    catalogLoading,
    loadingMore,
    hasMore,
    nextOffset,
    mode,
    query,
    typeFilter,
    rarityFilter,
    catalogTotal,
  ]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (
      subTab !== "catalog" ||
      !el ||
      !hasMore ||
      loadingMore ||
      catalogLoading
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { root: null, rootMargin: "400px 0px", threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [
    subTab,
    mode,
    hasMore,
    loadingMore,
    catalogLoading,
    catalogItems.length,
    catalogSets.length,
    loadMore,
  ]);

  const loadedCount =
    mode === "sets" ? catalogSets.length : catalogItems.length;

  const findWatch = (
    targetType: "item" | "set" | "bundle",
    targetId: string,
    name?: string
  ) => {
    const idLower = targetId.toLowerCase();
    const nameLower = name?.toLowerCase();
    return watchlist.find((w) => {
      if (w.targetType !== targetType) return false;
      if (w.targetId.toLowerCase() === idLower) return true;
      if (targetType === "set" && nameLower && w.name.toLowerCase() === nameLower) {
        return true;
      }
      return false;
    });
  };

  return (
    <div className="space-y-4">
      {/* Segmented switch */}
      <div className="grid grid-cols-2 rounded-2xl border border-white/10 bg-[#111827]/90 p-1">
        <button
          type="button"
          onClick={() => setSubTab("mine")}
          className={`rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
            subTab === "mine"
              ? "bg-cyan-400 text-slate-950 shadow-sm"
              : "text-slate-300 hover:text-white"
          }`}
        >
          My Watchlist ({watchlist.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("catalog")}
          className={`rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
            subTab === "catalog"
              ? "bg-cyan-400 text-slate-950 shadow-sm"
              : "text-slate-300 hover:text-white"
          }`}
        >
          Search Catalog
        </button>
      </div>

      {subTab === "mine" ? (
        <div className="space-y-2.5">
          {watchlist.length === 0 ? (
            <div className="glass-card flex flex-col items-center gap-3 rounded-3xl p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300">
                <Bell className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  Your watchlist is empty
                </h3>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
                  Add outfits, emotes, bundles, or entire sets to receive push
                  alerts as soon as they return to the shop.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab("catalog")}
                className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 shadow hover:bg-cyan-300"
              >
                Search Cosmetics Catalog
              </button>
            </div>
          ) : (
            watchlist.map((item) => (
              <WatchlistRow
                key={item.id}
                item={item}
                onUpdate={onUpdateWatch}
                onRemove={onRemoveWatch}
              />
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Today's Live Bundles collapsible strip */}
          {liveBundles.length > 0 ? (
            <div className="glass-card rounded-2xl p-3">
              <button
                type="button"
                onClick={() => setBundlesOpen((o) => !o)}
                className="flex w-full items-center justify-between text-left"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
                  <Package className="h-3.5 w-3.5" />
                  Today&apos;s Live Bundles ({liveBundles.length})
                </span>
                {bundlesOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>

              {bundlesOpen ? (
                <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-1">
                  {liveBundles.map((bundle) => {
                    const existing = findWatch(
                      "bundle",
                      bundle.offerId,
                      bundle.name
                    );
                    const bundleLastSeen = formatLastSeen({
                      lastSeen: bundle.lastSeen,
                      previousShopDate: bundle.previousShopDate,
                      shopAppearances: bundle.shopAppearances,
                      inShopContext: true,
                    });
                    return (
                      <div
                        key={bundle.offerId}
                        className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                          existing
                            ? "border-violet-400/50 bg-violet-500/25 text-violet-100"
                            : "border-white/10 bg-black/25 text-slate-200 hover:border-violet-400/35"
                        }`}
                      >
                        <Link
                          href={buildShopEntryHref(bundle)}
                          className="flex min-w-0 items-center gap-2"
                        >
                          <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-violet-950/60">
                            {bundle.smallIconUrl || bundle.imageUrl ? (
                              <img
                                src={bundle.smallIconUrl || bundle.imageUrl}
                                alt={bundle.name}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <Package className="m-2 h-4 w-4 text-violet-300" />
                            )}
                          </div>
                          <div className="max-w-[140px]">
                            <p className="truncate text-xs font-semibold hover:text-cyan-200">
                              {bundle.name}
                            </p>
                            <p className="flex items-center gap-1 text-[10px] text-amber-300 tabular-nums">
                              <VBuckIcon className="h-2.5 w-2.5" />
                              {formatPrice(bundle.finalPrice)}
                            </p>
                            <p
                              className={`truncate text-[9px] tabular-nums ${getLastSeenToneClass(bundleLastSeen.tone)}`}
                            >
                              {bundleLastSeen.shortText}
                            </p>
                          </div>
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            void (existing
                              ? onRemoveWatch(existing.id)
                              : onAddWatch({
                                  targetType: "bundle",
                                  targetId: bundle.offerId,
                                  name: bundle.name,
                                  itemType: "Bundle",
                                  set: bundle.set,
                                  iconUrl: bundle.smallIconUrl || bundle.imageUrl,
                                  matchScope: "bundle",
                                }))
                          }
                          aria-label={
                            existing
                              ? `Unwatch ${bundle.name}`
                              : `Watch ${bundle.name}`
                          }
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/25 transition hover:bg-black/50"
                        >
                          {existing ? (
                            <Check className="h-3.5 w-3.5 text-violet-300" />
                          ) : (
                            <Bell className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Search bar + mode switch */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  mode === "sets"
                    ? "Search cosmetic sets..."
                    : "Search any cosmetic (e.g. Renegade, Griddy)..."
                }
                className="w-full rounded-2xl border border-white/10 bg-[#111827]/90 py-2.5 pl-10 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-slate-200"
                  aria-label="Clear catalog search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div className="inline-flex shrink-0 rounded-2xl border border-white/10 bg-[#111827]/90 p-1">
              <button
                type="button"
                onClick={() => setMode("items")}
                className={`rounded-xl px-2.5 py-1 text-xs font-bold transition ${
                  mode === "items"
                    ? "bg-cyan-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Items
              </button>
              <button
                type="button"
                onClick={() => setMode("sets")}
                className={`rounded-xl px-2.5 py-1 text-xs font-bold transition ${
                  mode === "sets"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Sets
              </button>
            </div>
          </div>

          {mode === "items" ? (
            <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1">
              {visibleTypes.map((type) => {
                const active = typeFilter.toLowerCase() === type.toLowerCase();
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setTypeFilter(type)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? "border-cyan-300/60 bg-cyan-400 text-slate-950"
                        : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          ) : null}

          {mode === "items" && rarityFilter ? (
            <div className="flex flex-wrap items-center gap-2 px-0.5">
              <span className="text-[11px] font-medium text-slate-400">
                Rarity:
              </span>
              <button
                type="button"
                onClick={() => setRarityFilter(null)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition hover:brightness-125 active:scale-95 ${getRarityStyle(rarityFilter).badgeClass}`}
                aria-label={`Remove ${getRarityStyle(rarityFilter).label} rarity filter`}
              >
                <span>{getRarityStyle(rarityFilter).label}</span>
                <X className="h-3 w-3" />
              </button>
              {typeFilter !== "All" ? (
                <button
                  type="button"
                  onClick={() => setTypeFilter("All")}
                  className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  All types
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-400">
            <span>
              {catalogLoading
                ? "Searching catalog..."
                : `Showing ${formatPrice(loadedCount)} of ${formatPrice(catalogTotal)} result${catalogTotal === 1 ? "" : "s"}`}
            </span>
          </div>

          {catalogError ? (
            <div className="glass-card rounded-2xl p-4 text-center text-xs text-rose-300">
              {catalogError}
            </div>
          ) : null}

          {catalogLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-shimmer h-16 rounded-2xl border border-white/5"
                />
              ))}
            </div>
          ) : mode === "items" ? (
            <div className="space-y-2">
              {catalogItems.map((cosmetic) => {
                const rarity = getRarityStyle(cosmetic.rarity);
                const existing = findWatch("item", cosmetic.id, cosmetic.name);
                const lastSeenInfo = formatLastSeen({
                  lastSeen: cosmetic.lastSeen,
                  shopAppearances: cosmetic.shopAppearances,
                });
                const cosmeticHref = buildItemHref({
                  id: cosmetic.id,
                  name: cosmetic.name,
                });
                return (
                  <div
                    key={cosmetic.id}
                    className="glass-card flex items-center gap-3 rounded-2xl p-2.5 transition hover:border-cyan-400/30"
                  >
                    <Link
                      href={cosmeticHref}
                      className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br transition hover:scale-105 ${rarity.gradientBgClass}`}
                    >
                      {cosmetic.iconUrl || cosmetic.featuredUrl ? (
                        <img
                          src={cosmetic.iconUrl || cosmetic.featuredUrl}
                          alt={cosmetic.name}
                          loading="lazy"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <Sparkles className="h-5 w-5 text-slate-500" />
                      )}
                    </Link>

                    <div className="min-w-0 flex-1">
                      <Link
                        href={cosmeticHref}
                        className="block truncate text-sm font-bold text-slate-100 transition hover:text-cyan-300"
                      >
                        {cosmetic.name}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <button
                          type="button"
                          onClick={() =>
                            handleSelectRarity(cosmetic.rarity, cosmetic.type)
                          }
                          title={`Show all ${cosmetic.type}s in ${rarity.label}`}
                          className={`cursor-pointer rounded border px-1.5 py-px text-[9px] font-bold uppercase transition hover:brightness-125 active:scale-95 ${rarity.badgeClass}`}
                        >
                          {rarity.label}
                        </button>
                        <span>{cosmetic.type}</span>
                        {cosmetic.set ? (
                          <span className="truncate">· {cosmetic.set}</span>
                        ) : null}
                      </div>
                      <p
                        className={`mt-0.5 flex items-center gap-1 truncate text-[10px] font-medium tabular-nums ${getLastSeenToneClass(lastSeenInfo.tone)}`}
                      >
                        <Clock className="h-2.5 w-2.5 shrink-0 opacity-80" />
                        <span className="truncate">{lastSeenInfo.shortText}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void (existing
                          ? onRemoveWatch(existing.id)
                          : onAddWatch({
                              targetType: "item",
                              targetId: cosmetic.id,
                              name: cosmetic.name,
                              itemType: cosmetic.type,
                              set: cosmetic.set,
                              iconUrl: cosmetic.iconUrl || cosmetic.featuredUrl,
                              matchScope: "both",
                            }))
                      }
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                        existing
                          ? "border-cyan-300/50 bg-cyan-400/20 text-cyan-200"
                          : "border-cyan-400/40 bg-cyan-400 text-slate-950 hover:bg-cyan-300"
                      }`}
                    >
                      {existing ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Watching
                        </>
                      ) : (
                        <>
                          <Bell className="h-3.5 w-3.5" />
                          Watch
                        </>
                      )}
                    </button>
                  </div>
                );
              })}

              {!catalogLoading && catalogItems.length === 0 ? (
                <div className="glass-card flex flex-col items-center gap-2.5 rounded-2xl p-8 text-center text-xs text-slate-400">
                  <p>No cosmetics found. Try a shorter search term or clear filters.</p>
                  {query || rarityFilter || typeFilter !== "All" ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setRarityFilter(null);
                        setTypeFilter("All");
                      }}
                      className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                    >
                      Reset filters
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              {catalogSets.map((setInfo) => {
                const existing = findWatch("set", setInfo.name, setInfo.name);
                const setLastSeen = formatLastSeen({
                  lastSeen: setInfo.lastSeen,
                });
                return (
                  <div
                    key={setInfo.name}
                    className="glass-card flex items-center gap-3 rounded-2xl p-2.5"
                  >
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-amber-400/20 bg-amber-950/30">
                      {setInfo.previewIconUrl ? (
                        <img
                          src={setInfo.previewIconUrl}
                          alt={setInfo.name}
                          loading="lazy"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <Layers className="h-5 w-5 text-amber-300" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-100">
                        {setInfo.name}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {setInfo.count} items · {setInfo.types.slice(0, 3).join(", ")}
                      </p>
                      <p
                        className={`mt-0.5 flex items-center gap-1 truncate text-[10px] font-medium tabular-nums ${getLastSeenToneClass(setLastSeen.tone)}`}
                      >
                        <Clock className="h-2.5 w-2.5 shrink-0 opacity-80" />
                        <span className="truncate">{setLastSeen.shortText}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void (existing
                          ? onRemoveWatch(existing.id)
                          : onAddWatch({
                              targetType: "set",
                              targetId: setInfo.name,
                              name: setInfo.name,
                              set: setInfo.name,
                              iconUrl: setInfo.previewIconUrl,
                              matchScope: "both",
                            }))
                      }
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                        existing
                          ? "border-amber-300/50 bg-amber-400/20 text-amber-100"
                          : "border-amber-400/40 bg-amber-400 text-slate-950 hover:bg-amber-300"
                      }`}
                    >
                      {existing ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Watching
                        </>
                      ) : (
                        <>
                          <Layers className="h-3.5 w-3.5" />
                          Watch Set
                        </>
                      )}
                    </button>
                  </div>
                );
              })}

              {!catalogLoading && catalogSets.length === 0 ? (
                <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-400">
                  No sets found. Try a different query.
                </div>
              ) : null}
            </div>
          )}

          {!catalogLoading && loadedCount > 0 ? (
            <div
              ref={sentinelRef}
              className="flex flex-col items-center justify-center gap-2 py-4 text-center text-xs text-slate-400"
            >
              {loadingMore ? (
                <div className="inline-flex items-center gap-2 text-cyan-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading more...</span>
                </div>
              ) : loadMoreError ? (
                <div className="flex flex-col items-center gap-2">
                  <p className="text-rose-300">{loadMoreError}</p>
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    Retry
                  </button>
                </div>
              ) : hasMore ? (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  Load more
                </button>
              ) : (
                <p className="text-[11px] text-slate-500">
                  All {formatPrice(catalogTotal)}{" "}
                  {mode === "sets" ? "sets" : "items"} loaded
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
