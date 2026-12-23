"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bell,
  Clock,
  Package,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  X,
  Zap,
} from "lucide-react";
import type { ShopItemEntry, ShopSnapshot, WatchlistItem } from "@/lib/types";
import type { AddWatchPayload } from "./ItemDetailModal";
import {
  VBuckIcon,
  formatCountdownToUtcMidnight,
  formatLastSeen,
  formatPrice,
  formatShopDate,
  getLastSeenToneClass,
  getRarityStyle,
} from "./RarityUtils";

const TYPE_FILTERS = [
  "All",
  "Outfit",
  "Emote",
  "Pickaxe",
  "Back Bling",
  "Wrap",
  "Jam Track",
  "Bundle",
  "Glider",
  "Vehicle",
  "Instrument",
  "Shoes",
  "Sidekick",
] as const;

function getMatchingWatchForEntry(
  entry: ShopItemEntry,
  watchlist: WatchlistItem[]
): WatchlistItem | undefined {
  const offerLower = entry.offerId.toLowerCase();
  const includedIds = new Set(entry.items.map((i) => i.id.toLowerCase()));
  const setLower = entry.set?.toLowerCase();
  return watchlist.find((w) => {
    if (!w.enabled) return false;
    const targetLower = w.targetId.toLowerCase();
    if (w.targetType === "bundle") {
      return entry.isBundle && targetLower === offerLower;
    }
    if (w.targetType === "item") {
      if (targetLower === offerLower) return true;
      return includedIds.has(targetLower);
    }
    if (w.targetType === "set" && setLower) {
      return (
        targetLower === setLower ||
        w.name.toLowerCase() === setLower ||
        w.set?.toLowerCase() === setLower
      );
    }
    return false;
  });
}

