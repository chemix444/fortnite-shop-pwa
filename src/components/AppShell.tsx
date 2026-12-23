"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bell,
  History,
  Settings,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type CheckShopResult,
  type NotificationSettings,
  type ShopItemEntry,
  type ShopSnapshot,
  type StorageBackendName,
  type WatchlistItem,
} from "@/lib/types";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { IosInstallBanner } from "./IosInstallBanner";
import { ItemDetailModal, type AddWatchPayload } from "./ItemDetailModal";
import { ShopTab } from "./ShopTab";
import { WatchlistTab } from "./WatchlistTab";
import { HistoryTab } from "./HistoryTab";
import { SettingsTab } from "./SettingsTab";
import { ToastStack, type ToastItem, type ToastTone } from "./Toast";

type TabKey = "shop" | "watchlist" | "history" | "settings";

function normalizeTab(value: string | null): TabKey {
  if (value === "watchlist" || value === "history" || value === "settings") {
    return value;
  }
  return "shop";
}

function updateUrlQuery(tab: TabKey, offerId: string | null) {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  params.set("tab", tab);
  if (offerId && tab === "shop") {
    params.set("offer", offerId);
  } else {
    params.delete("offer");
  }
  const next = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState(null, "", next);
}

export function AppShell() {
  const searchParams = useSearchParams();
  const push = usePushNotifications();

  const [activeTab, setActiveTab] = useState<TabKey>(() =>
    normalizeTab(searchParams.get("tab"))
  );
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(() =>
    searchParams.get("offer")
  );
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const [shop, setShop] = useState<ShopSnapshot | null>(null);
  const [shopLoading, setShopLoading] = useState(true);
  const [shopError, setShopError] = useState<string | null>(null);
  const [checkingShop, setCheckingShop] = useState(false);

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [settings, setSettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [storageBackend, setStorageBackend] =
    useState<StorageBackendName | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [historyRefreshSignal, setHistoryRefreshSignal] = useState(0);
  const [catalogJump, setCatalogJump] = useState<{
    id: number;
    rarity: string;
    type?: string;
  } | null>(null);
  const catalogJumpCounter = useRef(0);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastCounter = useRef(0);

  const notify = useCallback(
    (tone: ToastTone, title: string, description?: string) => {
      toastCounter.current += 1;
      const id = `toast-${toastCounter.current}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const fetchShop = useCallback(async (force = false) => {
    setShopLoading(true);
    setShopError(null);
    try {
      const qs = force ? "?refresh=1" : "";
      const res = await fetch(`/api/shop${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Failed to load shop (${res.status})`);
      const data = (await res.json()) as ShopSnapshot & { watchlistIds?: string[] };
      setShop(data);
    } catch (err) {
      setShopError(
        err instanceof Error ? err.message : "Could not load Item Shop."
      );
    } finally {
      setShopLoading(false);
    }
  }, []);

  const selectedEntry = useMemo(() => {
    if (!selectedOfferId || !shop) return null;
    const targetLower = selectedOfferId.toLowerCase();
    return (
      shop.entries.find(
        (e) => e.offerId === selectedOfferId || e.offerId.toLowerCase() === targetLower
      ) ?? null
    );
  }, [selectedOfferId, shop]);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/shop", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Failed to load shop (${res.status})`);
        return (await res.json()) as ShopSnapshot & { watchlistIds?: string[] };
      })
      .then((data) => {
        if (!cancelled) {
          setShop(data);
          setShopError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setShopError(
            err instanceof Error ? err.message : "Could not load Item Shop."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setShopLoading(false);
      });

    fetch("/api/watchlist", { cache: "no-store" })
      .then(async (res) => (res.ok ? ((await res.json()) as { items: WatchlistItem[] }) : null))
      .then((data) => {
        if (!cancelled && data) {
          setWatchlist(Array.isArray(data.items) ? data.items : []);
        }
      })
      .catch(() => {
        // silent retry on user action
      });

    fetch("/api/settings", { cache: "no-store" })
      .then(async (res) =>
        res.ok
          ? ((await res.json()) as {
              settings: NotificationSettings;
              storageBackend: StorageBackendName;
            })
          : null
      )
      .then((data) => {
        if (!cancelled && data) {
          if (data.settings) setSettings(data.settings);
          if (data.storageBackend) setStorageBackend(data.storageBackend);
        }
      })
      .catch(() => {
        // ignore initial settings load error
      })
      .finally(() => {
        if (!cancelled) setSettingsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Handle service worker push notification clicks while app is open
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const handleSwMessage = (event: MessageEvent) => {
      const msg = event.data as
        | { type?: string; url?: string; data?: { offerId?: string; url?: string } }
        | undefined;
      if (!msg || msg.type !== "NOTIFICATION_NAVIGATE") return;
      const targetHref = msg.url || msg.data?.url || "/";
      try {
        const parsed = new URL(targetHref, window.location.origin);
        const tab = normalizeTab(parsed.searchParams.get("tab"));
        const offer = parsed.searchParams.get("offer") || msg.data?.offerId || null;
        if (offer) {
          setActiveTab("shop");
          setSelectedOfferId(offer);
          updateUrlQuery("shop", offer);
        } else {
          setActiveTab(tab);
          setSelectedOfferId(null);
          updateUrlQuery(tab, null);
        }
      } catch {
        setActiveTab("shop");
      }
    };

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, []);

  const switchTab = useCallback((tab: TabKey) => {
    setActiveTab(tab);
    setCatalogJump(null);
    if (tab !== "shop") {
      setSelectedOfferId(null);
      updateUrlQuery(tab, null);
    } else {
      updateUrlQuery("shop", null);
    }
  }, []);

  const handleSelectRarity = useCallback((rarity: string, itemType?: string) => {
    setSelectedOfferId(null);
    setActiveTab("watchlist");
    updateUrlQuery("watchlist", null);
    catalogJumpCounter.current += 1;
    setCatalogJump({
      id: catalogJumpCounter.current,
      rarity,
      type: itemType,
    });
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const openEntry = useCallback((entry: ShopItemEntry) => {
    setSelectedOfferId(entry.offerId);
    updateUrlQuery("shop", entry.offerId);
  }, []);

  const closeEntry = useCallback(() => {
    setSelectedOfferId(null);
    updateUrlQuery(activeTab, null);
  }, [activeTab]);

  const handleOpenOfferById = useCallback((offerId: string) => {
    setActiveTab("shop");
    setSelectedOfferId(offerId);
    updateUrlQuery("shop", offerId);
  }, []);

  const handleAddWatch = useCallback(
    async (payload: AddWatchPayload) => {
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
          throw new Error(data.error || `Failed to watch (${res.status})`);
        }
        setWatchlist((prev) => {
          const without = prev.filter((w) => w.id !== data.item!.id);
          return [data.item!, ...without];
        });
        notify("success", `Watching ${data.item.name}`, `Type: ${data.item.targetType}`);
      } catch (err) {
        notify(
          "error",
          "Could not add to watchlist",
          err instanceof Error ? err.message : undefined
        );
      }
    },
    [notify]
  );

  const handleUpdateWatch = useCallback(
    async (
      id: string,
      patch: Partial<Pick<WatchlistItem, "matchScope" | "maxPrice" | "enabled">>
    ) => {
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
        setWatchlist((prev) =>
          prev.map((w) => (w.id === id ? data.item! : w))
        );
        notify("success", "Watchlist rule updated", data.item.name);
      } catch (err) {
        notify(
          "error",
          "Could not update watch rule",
          err instanceof Error ? err.message : undefined
        );
      }
    },
    [notify]
  );

  const handleRemoveWatch = useCallback(
    async (id: string) => {
      const target = watchlist.find((w) => w.id === id);
      try {
        const res = await fetch(`/api/watchlist/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error(`Delete failed (${res.status})`);
        setWatchlist((prev) => prev.filter((w) => w.id !== id));
        notify(
          "info",
          target ? `Removed ${target.name}` : "Removed from watchlist"
        );
      } catch (err) {
        notify(
          "error",
          "Could not remove item",
          err instanceof Error ? err.message : undefined
        );
      }
    },
    [notify, watchlist]
  );

  const handleCheckShop = useCallback(async () => {
    setCheckingShop(true);
    try {
      const res = await fetch("/api/shop/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRefresh: true }),
      });
      const data = (await res.json().catch(() => ({}))) as CheckShopResult & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Check failed (${res.status})`);
      }
      setHistoryRefreshSignal((s) => s + 1);
      await fetchShop(false);
      const summary =
        data.matchedCount > 0
          ? `${data.matchedCount} match${data.matchedCount === 1 ? "" : "es"} found · ${data.newNotificationsSent} sent${
              data.queuedForQuietHours > 0
                ? `, ${data.queuedForQuietHours} queued`
                : ""
            }`
          : `Checked ${data.totalShopEntries} items — no new watchlist matches.`;
      notify("success", "Shop check complete", summary);
    } catch (err) {
      notify(
        "error",
        "Shop check failed",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setCheckingShop(false);
    }
  }, [fetchShop, notify]);

  const handleSaveSettings = useCallback(
    async (patch: Partial<NotificationSettings>) => {
      try {
        const res = await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const data = (await res.json().catch(() => ({}))) as {
          settings?: NotificationSettings;
          error?: string;
        };
        if (!res.ok || !data.settings) {
          throw new Error(data.error || `Save failed (${res.status})`);
        }
        setSettings(data.settings);
        notify("success", "Notification rules saved");
        return true;
      } catch (err) {
        notify(
          "error",
          "Could not save rules",
          err instanceof Error ? err.message : undefined
        );
        return false;
      }
    },
    [notify]
  );

  const navItems = useMemo(
    () => [
      { key: "shop" as TabKey, label: "Shop", icon: ShoppingBag },
      {
        key: "watchlist" as TabKey,
        label: "Watchlist",
        icon: Bell,
        badge: watchlist.length > 0 ? watchlist.length : undefined,
      },
      { key: "history" as TabKey, label: "History", icon: History },
      { key: "settings" as TabKey, label: "Settings", icon: Settings },
    ],
    [watchlist.length]
  );

  return (
    <div className="min-h-dvh flex flex-col">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {/* Top frosted header */}
      <header className="glass-bar safe-top sticky top-0 z-40 border-b">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-violet-500 shadow-lg shadow-cyan-500/20">
              <Sparkles className="h-4 w-4 text-slate-950" />
            </div>
            <div className="leading-tight">
              <h1 className="text-sm font-extrabold tracking-tight text-white">
                FN Shop Watch
              </h1>
              <p className="text-[10px] font-medium uppercase tracking-wider text-cyan-300/80">
                {activeTab === "shop"
                  ? "Daily Item Shop"
                  : activeTab === "watchlist"
                  ? "Cosmetic Watchlist"
                  : activeTab === "history"
                  ? "Alert History"
                  : "Push & Rules"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => switchTab("settings")}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              push.isSubscribed
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                : push.needsResubscribe
                ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                : "border-white/12 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                push.isSubscribed
                  ? "bg-emerald-400"
                  : push.needsResubscribe
                  ? "bg-amber-400"
                  : "bg-slate-400"
              }`}
            />
            {push.isSubscribed
              ? "Alerts On"
              : push.needsResubscribe
              ? "Re-enable"
              : "Alerts Off"}
          </button>
        </div>
      </header>

      {/* Main scrollable content */}
      <main className="pb-nav-safe mx-auto w-full max-w-5xl flex-1 px-3 pt-4 sm:px-4">
        {push.isIOS && !push.isStandalone && !bannerDismissed && activeTab !== "settings" ? (
          <div className="mb-4">
            <IosInstallBanner
              compact
              onDismiss={() => setBannerDismissed(true)}
            />
          </div>
        ) : null}

        {activeTab === "shop" ? (
          <ShopTab
            shop={shop}
            loading={shopLoading}
            error={shopError}
            checking={checkingShop}
            watchlist={watchlist}
            onRefresh={fetchShop}
            onCheckShop={handleCheckShop}
            onSelectEntry={openEntry}
            onAddWatch={handleAddWatch}
            onRemoveWatch={handleRemoveWatch}
          />
        ) : null}

        {activeTab === "watchlist" ? (
          <WatchlistTab
            key={catalogJump?.id ?? 0}
            watchlist={watchlist}
            shop={shop}
            catalogJump={catalogJump}
            onAddWatch={handleAddWatch}
            onUpdateWatch={handleUpdateWatch}
            onRemoveWatch={handleRemoveWatch}
          />
        ) : null}

        {activeTab === "history" ? (
          <HistoryTab
            refreshSignal={historyRefreshSignal}
            onOpenOffer={handleOpenOfferById}
            onNotify={notify}
          />
        ) : null}

        {activeTab === "settings" ? (
          <SettingsTab
            push={push}
            settings={settings}
            storageBackend={storageBackend}
            loadingSettings={settingsLoading}
            onSaveSettings={handleSaveSettings}
            onNotify={notify}
            onHistoryChanged={() => setHistoryRefreshSignal((s) => s + 1)}
          />
        ) : null}
      </main>

      {/* Fixed frosted-glass bottom tab bar */}
      <nav
        aria-label="Primary navigation"
        className="glass-bar safe-bottom fixed inset-x-0 bottom-0 z-40 border-t"
      >
        <div className="mx-auto grid h-16 max-w-lg grid-cols-4 items-center px-2">
          {navItems.map(({ key, label, icon: Icon, badge }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => switchTab(key)}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-2xl py-1.5 transition active:scale-95 ${
                  active ? "text-cyan-300" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`h-5 w-5 transition ${
                      active ? "stroke-[2.3]" : "stroke-[1.8]"
                    }`}
                  />
                  {badge !== undefined ? (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-cyan-400 px-1 text-[9px] font-extrabold text-slate-950 tabular-nums">
                      {badge > 99 ? "99+" : badge}
                    </span>
                  ) : null}
                </div>
                <span className="text-[10px] font-semibold tracking-tight">
                  {label}
                </span>
                {active ? (
                  <span className="absolute bottom-0 h-0.5 w-6 rounded-full bg-cyan-400" />
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Item detail sheet / modal */}
      <ItemDetailModal
        entry={selectedEntry}
        watchlist={watchlist}
        onClose={closeEntry}
        onAddWatch={handleAddWatch}
        onRemoveWatch={handleRemoveWatch}
        onSelectRarity={handleSelectRarity}
      />
    </div>
  );
}
