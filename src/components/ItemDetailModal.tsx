"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  Check,
  Clock,
  Gift,
  Layers,
  Package,
  RotateCcw,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import type {
  MatchScope,
  ShopItemEntry,
  WatchTargetType,
  WatchlistItem,
} from "@/lib/types";
import {
  VBuckIcon,
  formatLastSeen,
  formatPrice,
  formatShopDate,
  getLastSeenToneClass,
  getRarityStyle,
} from "./RarityUtils";

export interface AddWatchPayload {
  targetType: WatchTargetType;
  targetId: string;
  name: string;
  itemType?: string;
  set?: string;
  iconUrl?: string;
  matchScope?: MatchScope;
  maxPrice?: number | null;
  enabled?: boolean;
}

function findMatchingWatch(
  watchlist: WatchlistItem[],
  targetType: WatchTargetType,
  targetId: string,
  fallbackName?: string
): WatchlistItem | undefined {
  const lowerId = targetId.toLowerCase();
  const lowerName = fallbackName?.toLowerCase();
  return watchlist.find((w) => {
    if (w.targetType !== targetType) return false;
    if (w.targetId.toLowerCase() === lowerId) return true;
    if (targetType === "set" && lowerName && w.name.toLowerCase() === lowerName) {
      return true;
    }
    return false;
  });
}