function ShopCard({
  entry,
  watched,
  onSelect,
  onQuickToggleWatch,
}: {
  entry: ShopItemEntry;
  watched: WatchlistItem | undefined;
  onSelect: (entry: ShopItemEntry) => void;
  onQuickToggleWatch: (entry: ShopItemEntry, existing?: WatchlistItem) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const rarity = getRarityStyle(entry.isBundle && !entry.rarity ? "Bundle" : entry.rarity);
  const artwork = !imgFailed
    ? entry.imageUrl || entry.smallIconUrl || entry.items[0]?.featuredUrl || entry.items[0]?.iconUrl
    : undefined;
  const hasDiscount =
    entry.discountAmount > 0 && entry.regularPrice > entry.finalPrice;
  const lastSeenInfo = formatLastSeen({
    lastSeen: entry.lastSeen,
    previousShopDate: entry.previousShopDate,
    shopAppearances: entry.shopAppearances,
    inShopContext: true,
  });

  return (
    <article
      onClick={() => onSelect(entry)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(entry);
        }
      }}
      className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/8 bg-[#111827]/90 transition duration-200 active:scale-[0.985] ${rarity.borderHoverClass}`}
    >
      <div className={`h-1 w-full ${rarity.barClass}`} />

      {/* Artwork area */}
      <div
        className={`relative aspect-square w-full overflow-hidden bg-gradient-to-br ${rarity.gradientBgClass}`}
      >
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${rarity.glowClass} opacity-50 transition group-hover:opacity-80`}
        />
        {artwork ? (
          <img
            src={artwork}
            alt={entry.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="relative h-full w-full object-contain p-2 transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="relative flex h-full w-full flex-col items-center justify-center gap-1 text-slate-500">
            <Sparkles className="h-7 w-7 opacity-60" />
            <span className="text-[10px] font-medium uppercase tracking-wider">
              {entry.type}
            </span>
          </div>
        )}

        {/* Top left badges */}
        <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
          {entry.isBundle ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-violet-300/35 bg-violet-600/85 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow">
              <Package className="h-2.5 w-2.5" />
              Bundle
            </span>
          ) : null}
          {hasDiscount ? (
            <span className="inline-flex items-center gap-0.5 rounded-md border border-emerald-300/35 bg-emerald-500/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow tabular-nums">
              <Tag className="h-2.5 w-2.5" />-{formatPrice(entry.discountAmount)}
            </span>
          ) : null}
        </div>

        {/* Quick Watch button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickToggleWatch(entry, watched);
          }}
          aria-label={watched ? `Watching ${entry.name}` : `Watch ${entry.name}`}
          className={`absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition active:scale-90 ${
            watched
              ? "border-cyan-300/60 bg-cyan-400/90 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.45)]"
              : "border-white/15 bg-black/50 text-slate-200 hover:bg-black/75"
          }`}
        >
          <Bell className={`h-3.5 w-3.5 ${watched ? "fill-slate-950" : ""}`} />
        </button>
      </div>

      {/* Info area */}
      <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
        <div>
          <h3 className="line-clamp-1 text-xs font-bold text-slate-100 sm:text-sm">
            {entry.name}
          </h3>
          <p className="mt-0.5 line-clamp-1 text-[10px] font-medium text-slate-400 sm:text-[11px]">
            {entry.type}
            {entry.set ? ` · ${entry.set}` : ""}
          </p>
          <p
            className={`mt-0.5 flex items-center gap-1 truncate text-[10px] font-medium tabular-nums ${getLastSeenToneClass(lastSeenInfo.tone)}`}
          >
            <Clock className="h-2.5 w-2.5 shrink-0 opacity-80" />
            <span className="truncate">{lastSeenInfo.shortText}</span>
          </p>
        </div>

        <div className="flex items-center justify-between pt-0.5">
          <div className="flex items-center gap-1">
            <VBuckIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="text-xs font-extrabold text-amber-300 tabular-nums sm:text-sm">
              {formatPrice(entry.finalPrice)}
            </span>
            {hasDiscount ? (
              <span className="text-[10px] text-slate-500 line-through tabular-nums">
                {formatPrice(entry.regularPrice)}
              </span>
            ) : null}
          </div>
          {watched ? (
            <span className="rounded bg-cyan-400/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cyan-300">
              Watched
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function ShopTab({
  shop,
  loading,
  error,
  checking,
  watchlist,
  onRefresh,
  onCheckShop,
  onSelectEntry,
  onAddWatch,
  onRemoveWatch,
}: {
  shop: ShopSnapshot | null;
  loading: boolean;
  error: string | null;
  checking: boolean;
  watchlist: WatchlistItem[];
  onRefresh: (force?: boolean) => Promise<void>;
  onCheckShop: () => Promise<void>;
  onSelectEntry: (entry: ShopItemEntry) => void;
  onAddWatch: (payload: AddWatchPayload) => Promise<void>;
  onRemoveWatch: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState<string>("All");
  const [countdown, setCountdown] = useState<string>("--h --m --s");

  useEffect(() => {
    const tick = () => {
      setCountdown(formatCountdownToUtcMidnight(Date.now()).formatted);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const filteredSections = useMemo(() => {
    if (!shop) return [];
    const q = search.trim().toLowerCase();
    const wantBundle = selectedType === "Bundle";

    return shop.sections
      .map((section) => {
        const entries = section.entries.filter((entry) => {
          if (selectedType !== "All") {
            if (wantBundle) {
              if (!entry.isBundle) return false;
            } else if (
              entry.type.toLowerCase() !== selectedType.toLowerCase() &&
              !entry.items.some(
                (sub) => sub.type.toLowerCase() === selectedType.toLowerCase()
              )
            ) {
              return false;
            }
          }
          if (q) {
            const haystack = [
              entry.name,
              entry.set,
              entry.type,
              entry.sectionName,
              ...entry.items.map((i) => `${i.name} ${i.set ?? ""}`),
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });
        return { ...section, entries };
      })
      .filter((section) => section.entries.length > 0);
  }, [shop, search, selectedType]);

  const visibleCount = useMemo(
    () => filteredSections.reduce((sum, s) => sum + s.entries.length, 0),
    [filteredSections]
  );

  const handleQuickToggle = async (
    entry: ShopItemEntry,
    existing?: WatchlistItem
  ) => {
    if (existing) {
      await onRemoveWatch(existing.id);
      return;
    }
    const singleItem = entry.items.length === 1 ? entry.items[0] : null;
    await onAddWatch({
      targetType: entry.isBundle ? "bundle" : "item",
      targetId: entry.isBundle ? entry.offerId : singleItem?.id || entry.offerId,
      name: singleItem?.name || entry.name,
      itemType: entry.isBundle ? "Bundle" : singleItem?.type || entry.type,
      set: singleItem?.set || entry.set,
      iconUrl: singleItem?.iconUrl || entry.smallIconUrl || entry.imageUrl,
      matchScope: entry.isBundle ? "bundle" : "both",
    });
  };

  return (
    <div className="space-y-4">
      {/* Live reset hero bar */}
      <section className="glass-card relative overflow-hidden rounded-3xl p-4">
        <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-cyan-400/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-10 left-4 h-28 w-28 rounded-full bg-violet-500/15 blur-2xl" />

        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              <Clock className="h-3.5 w-3.5" />
              <span>Next Reset (00:00 UTC)</span>
              {shop ? (
                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-300 normal-case tracking-normal">
                  {shop.source === "live"
                    ? "Live"
                    : shop.source === "cache"
                    ? "Cached"
                    : "Stale cache"}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-2xl font-extrabold tracking-tight text-white tabular-nums sm:text-3xl">
              {countdown}
            </p>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {shop
                ? `Rotation ${formatShopDate(shop.rotationDate)} · ${shop.totalEntries} items`
                : "Loading today's rotation..."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onCheckShop()}
              disabled={checking}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-400 px-3.5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-300 active:scale-[0.98] disabled:opacity-60 sm:flex-initial"
            >
              <Zap className={`h-3.5 w-3.5 ${checking ? "animate-pulse" : ""}`} />
              {checking ? "Checking..." : "Check now"}
            </button>
            <button
              type="button"
              onClick={() => void onRefresh(true)}
              disabled={loading}
              aria-label="Refresh item shop"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/5 text-slate-200 transition hover:bg-white/10 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </section>

      {/* Search & type filter pills */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search outfits, emotes, bundles, sets..."
            className="w-full rounded-2xl border border-white/10 bg-[#111827]/90 py-2.5 pl-10 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-slate-200"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1">
          {TYPE_FILTERS.map((type) => {
            const active = selectedType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-cyan-300/60 bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-500/30"
                    : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {type}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading skeleton */}
      {loading && !shop ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-2xl border border-white/8 bg-[#111827]/70"
            >
              <div className="skeleton-shimmer aspect-square w-full" />
              <div className="space-y-2 p-2.5">
                <div className="skeleton-shimmer h-3.5 w-3/4 rounded" />
                <div className="skeleton-shimmer h-2.5 w-1/2 rounded" />
                <div className="skeleton-shimmer h-4 w-1/3 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Error state */}
      {error && !shop ? (
        <div className="glass-card flex flex-col items-center gap-3 rounded-2xl p-6 text-center">
          <p className="text-sm font-semibold text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => void onRefresh(true)}
            className="rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25"
          >
            Try Again
          </button>
        </div>
      ) : null}

      {/* Empty filter result */}
      {shop && visibleCount === 0 ? (
        <div className="glass-card flex flex-col items-center gap-2 rounded-2xl p-8 text-center">
          <Search className="h-7 w-7 text-slate-500" />
          <p className="text-sm font-semibold text-slate-200">
            No items match your filter
          </p>
          <p className="text-xs text-slate-400">
            Try clearing your search or selecting &ldquo;All&rdquo; types.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setSelectedType("All");
            }}
            className="mt-1 rounded-xl border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            Reset Filters
          </button>
        </div>
      ) : null}

      {/* Sections */}
      {filteredSections.map((section) => (
        <section key={section.id} className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-100">
              {section.name}
            </h2>
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-400 tabular-nums">
              {section.entries.length}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {section.entries.map((entry) => (
              <ShopCard
                key={entry.offerId}
                entry={entry}
                watched={getMatchingWatchForEntry(entry, watchlist)}
                onSelect={onSelectEntry}
                onQuickToggleWatch={(ent, existing) =>
                  void handleQuickToggle(ent, existing)
                }
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
