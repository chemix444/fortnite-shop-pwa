"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  Layers,
  Package,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  Video,
} from "lucide-react";
import type {
  ItemDetailResponse,
  MatchScope,
  WatchTargetType,
  WatchlistItem,
} from "@/lib/types";
import { buildItemHref, buildShopEntryHref } from "@/lib/itemUrl";
import {
  VBuckIcon,
  formatLastSeen,
  formatPrice,
  formatShopDate,
  getLastSeenToneClass,
  getRarityStyle,
} from "./RarityUtils";
import { ToastStack, type ToastItem, type ToastTone } from "./Toast";

const SCOPE_OPTIONS: Array<{ value: MatchScope; label: string }> = [
  { value: "standalone", label: "Standalone" },
  { value: "bundle", label: "Bundle" },
  { value: "both", label: "Both" },
];

interface GalleryImage {
  key: string;
  label: string;
  url: string;
}

function formatRunDateRange(startDate: string, endDate: string): string {
  const start = formatShopDate(startDate);
  if (startDate === endDate) return start;
  return `${start} – ${formatShopDate(endDate)}`;
}

function daysBetweenUtcDates(earlierDay: string, laterDay: string): number {
  const a = Date.parse(`${earlierDay}T00:00:00Z`);
  const b = Date.parse(`${laterDay}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function findWatch(
  watchlist: WatchlistItem[],
  targetType: WatchTargetType,
  targetId: string,
  name?: string,
): WatchlistItem | undefined {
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
}

export function ItemDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();

  const rawParamId = params?.id ? decodeURIComponent(params.id) : "";
  const offerParam = searchParams.get("offer") ?? "";
  const nameParam = searchParams.get("name") ?? "";

  const [item, setItem] = useState<ItemDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [selectedMedia, setSelectedMedia] = useState<{
    url: string;
    label: string;
  } | null>(null);
  const [maxPriceEdit, setMaxPriceEdit] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastCounter = useRef(0);

  const notify = useCallback(
    (tone: ToastTone, title: string, description?: string) => {
      toastCounter.current += 1;
      const id = `toast-${toastCounter.current}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams();
    if (rawParamId) qs.set("id", rawParamId);
    if (offerParam) qs.set("offer", offerParam);
    if (nameParam) qs.set("name", nameParam);

    Promise.all([
      fetch(`/api/item?${qs.toString()}`, { cache: "no-store" }).then(
        async (res) => {
          const data = (await res.json().catch(() => ({}))) as ItemDetailResponse & {
            error?: string;
          };
          if (!res.ok) {
            throw new Error(data.error || `Failed to load item (${res.status})`);
          }
          return data;
        },
      ),
      fetch("/api/watchlist", { cache: "no-store" })
        .then(async (res) =>
          res.ok ? ((await res.json()) as { items: WatchlistItem[] }) : null,
        )
        .catch(() => null),
    ])
      .then(([detail, watchRes]) => {
        if (cancelled) return;
        setItem(detail);
        setSelectedMedia(null);
        setMaxPriceEdit(null);
        setShowAllHistory(false);
        setError(null);
        if (watchRes && Array.isArray(watchRes.items)) {
          setWatchlist(watchRes.items);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Could not load item details.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [rawParamId, offerParam, nameParam]);

  const gallery = useMemo<GalleryImage[]>(() => {
    if (!item) return [];
    const list: GalleryImage[] = [];
    const seen = new Set<string>();
    const add = (key: string, label: string, url?: string) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      list.push({ key, label, url });
    };
    add("featured", "Featured", item.images.featured);
    add("icon", "Icon", item.images.icon);
    add("lego", "LEGO Style", item.images.legoLarge || item.images.legoWide);
    add("bean", "Bean Style", item.images.beanLarge);
    (item.images.renderImages ?? []).forEach((url, idx) => {
      add(`render-${idx}`, idx === 0 ? "Shop Render" : `Render ${idx + 1}`, url);
    });
    return list;
  }, [item]);

  const heroImage = selectedMedia?.url || gallery[0]?.url || item?.images.icon;
  const heroLabel = selectedMedia?.label || gallery[0]?.label || "Preview";

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  const handleCopyId = async () => {
    if (!item) return;
    try {
      await navigator.clipboard.writeText(item.id);
      setCopiedId(true);
      notify("info", "Copied ID", item.id);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      notify("error", "Could not copy ID");
    }
  };

  const handleAddWatch = async (
    key: string,
    payload: {
      targetType: WatchTargetType;
      targetId: string;
      name: string;
      itemType?: string;
      set?: string;
      iconUrl?: string;
      matchScope?: MatchScope;
    },
  ) => {
    setBusyKey(key);
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        item?: WatchlistItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        throw new Error(data.error || `Failed (${res.status})`);
      }
      setWatchlist((prev) => [
        data.item!,
        ...prev.filter((w) => w.id !== data.item!.id),
      ]);
      notify("success", `Watching ${data.item.name}`);
    } catch (err) {
      notify(
        "error",
        "Could not add to watchlist",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateWatch = async (
    id: string,
    patch: Partial<Pick<WatchlistItem, "matchScope" | "maxPrice" | "enabled">>,
  ) => {
    setBusyKey(`update-${id}`);
    try {
      const res = await fetch(`/api/watchlist/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as {
        item?: WatchlistItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        throw new Error(data.error || `Update failed (${res.status})`);
      }
      setWatchlist((prev) => prev.map((w) => (w.id === id ? data.item! : w)));
      notify("success", "Watch rule updated");
    } catch (err) {
      notify(
        "error",
        "Could not update rule",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveWatch = async (key: string, id: string, label: string) => {
    setBusyKey(key);
    try {
      const res = await fetch(`/api/watchlist/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`Delete failed (${res.status})`);
      setWatchlist((prev) => prev.filter((w) => w.id !== id));
      notify("info", `Removed ${label}`);
    } catch (err) {
      notify(
        "error",
        "Could not remove item",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const rarity = getRarityStyle(
    item?.isBundle && !item.rarity ? "Bundle" : item?.rarity,
  );

  const primaryWatch = item
    ? findWatch(
        watchlist,
        item.isBundle ? "bundle" : "item",
        item.isBundle ? item.currentOffer?.offerId || item.id : item.id,
        item.name,
      )
    : undefined;

  const setWatch =
    item?.set ? findWatch(watchlist, "set", item.set, item.set) : undefined;

  const isInShopNow = Boolean(item?.currentOffer || (item?.shopOffers.length ?? 0) > 0);
  const displayOffer = item?.currentOffer ?? item?.shopOffers[0] ?? null;
  const hasDiscount = Boolean(
    displayOffer &&
      displayOffer.discountAmount > 0 &&
      displayOffer.regularPrice > displayOffer.finalPrice,
  );

  const lastSeenInfo = item
    ? formatLastSeen({
        lastSeen: item.lastSeen,
        previousShopDate: item.previousShopDate,
        shopAppearances: item.shopAppearances,
        inShopContext: isInShopNow,
      })
    : null;

  const visibleRuns = item
    ? showAllHistory
      ? item.shopHistoryRuns
      : item.shopHistoryRuns.slice(0, 8)
    : [];

  const rarityFilterHref = item
    ? `/?tab=watchlist&rarity=${encodeURIComponent(item.rarity)}&type=${encodeURIComponent(item.isBundle ? "All" : item.type)}`
    : "/?tab=watchlist";

  const maxPriceServerDraft =
    primaryWatch?.maxPrice !== null && primaryWatch?.maxPrice !== undefined
      ? String(primaryWatch.maxPrice)
      : "";
  const maxPriceDraft =
    maxPriceEdit !== null ? maxPriceEdit : maxPriceServerDraft;

  const commitMaxPrice = async () => {
    if (!primaryWatch) return;
    const trimmed = maxPriceDraft.trim();
    const nextVal = trimmed === "" ? null : Number.parseInt(trimmed, 10);
    if (nextVal !== null && (Number.isNaN(nextVal) || nextVal < 0)) {
      setMaxPriceEdit(null);
      return;
    }
    if (nextVal === primaryWatch.maxPrice) {
      setMaxPriceEdit(null);
      return;
    }
    await handleUpdateWatch(primaryWatch.id, { maxPrice: nextVal });
    setMaxPriceEdit(null);
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {/* Sticky top navigation */}
      <header className="glass-bar safe-top sticky top-0 z-40 border-b">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-3 sm:px-4">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-slate-100 transition hover:bg-white/10 active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <p className="truncate text-sm font-bold text-white">
            {item?.name || nameParam || "Item Details"}
          </p>

          {item ? (
            <button
              type="button"
              disabled={busyKey === "primary"}
              onClick={() =>
                primaryWatch
                  ? void handleRemoveWatch("primary", primaryWatch.id, item.name)
                  : void handleAddWatch("primary", {
                      targetType: item.isBundle ? "bundle" : "item",
                      targetId: item.isBundle
                        ? item.currentOffer?.offerId || item.id
                        : item.id,
                      name: item.name,
                      itemType: item.isBundle ? "Bundle" : item.type,
                      set: item.set,
                      iconUrl: item.images.icon || item.images.featured,
                      matchScope: item.isBundle ? "bundle" : "both",
                    })
              }
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition active:scale-95 disabled:opacity-60 ${
                primaryWatch
                  ? "border-cyan-300/50 bg-cyan-400/20 text-cyan-200"
                  : "border-cyan-400/40 bg-cyan-400 text-slate-950 hover:bg-cyan-300"
              }`}
            >
              {primaryWatch ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Watching</span>
                </>
              ) : (
                <>
                  <Bell className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Watch</span>
                </>
              )}
            </button>
          ) : (
            <div className="w-16 shrink-0" />
          )}
        </div>
      </header>

      <main className="safe-bottom mx-auto w-full max-w-4xl flex-1 space-y-4 px-3 pb-10 pt-4 sm:px-4">
        {loading ? (
          <div className="space-y-4">
            <div className="skeleton-shimmer aspect-[16/10] w-full rounded-3xl" />
            <div className="flex gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="skeleton-shimmer h-16 w-16 rounded-2xl" />
              ))}
            </div>
            <div className="skeleton-shimmer h-32 w-full rounded-3xl" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="skeleton-shimmer h-20 rounded-2xl" />
              ))}
            </div>
          </div>
        ) : error || !item ? (
          <div className="glass-card flex flex-col items-center gap-3 rounded-3xl p-8 text-center">
            <Sparkles className="h-9 w-9 text-slate-500" />
            <h1 className="text-lg font-bold text-white">Item not found</h1>
            <p className="max-w-sm text-xs text-slate-400">
              {error || "We could not load details for this cosmetic."}
            </p>
            <Link
              href="/"
              className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300"
            >
              Return to Shop
            </Link>
          </div>
        ) : (
          <>
            {/* Hero showcase card */}
            <section className="glass-card overflow-hidden rounded-3xl">
              <div className={`h-1.5 w-full ${rarity.barClass}`} />

              <div
                className={`relative flex aspect-[16/11] w-full items-center justify-center overflow-hidden bg-gradient-to-br sm:aspect-[16/9] ${rarity.gradientBgClass}`}
              >
                <div
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${rarity.glowClass} opacity-65`}
                />
                {heroImage ? (
                  <img
                    src={heroImage}
                    alt={`${item.name} — ${heroLabel}`}
                    className="relative h-full w-full object-contain p-4 drop-shadow-[0_20px_35px_rgba(0,0,0,0.65)] transition"
                  />
                ) : (
                  <div className="relative flex flex-col items-center gap-2 text-slate-400">
                    <Sparkles className="h-14 w-14 opacity-50" />
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      {item.type}
                    </span>
                  </div>
                )}

                {/* Corner labels */}
                <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-md ${
                      isInShopNow
                        ? "border-emerald-300/40 bg-emerald-500/80 text-white"
                        : "border-white/15 bg-black/55 text-slate-200"
                    }`}
                  >
                    {isInShopNow ? "In Today's Shop" : "Not in Shop"}
                  </span>
                  {item.isBundle ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-300/40 bg-violet-600/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      <Package className="h-3 w-3" />
                      Bundle
                    </span>
                  ) : null}
                </div>

                {selectedMedia ? (
                  <span className="absolute bottom-3 right-3 rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
                    {selectedMedia.label}
                  </span>
                ) : null}
              </div>

              {/* Gallery thumbnail strip */}
              {gallery.length > 1 ? (
                <div className="no-scrollbar flex gap-2 overflow-x-auto border-t border-white/8 bg-black/20 p-3">
                  {gallery.map((g) => {
                    const active = heroImage === g.url;
                    return (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() =>
                          setSelectedMedia({ url: g.url, label: g.label })
                        }
                        className={`flex shrink-0 flex-col items-center gap-1 rounded-2xl border p-1.5 transition ${
                          active
                            ? "border-cyan-400 bg-cyan-400/15 ring-1 ring-cyan-400/40"
                            : "border-white/10 bg-white/[0.03] hover:bg-white/10"
                        }`}
                      >
                        <img
                          src={g.url}
                          alt={g.label}
                          className="h-12 w-12 rounded-xl object-contain"
                        />
                        <span className="max-w-[64px] truncate text-[9px] font-semibold text-slate-300">
                          {g.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </section>

            {/* Primary Info & Price Card */}
            <section className="glass-card space-y-4 rounded-3xl p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={rarityFilterHref}
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider transition hover:brightness-125 active:scale-95 ${rarity.badgeClass}`}
                      title={`Browse all ${rarity.label} ${item.isBundle ? "items" : `${item.type}s`}`}
                    >
                      {rarity.label}
                    </Link>
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      {item.type}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyId()}
                      className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/25 px-2 py-0.5 text-[10px] font-mono text-slate-400 transition hover:text-slate-200"
                      title="Copy cosmetic ID"
                    >
                      {copiedId ? (
                        <Check className="h-2.5 w-2.5 text-emerald-300" />
                      ) : (
                        <Copy className="h-2.5 w-2.5" />
                      )}
                      <span className="max-w-[160px] truncate">{item.id}</span>
                    </button>
                  </div>

                  <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                    {item.name}
                  </h1>

                  {item.description ? (
                    <p className="text-sm leading-relaxed text-slate-300">
                      {item.description}
                    </p>
                  ) : null}

                  {item.set ? (
                    <p className="text-xs font-medium text-cyan-300">
                      {item.setText || `Part of the ${item.set} set.`}
                    </p>
                  ) : null}
                </div>

                {displayOffer ? (
                  <div className="shrink-0 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-left sm:text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/80">
                      {displayOffer.isBundle ? "Bundle Price" : "Today's Price"}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 sm:justify-end">
                      <VBuckIcon className="h-5 w-5" />
                      <span className="text-2xl font-extrabold text-amber-300 tabular-nums">
                        {formatPrice(displayOffer.finalPrice)}
                      </span>
                    </div>
                    {hasDiscount ? (
                      <div className="mt-0.5 flex items-center gap-1.5 sm:justify-end">
                        <span className="text-xs text-slate-400 line-through tabular-nums">
                          {formatPrice(displayOffer.regularPrice)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/25 px-1.5 py-px text-[10px] font-bold text-emerald-300 tabular-nums">
                          <Tag className="h-2.5 w-2.5" />-
                          {formatPrice(displayOffer.discountAmount)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Watch actions */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busyKey === "primary"}
                  onClick={() =>
                    primaryWatch
                      ? void handleRemoveWatch(
                          "primary",
                          primaryWatch.id,
                          item.name,
                        )
                      : void handleAddWatch("primary", {
                          targetType: item.isBundle ? "bundle" : "item",
                          targetId: item.isBundle
                            ? item.currentOffer?.offerId || item.id
                            : item.id,
                          name: item.name,
                          itemType: item.isBundle ? "Bundle" : item.type,
                          set: item.set,
                          iconUrl: item.images.icon || item.images.featured,
                          matchScope: item.isBundle ? "bundle" : "both",
                        })
                  }
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition active:scale-[0.98] disabled:opacity-60 ${
                    primaryWatch
                      ? "border-cyan-300/50 bg-cyan-400/20 text-cyan-100"
                      : "border-cyan-400/40 bg-cyan-400 text-slate-950 hover:bg-cyan-300"
                  }`}
                >
                  {primaryWatch ? (
                    <>
                      <BellOff className="h-4 w-4" />
                      {item.isBundle ? "Unwatch Bundle" : "Unwatch Item"}
                    </>
                  ) : (
                    <>
                      <Bell className="h-4 w-4" />
                      {item.isBundle ? "Watch Bundle" : "Watch Item"}
                    </>
                  )}
                </button>

                {item.set ? (
                  <button
                    type="button"
                    disabled={busyKey === "set"}
                    onClick={() =>
                      setWatch
                        ? void handleRemoveWatch("set", setWatch.id, item.set!)
                        : void handleAddWatch("set", {
                            targetType: "set",
                            targetId: item.set!,
                            name: item.set!,
                            set: item.set,
                            iconUrl: item.images.icon || item.images.featured,
                            matchScope: "both",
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
                        Watching {item.set} Set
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

              {/* Inline alert rule editor when item is watched */}
              {primaryWatch ? (
                <div className="flex flex-col gap-2.5 rounded-2xl border border-cyan-400/25 bg-cyan-950/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                      Alert rule:
                    </span>
                    <div className="inline-flex rounded-xl border border-white/10 bg-black/30 p-0.5">
                      {SCOPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            void handleUpdateWatch(primaryWatch.id, {
                              matchScope: opt.value,
                            })
                          }
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                            primaryWatch.matchScope === opt.value
                              ? "bg-cyan-400 text-slate-950"
                              : "text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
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
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      placeholder="Any max"
                      aria-label="Max V-Bucks price"
                      className="w-24 rounded-lg border border-white/10 bg-black/35 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/50 focus:outline-none tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateWatch(primaryWatch.id, {
                          enabled: !primaryWatch.enabled,
                        })
                      }
                      title={primaryWatch.enabled ? "Pause alert" : "Resume alert"}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                        primaryWatch.enabled
                          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                          : "border-white/10 bg-white/5 text-slate-400"
                      }`}
                    >
                      {primaryWatch.enabled ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleRemoveWatch(
                          "primary",
                          primaryWatch.id,
                          item.name,
                        )
                      }
                      title="Delete watch rule"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Shop details chips */}
              {displayOffer ? (
                <div className="flex flex-wrap gap-2 text-[11px] font-medium text-slate-300">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                    <Calendar className="h-3.5 w-3.5 text-cyan-300" />
                    In shop: {formatShopDate(displayOffer.inDate)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    Leaves: {formatShopDate(displayOffer.outDate)}
                  </span>
                  {displayOffer.sectionName ? (
                    <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                      Section: {displayOffer.sectionName}
                    </span>
                  ) : null}
                  {displayOffer.giftable !== undefined ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                      <Gift className="h-3.5 w-3.5 text-cyan-300" />
                      {displayOffer.giftable ? "Giftable" : "Not giftable"}
                    </span>
                  ) : null}
                  {displayOffer.refundable !== undefined ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                      <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                      {displayOffer.refundable ? "Refundable" : "Non-refundable"}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </section>

            {/* Stats & Details grid */}
            <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="glass-card rounded-2xl p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Last Time in Shop
                </p>
                <p
                  className={`mt-1 text-sm font-bold tabular-nums ${lastSeenInfo ? getLastSeenToneClass(lastSeenInfo.tone) : "text-slate-300"}`}
                >
                  {lastSeenInfo?.fullText ?? "—"}
                </p>
              </div>
              <div className="glass-card rounded-2xl p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  First Seen
                </p>
                <p className="mt-1 text-sm font-bold text-slate-100 tabular-nums">
                  {item.firstSeen ? formatShopDate(item.firstSeen) : "—"}
                </p>
              </div>
              <div className="glass-card rounded-2xl p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Appearances
                </p>
                <p className="mt-1 text-sm font-bold text-white tabular-nums">
                  {item.shopAppearances > 0
                    ? `${item.shopAppearances} day${item.shopAppearances === 1 ? "" : "s"}`
                    : "0 (Not sold)"}
                </p>
              </div>
              <div className="glass-card rounded-2xl p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Average Wait
                </p>
                <p className="mt-1 text-sm font-bold text-cyan-200 tabular-nums">
                  {item.averageWaitDays !== null
                    ? `${item.averageWaitDays} days`
                    : "—"}
                </p>
              </div>
            </section>

            {/* Extra Metadata */}
            {(item.introduction ||
              item.added ||
              item.longestWaitDays !== null ||
              item.showcaseVideo) ? (
              <section className="glass-card space-y-2.5 rounded-3xl p-4">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Cosmetic Info
                </h2>
                <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                  {item.introduction ? (
                    <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Introduced
                      </p>
                      <p className="mt-0.5 font-semibold text-slate-100">
                        {item.introduction}
                      </p>
                    </div>
                  ) : null}
                  {item.added ? (
                    <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Added to Files
                      </p>
                      <p className="mt-0.5 font-semibold text-slate-100 tabular-nums">
                        {formatShopDate(item.added)}
                      </p>
                    </div>
                  ) : null}
                  {item.longestWaitDays !== null ? (
                    <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Longest Wait
                      </p>
                      <p className="mt-0.5 font-semibold text-amber-300 tabular-nums">
                        {item.longestWaitDays} days
                      </p>
                    </div>
                  ) : null}
                </div>

                {item.showcaseVideo ? (
                  <a
                    href={`https://www.youtube.com/watch?v=${encodeURIComponent(item.showcaseVideo)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
                  >
                    <Video className="h-4 w-4" />
                    Watch Showcase Video
                    <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                  </a>
                ) : null}
              </section>
            ) : null}

            {/* Edit Styles / Variants */}
            {item.variants.length > 0 ? (
              <section className="glass-card space-y-3 rounded-3xl p-4">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Edit Styles &amp; Variants
                </h2>
                <div className="space-y-3">
                  {item.variants.map((variant) => (
                    <div key={`${variant.channel}-${variant.type}`}>
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-cyan-300/90">
                        {variant.type} ({variant.options.length})
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                        {variant.options.map((opt) => {
                          const active =
                            opt.image && selectedMedia?.url === opt.image;
                          return (
                            <button
                              key={`${variant.channel}-${opt.tag}-${opt.name}`}
                              type="button"
                              disabled={!opt.image}
                              onClick={() => {
                                if (opt.image) {
                                  setSelectedMedia({
                                    url: opt.image,
                                    label: `${variant.type}: ${opt.name}`,
                                  });
                                  window.scrollTo({ top: 0, behavior: "smooth" });
                                }
                              }}
                              className={`flex flex-col items-center gap-1.5 rounded-2xl border p-2 text-center transition ${
                                active
                                  ? "border-cyan-400 bg-cyan-400/15 ring-1 ring-cyan-400/40"
                                  : opt.image
                                    ? "border-white/10 bg-white/[0.03] hover:bg-white/10"
                                    : "cursor-default border-white/8 bg-white/[0.02] opacity-75"
                              }`}
                            >
                              {opt.image ? (
                                <img
                                  src={opt.image}
                                  alt={opt.name}
                                  loading="lazy"
                                  className="h-14 w-14 rounded-xl object-contain"
                                />
                              ) : (
                                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-white/5">
                                  <Sparkles className="h-5 w-5 text-slate-500" />
                                </div>
                              )}
                              <span className="line-clamp-2 text-[10px] font-semibold leading-tight text-slate-200">
                                {opt.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Live Shop Offers containing this item */}
            {item.shopOffers.length > 0 && !item.isBundle ? (
              <section className="glass-card space-y-2.5 rounded-3xl p-4">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Available in Today&apos;s Shop ({item.shopOffers.length})
                </h2>
                <div className="space-y-2">
                  {item.shopOffers.map((offer) => (
                    <Link
                      key={offer.offerId}
                      href={buildShopEntryHref(offer)}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 transition hover:border-cyan-400/40 hover:bg-white/[0.06]"
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0d1424]">
                        {offer.smallIconUrl || offer.imageUrl ? (
                          <img
                            src={offer.smallIconUrl || offer.imageUrl}
                            alt={offer.name}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <Package className="h-5 w-5 text-violet-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-white">
                          {offer.name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {offer.isBundle ? "Bundle" : "Standalone"} ·{" "}
                          {offer.sectionName}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 rounded-xl border border-amber-400/25 bg-amber-400/10 px-2.5 py-1">
                        <VBuckIcon className="h-3.5 w-3.5" />
                        <span className="text-xs font-bold text-amber-300 tabular-nums">
                          {formatPrice(offer.finalPrice)}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Included Bundle Contents */}
            {displayOffer && displayOffer.items.length > 0 && item.isBundle ? (
              <section className="glass-card space-y-2.5 rounded-3xl p-4">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Included in Bundle ({displayOffer.items.length})
                </h2>
                <div className="space-y-2">
                  {displayOffer.items.map((sub) => {
                    const subRarity = getRarityStyle(sub.rarity);
                    const subWatch = findWatch(watchlist, "item", sub.id, sub.name);
                    const subLastSeen = formatLastSeen({
                      lastSeen: sub.lastSeen,
                      previousShopDate: sub.previousShopDate,
                      shopAppearances: sub.shopAppearances,
                      inShopContext: true,
                    });
                    return (
                      <div
                        key={sub.id}
                        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 transition hover:border-cyan-400/35"
                      >
                        <Link
                          href={buildItemHref({ id: sub.id, name: sub.name })}
                          className="flex min-w-0 flex-1 items-center gap-3"
                        >
                          <div
                            className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${subRarity.gradientBgClass}`}
                          >
                            {sub.iconUrl || sub.featuredUrl ? (
                              <img
                                src={sub.iconUrl || sub.featuredUrl}
                                alt={sub.name}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <Sparkles className="h-5 w-5 text-slate-500" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-white">
                              {sub.name}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {sub.type} · {subRarity.label}
                            </p>
                            <p
                              className={`mt-0.5 flex items-center gap-1 truncate text-[10px] tabular-nums ${getLastSeenToneClass(subLastSeen.tone)}`}
                            >
                              <Clock className="h-2.5 w-2.5 shrink-0 opacity-80" />
                              <span className="truncate">
                                {subLastSeen.shortText}
                              </span>
                            </p>
                          </div>
                        </Link>
                        <button
                          type="button"
                          disabled={busyKey === `sub-${sub.id}`}
                          onClick={() =>
                            subWatch
                              ? void handleRemoveWatch(
                                  `sub-${sub.id}`,
                                  subWatch.id,
                                  sub.name,
                                )
                              : void handleAddWatch(`sub-${sub.id}`, {
                                  targetType: "item",
                                  targetId: sub.id,
                                  name: sub.name,
                                  itemType: sub.type,
                                  set: sub.set,
                                  iconUrl: sub.iconUrl || sub.featuredUrl,
                                  matchScope: "both",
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
              </section>
            ) : null}

            {/* Shop History Timeline */}
            {item.shopHistoryRuns.length > 0 ? (
              <section className="glass-card space-y-3 rounded-3xl p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Shop History ({item.shopHistoryRuns.length} rotation
                    {item.shopHistoryRuns.length === 1 ? "" : "s"})
                  </h2>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {item.shopAppearances} total days
                  </span>
                </div>

                <div className="space-y-1.5">
                  {visibleRuns.map((run, idx) => {
                    const prevRun = item.shopHistoryRuns[idx + 1];
                    const waitGap = prevRun
                      ? daysBetweenUtcDates(prevRun.endDate, run.startDate)
                      : null;
                    return (
                      <div
                        key={`${run.startDate}-${run.endDate}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-100 tabular-nums">
                            {formatRunDateRange(run.startDate, run.endDate)}
                          </span>
                          <span className="rounded bg-white/10 px-1.5 py-px text-[10px] font-medium text-slate-300 tabular-nums">
                            {run.days}d
                          </span>
                        </div>
                        {waitGap !== null ? (
                          <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                            {waitGap}d after previous
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-cyan-300">
                            First appearance
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {item.shopHistoryRuns.length > 8 ? (
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((s) => !s)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                  >
                    {showAllHistory ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        Show fewer
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Show all {item.shopHistoryRuns.length} rotations
                      </>
                    )}
                  </button>
                ) : null}
              </section>
            ) : null}

            {/* More in this Set */}
            {item.sameSetItems.length > 0 && item.set ? (
              <section className="glass-card space-y-3 rounded-3xl p-4">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  More in the {item.set} Set ({item.sameSetItems.length})
                </h2>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {item.sameSetItems.map((other) => {
                    const otherRarity = getRarityStyle(other.rarity);
                    const otherLastSeen = formatLastSeen({
                      lastSeen: other.lastSeen,
                      shopAppearances: other.shopAppearances,
                    });
                    return (
                      <Link
                        key={other.id}
                        href={buildItemHref({ id: other.id, name: other.name })}
                        className={`group flex flex-col overflow-hidden rounded-2xl border border-white/8 bg-[#111827]/80 transition hover:bg-[#161f33] ${otherRarity.borderHoverClass}`}
                      >
                        <div className={`h-1 w-full ${otherRarity.barClass}`} />
                        <div
                          className={`flex aspect-square items-center justify-center overflow-hidden bg-gradient-to-br p-2 ${otherRarity.gradientBgClass}`}
                        >
                          {other.iconUrl || other.featuredUrl ? (
                            <img
                              src={other.iconUrl || other.featuredUrl}
                              alt={other.name}
                              loading="lazy"
                              className="h-full w-full object-contain transition group-hover:scale-105"
                            />
                          ) : (
                            <Sparkles className="h-6 w-6 text-slate-500" />
                          )}
                        </div>
                        <div className="p-2">
                          <p className="truncate text-xs font-bold text-slate-100">
                            {other.name}
                          </p>
                          <p className="truncate text-[10px] text-slate-400">
                            {other.type}
                          </p>
                          <p
                            className={`mt-0.5 truncate text-[9px] tabular-nums ${getLastSeenToneClass(otherLastSeen.tone)}`}
                          >
                            {otherLastSeen.shortText}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