export function ItemDetailModal({
  entry,
  watchlist,
  onClose,
  onAddWatch,
  onRemoveWatch,
  onSelectRarity,
}: {
  entry: ShopItemEntry | null;
  watchlist: WatchlistItem[];
  onClose: () => void;
  onAddWatch: (payload: AddWatchPayload) => Promise<void>;
  onRemoveWatch: (id: string) => Promise<void>;
  onSelectRarity?: (rarity: string, itemType?: string) => void;
}) {
  const [failedOfferId, setFailedOfferId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [entry, onClose]);

  if (!entry) return null;

  const imgFailed = failedOfferId === entry.offerId;
  const rarity = getRarityStyle(entry.isBundle && !entry.rarity ? "Bundle" : entry.rarity);
  const primaryImage = !imgFailed
    ? entry.imageUrl || entry.smallIconUrl || entry.items[0]?.featuredUrl || entry.items[0]?.iconUrl
    : undefined;

  const primaryItem = entry.items.length === 1 ? entry.items[0] : null;
  const itemTargetId = primaryItem?.id || entry.offerId;

  const bundleWatch = entry.isBundle
    ? findMatchingWatch(watchlist, "bundle", entry.offerId, entry.name)
    : undefined;
  const itemWatch = !entry.isBundle
    ? findMatchingWatch(watchlist, "item", itemTargetId, entry.name)
    : undefined;
  const setWatch = entry.set
    ? findMatchingWatch(watchlist, "set", entry.set, entry.set)
    : undefined;

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey(null);
    }
  };

  const hasDiscount =
    entry.discountAmount > 0 && entry.regularPrice > entry.finalPrice;
  const lastSeenInfo = formatLastSeen({
    lastSeen: entry.lastSeen,
    previousShopDate: entry.previousShopDate,
    shopAppearances: entry.shopAppearances,
    inShopContext: true,
  });

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={entry.name}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0d1424] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`h-1.5 w-full shrink-0 ${rarity.barClass}`} />

        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/55 text-slate-200 backdrop-blur-md transition hover:bg-black/80"
          aria-label="Close details"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="overflow-y-auto overscroll-contain">
          {/* Hero artwork */}
          <div
            className={`relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden bg-gradient-to-br ${rarity.gradientBgClass}`}
          >
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${rarity.glowClass} opacity-60`}
            />
            {primaryImage ? (
              <img
                src={primaryImage}
                alt={entry.name}
                onError={() => setFailedOfferId(entry.offerId)}
                className="relative h-full w-full object-contain p-3 drop-shadow-[0_14px_24px_rgba(0,0,0,0.65)]"
              />
            ) : (
              <div className="relative flex flex-col items-center gap-2 text-slate-400">
                <Sparkles className="h-12 w-12 opacity-60" />
                <span className="text-xs font-medium">{entry.type}</span>
              </div>
            )}

            <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
              {entry.isBundle ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-300/40 bg-violet-500/85 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white shadow">
                  <Package className="h-3 w-3" />
                  Bundle
                </span>
              ) : null}
              {hasDiscount ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/40 bg-emerald-500/85 px-2.5 py-0.5 text-[11px] font-bold text-white shadow tabular-nums">
                  <Tag className="h-3 w-3" />-{formatPrice(entry.discountAmount)}
                </span>
              ) : null}
              {entry.bannerText ? (
                <span className="rounded-full border border-amber-300/40 bg-amber-500/85 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 shadow">
                  {entry.bannerText}
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-4 p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {/* Title + price row */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {onSelectRarity && entry.rarity ? (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectRarity(
                          entry.rarity,
                          entry.isBundle ? undefined : entry.type
                        )
                      }
                      title={
                        entry.isBundle
                          ? `Browse all ${rarity.label} items`
                          : `Browse all ${rarity.label} ${entry.type}s`
                      }
                      className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider transition hover:brightness-125 active:scale-95 ${rarity.badgeClass}`}
                    >
                      {rarity.label}
                    </button>
                  ) : (
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${rarity.badgeClass}`}
                    >
                      {rarity.label}
                    </span>
                  )}
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    {entry.type}
                  </span>
                </div>
                <h2 className="mt-2 text-xl font-bold leading-tight text-white">
                  {entry.name}
                </h2>
                {entry.set ? (
                  <p className="mt-0.5 text-xs font-medium text-cyan-300/90">
                    {entry.set} Set
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-slate-400">
                    {entry.sectionName}
                  </p>
                )}
              </div>

              <div className="shrink-0 rounded-2xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-right">
                <div className="flex items-center justify-end gap-1.5">
                  <VBuckIcon className="h-4 w-4" />
                  <span className="text-lg font-extrabold text-amber-300 tabular-nums">
                    {formatPrice(entry.finalPrice)}
                  </span>
                </div>
                {hasDiscount ? (
                  <p className="text-[11px] font-medium text-slate-400 line-through tabular-nums">
                    {formatPrice(entry.regularPrice)}
                  </p>
                ) : null}
              </div>
            </div>

            {entry.description ? (
              <p className="text-sm leading-relaxed text-slate-300">
                {entry.description}
              </p>
            ) : null}

            {/* Primary watch buttons */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {entry.isBundle ? (
                <button
                  type="button"
                  disabled={busyKey === "bundle"}
                  onClick={() =>
                    runAction("bundle", async () => {
                      if (bundleWatch) {
                        await onRemoveWatch(bundleWatch.id);
                      } else {
                        await onAddWatch({
                          targetType: "bundle",
                          targetId: entry.offerId,
                          name: entry.name,
                          itemType: "Bundle",
                          set: entry.set,
                          iconUrl: entry.smallIconUrl || entry.imageUrl,
                          matchScope: "bundle",
                        });
                      }
                    })
                  }
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60 ${
                    bundleWatch
                      ? "border-violet-400/50 bg-violet-500/25 text-violet-100"
                      : "border-violet-400/35 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25"
                  }`}
                >
                  {bundleWatch ? (
                    <>
                      <Check className="h-4 w-4" />
                      Watching Bundle
                    </>
                  ) : (
                    <>
                      <Package className="h-4 w-4" />
                      Watch Bundle
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyKey === "item"}
                  onClick={() =>
                    runAction("item", async () => {
                      if (itemWatch) {
                        await onRemoveWatch(itemWatch.id);
                      } else {
                        await onAddWatch({
                          targetType: "item",
                          targetId: itemTargetId,
                          name: primaryItem?.name || entry.name,
                          itemType: primaryItem?.type || entry.type,
                          set: primaryItem?.set || entry.set,
                          iconUrl:
                            primaryItem?.iconUrl ||
                            entry.smallIconUrl ||
                            entry.imageUrl,
                          matchScope: "both",
                        });
                      }
                    })
                  }
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60 ${
                    itemWatch
                      ? "border-cyan-300/50 bg-cyan-400/20 text-cyan-100"
                      : "border-cyan-400/40 bg-cyan-400 text-slate-950 hover:bg-cyan-300"
                  }`}
                >
                  {itemWatch ? (
                    <>
                      <BellOff className="h-4 w-4" />
                      Unwatch Item
                    </>
                  ) : (
                    <>
                      <Bell className="h-4 w-4" />
                      Watch Item
                    </>
                  )}
                </button>
              )}

              {entry.set ? (
                <button
                  type="button"
                  disabled={busyKey === "set"}
                  onClick={() =>
                    runAction("set", async () => {
                      if (setWatch) {
                        await onRemoveWatch(setWatch.id);
                      } else {
                        await onAddWatch({
                          targetType: "set",
                          targetId: entry.set!,
                          name: entry.set!,
                          set: entry.set,
                          iconUrl: entry.smallIconUrl || entry.imageUrl,
                          matchScope: "both",
                        });
                      }
                    })
                  }
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60 ${
                    setWatch
                      ? "border-amber-300/50 bg-amber-400/20 text-amber-100"
                      : "border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
                  }`}
                >
                  {setWatch ? (
                    <>
                      <Check className="h-4 w-4" />
                      Watching Set
                    </>
                  ) : (
                    <>
                      <Layers className="h-4 w-4" />
                      Watch Entire Set
                    </>
                  )}
                </button>
              ) : null}
            </div>

            {/* Metadata chips */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="col-span-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="h-3 w-3 text-cyan-300/80" />
                  Last Time in Shop
                </p>
                <p
                  className={`mt-0.5 font-semibold tabular-nums ${getLastSeenToneClass(lastSeenInfo.tone)}`}
                >
                  {lastSeenInfo.fullText}
                </p>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  In Shop
                </p>
                <p className="mt-0.5 font-medium text-slate-100 tabular-nums">
                  {formatShopDate(entry.inDate)}
                </p>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Leaves Shop
                </p>
                <p className="mt-0.5 font-medium text-slate-100 tabular-nums">
                  {formatShopDate(entry.outDate)}
                </p>
              </div>
            </div>

            {(entry.giftable !== undefined || entry.refundable !== undefined) && (
              <div className="flex flex-wrap gap-2 text-[11px] font-medium text-slate-300">
                {entry.giftable !== undefined ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                    <Gift className="h-3.5 w-3.5 text-cyan-300" />
                    {entry.giftable ? "Giftable" : "Not giftable"}
                  </span>
                ) : null}
                {entry.refundable !== undefined ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                    <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                    {entry.refundable ? "Refundable" : "Non-refundable"}
                  </span>
                ) : null}
              </div>
            )}

            {/* Included items */}
            {entry.items.length > 0 ? (
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Included Contents ({entry.items.length})
                </h3>
                <div className="space-y-1.5">
                  {entry.items.map((sub) => {
                    const subRarity = getRarityStyle(sub.rarity);
                    const subLastSeen = formatLastSeen({
                      lastSeen: sub.lastSeen,
                      previousShopDate: sub.previousShopDate,
                      shopAppearances: sub.shopAppearances,
                      inShopContext: true,
                    });
                    const subWatch = findMatchingWatch(
                      watchlist,
                      "item",
                      sub.id,
                      sub.name
                    );
                    const actionKey = `sub-${sub.id}`;
                    return (
                      <div
                        key={sub.id}
                        className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-2"
                      >
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br ${subRarity.gradientBgClass}`}
                        >
                          {sub.iconUrl || sub.featuredUrl ? (
                            <img
                              src={sub.iconUrl || sub.featuredUrl}
                              alt={sub.name}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <Sparkles className="h-4 w-4 text-slate-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-100">
                            {sub.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {sub.type} ·{" "}
                            {onSelectRarity && sub.rarity ? (
                              <button
                                type="button"
                                onClick={() => onSelectRarity(sub.rarity, sub.type)}
                                title={`Browse all ${subRarity.label} ${sub.type}s`}
                                className="cursor-pointer font-semibold text-cyan-300/90 underline decoration-cyan-400/30 underline-offset-2 transition hover:text-cyan-200"
                              >
                                {sub.rarity}
                              </button>
                            ) : (
                              sub.rarity
                            )}
                          </p>
                          <p
                            className={`mt-0.5 flex items-center gap-1 truncate text-[10px] tabular-nums ${getLastSeenToneClass(subLastSeen.tone)}`}
                          >
                            <Clock className="h-2.5 w-2.5 shrink-0 opacity-75" />
                            <span className="truncate">{subLastSeen.shortText}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyKey === actionKey}
                          onClick={() =>
                            runAction(actionKey, async () => {
                              if (subWatch) {
                                await onRemoveWatch(subWatch.id);
                              } else {
                                await onAddWatch({
                                  targetType: "item",
                                  targetId: sub.id,
                                  name: sub.name,
                                  itemType: sub.type,
                                  set: sub.set,
                                  iconUrl: sub.iconUrl || sub.featuredUrl,
                                  matchScope: "both",
                                });
                              }
                            })
                          }
                          className={`flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition disabled:opacity-50 ${
                            subWatch
                              ? "border-cyan-300/45 bg-cyan-400/20 text-cyan-200"
                              : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                          }`}
                        >
                          {subWatch ? (
                            <>
                              <Check className="h-3 w-3" />
                              Watching
                            </>
                          ) : (
                            <>
                              <Bell className="h-3 w-3" />
                              Watch
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
