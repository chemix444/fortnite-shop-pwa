"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AlertHistoryEntry, PushSubscriptionRecord } from "@/lib/types";

export type PushPermissionState =
  | "default"
  | "granted"
  | "denied"
  | "unsupported";

export interface UsePushNotificationsResult {
  isIOS: boolean;
  isStandalone: boolean;
  isSupported: boolean;
  permission: PushPermissionState;
  isSubscribed: boolean;
  needsResubscribe: boolean;
  currentEndpoint: string | null;
  subscriptions: PushSubscriptionRecord[];
  vapidConfigured: boolean;
  vapidPublicKey: string | null;
  loading: boolean;
  actionPending: boolean;
  error: string | null;
  statusMessage: string | null;
  enablePush: (deviceLabel?: string) => Promise<{ ok: boolean; message: string }>;
  disablePush: () => Promise<{ ok: boolean; message: string }>;
  removeDevice: (id: string) => Promise<{ ok: boolean; message: string }>;
  sendTestPush: () => Promise<{
    ok: boolean;
    message: string;
    delivered?: number;
    historyEntry?: AlertHistoryEntry;
  }>;
  simulateMatch: (options?: {
    offerId?: string;
    itemName?: string;
    price?: number;
    isBundle?: boolean;
  }) => Promise<{ ok: boolean; message: string }>;
  refreshPushStatus: () => Promise<void>;
  clearMessages: () => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectIOS(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isAppleMobile = /iPad|iPhone|iPod/.test(ua);
  const isIPadOSDesktop =
    window.navigator.platform === "MacIntel" &&
    window.navigator.maxTouchPoints > 1;
  return isAppleMobile || isIPadOSDesktop;
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

function defaultDeviceLabel(): string {
  if (typeof window === "undefined") return "My Device";
  const ua = window.navigator.userAgent || "";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android Device";
  if (/Macintosh|Mac OS X/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows PC";
  return "Browser Device";
}

function extractSubscriptionKeys(sub: PushSubscription): {
  endpoint: string;
  p256dh: string;
  auth: string;
} {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh ?? "";
  const auth = json.keys?.auth ?? "";
  if (!sub.endpoint || !p256dh || !auth) {
    throw new Error("Browser returned an incomplete push subscription.");
  }
  return { endpoint: sub.endpoint, p256dh, auth };
}

export function usePushNotifications(): UsePushNotificationsResult {
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [permission, setPermission] = useState<PushPermissionState>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [needsResubscribe, setNeedsResubscribe] = useState(false);
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionRecord[]>([]);
  const [vapidConfigured, setVapidConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionPending, setActionPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const clearMessages = useCallback(() => {
    setError(null);
    setStatusMessage(null);
  }, []);

  const ensureServiceWorker = useCallback(async () => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return null;
    }
    if (swRegistrationRef.current) {
      return swRegistrationRef.current;
    }
    const existing = await navigator.serviceWorker.getRegistration("/");
    if (existing) {
      swRegistrationRef.current = existing;
      return existing;
    }
    const registered = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
    });
    swRegistrationRef.current = registered;
    return registered;
  }, []);

  const refreshPushStatus = useCallback(async () => {
    if (typeof window === "undefined") return;

    const ios = detectIOS();
    const standalone = detectStandalone();
    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    setIsIOS(ios);
    setIsStandalone(standalone);
    setIsSupported(supported);
    setPermission(supported ? Notification.permission : "unsupported");

    try {
      const res = await fetch("/api/push/subscribe", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to fetch push status (${res.status})`);
      }
      const data = (await res.json()) as {
        subscriptions: PushSubscriptionRecord[];
        vapidConfigured: boolean;
        vapidPublicKey: string | null;
      };
      const serverSubs = Array.isArray(data.subscriptions)
        ? data.subscriptions
        : [];
      setSubscriptions(serverSubs);
      setVapidConfigured(Boolean(data.vapidConfigured));
      setVapidPublicKey(data.vapidPublicKey ?? null);

      if (supported) {
        const reg = await ensureServiceWorker();
        const readyReg = reg ?? (await navigator.serviceWorker.ready.catch(() => null));
        const localSub = await readyReg?.pushManager.getSubscription();
        const endpoint = localSub?.endpoint ?? null;
        setCurrentEndpoint(endpoint);

        if (endpoint) {
          const matchingServerSub = serverSubs.find(
            (s) => s.endpoint === endpoint
          );
          if (matchingServerSub && matchingServerSub.status === "active") {
            setIsSubscribed(true);
            setNeedsResubscribe(false);
          } else {
            // Browser has a local subscription that is missing or expired/errored on the server
            setIsSubscribed(false);
            setNeedsResubscribe(true);
          }
        } else {
          setIsSubscribed(false);
          setNeedsResubscribe(false);
        }
      } else {
        setCurrentEndpoint(null);
        setIsSubscribed(false);
        setNeedsResubscribe(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not check push status."
      );
    } finally {
      setLoading(false);
    }
  }, [ensureServiceWorker]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const init = async () => {
      // Register service worker quietly on mount — NEVER request Notification permission here.
      if ("serviceWorker" in navigator) {
        try {
          const reg = await navigator.serviceWorker.register("/sw.js", {
            scope: "/",
          });
          swRegistrationRef.current = reg;
        } catch {
          // Handled when refresh or enable runs
        }
      }

      if (cancelled) return;
      const ios = detectIOS();
      const standalone = detectStandalone();
      const supported =
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window;

      try {
        const res = await fetch("/api/push/subscribe", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Failed to fetch push status (${res.status})`);
        }
        const data = (await res.json()) as {
          subscriptions: PushSubscriptionRecord[];
          vapidConfigured: boolean;
          vapidPublicKey: string | null;
        };
        if (cancelled) return;

        const serverSubs = Array.isArray(data.subscriptions)
          ? data.subscriptions
          : [];
        setIsIOS(ios);
        setIsStandalone(standalone);
        setIsSupported(supported);
        setPermission(supported ? Notification.permission : "unsupported");
        setSubscriptions(serverSubs);
        setVapidConfigured(Boolean(data.vapidConfigured));
        setVapidPublicKey(data.vapidPublicKey ?? null);

        if (supported) {
          const reg = await ensureServiceWorker();
          const readyReg =
            reg ?? (await navigator.serviceWorker.ready.catch(() => null));
          const localSub = await readyReg?.pushManager.getSubscription();
          if (cancelled) return;
          const endpoint = localSub?.endpoint ?? null;
          setCurrentEndpoint(endpoint);
          if (endpoint) {
            const matchingServerSub = serverSubs.find(
              (s) => s.endpoint === endpoint
            );
            if (matchingServerSub && matchingServerSub.status === "active") {
              setIsSubscribed(true);
              setNeedsResubscribe(false);
            } else {
              setIsSubscribed(false);
              setNeedsResubscribe(true);
            }
          } else {
            setIsSubscribed(false);
            setNeedsResubscribe(false);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setIsIOS(ios);
          setIsStandalone(standalone);
          setIsSupported(supported);
          setPermission(supported ? Notification.permission : "unsupported");
          setError(
            err instanceof Error ? err.message : "Could not check push status."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [ensureServiceWorker]);

  const enablePush = useCallback(
    async (deviceLabel?: string): Promise<{ ok: boolean; message: string }> => {
      clearMessages();
      if (typeof window === "undefined") {
        return { ok: false, message: "Browser environment unavailable." };
      }
      if (!isSupported) {
        const msg =
          isIOS && !isStandalone
            ? "Add this app to your iPhone Home Screen first to enable Web Push alerts."
            : "Web Push notifications are not supported in this browser.";
        setError(msg);
        return { ok: false, message: msg };
      }
      if (!vapidConfigured || !vapidPublicKey) {
        const msg =
          "Push server keys (VAPID) are not configured yet on this deployment.";
        setError(msg);
        return { ok: false, message: msg };
      }

      setActionPending(true);
      try {
        // Explicit user gesture triggers iOS/browser permission prompt
        let currentPermission = Notification.permission;
        if (currentPermission !== "granted") {
          currentPermission = await Notification.requestPermission();
        }
        setPermission(currentPermission);

        if (currentPermission !== "granted") {
          const msg =
            currentPermission === "denied"
              ? "Notifications are blocked. Allow them in browser/iOS Settings for FN Shop Watch."
              : "Notification permission was dismissed.";
          setError(msg);
          return { ok: false, message: msg };
        }

        await ensureServiceWorker();
        const readyReg = await navigator.serviceWorker.ready;
        swRegistrationRef.current = readyReg;

        let sub = await readyReg.pushManager.getSubscription();
        // If server lost/expired the old subscription, recreate it cleanly
        if (sub && needsResubscribe) {
          await sub.unsubscribe().catch(() => {});
          sub = null;
        }
        if (!sub) {
          sub = await readyReg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          });
        }

        const keys = extractSubscriptionKeys(sub);
        const label = deviceLabel?.trim() || defaultDeviceLabel();

        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: keys.endpoint,
            keys: { p256dh: keys.p256dh, auth: keys.auth },
            deviceLabel: label,
            userAgent: navigator.userAgent,
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          subscription?: PushSubscriptionRecord;
        };

        if (!res.ok) {
          throw new Error(payload.error || `Subscription failed (${res.status})`);
        }

        const msg = `Push alerts enabled for ${label}.`;
        setStatusMessage(msg);
        await refreshPushStatus();
        return { ok: true, message: msg };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to enable push notifications.";
        setError(msg);
        return { ok: false, message: msg };
      } finally {
        setActionPending(false);
      }
    },
    [
      clearMessages,
      ensureServiceWorker,
      isIOS,
      isStandalone,
      isSupported,
      needsResubscribe,
      refreshPushStatus,
      vapidConfigured,
      vapidPublicKey,
    ]
  );

  const disablePush = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    clearMessages();
    setActionPending(true);
    try {
      const reg =
        swRegistrationRef.current ??
        (typeof navigator !== "undefined" && "serviceWorker" in navigator
          ? await navigator.serviceWorker.getRegistration("/")
          : null);
      const localSub = await reg?.pushManager.getSubscription();
      const endpointToRemove = localSub?.endpoint ?? currentEndpoint;

      if (localSub) {
        await localSub.unsubscribe().catch(() => {});
      }

      if (endpointToRemove) {
        const match = subscriptions.find((s) => s.endpoint === endpointToRemove);
        if (match) {
          await fetch(`/api/push/subscribe?id=${encodeURIComponent(match.id)}`, {
            method: "DELETE",
          });
        }
      }

      const msg = "Push notifications disabled on this device.";
      setStatusMessage(msg);
      await refreshPushStatus();
      return { ok: true, message: msg };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not disable push notifications.";
      setError(msg);
      return { ok: false, message: msg };
    } finally {
      setActionPending(false);
    }
  }, [clearMessages, currentEndpoint, refreshPushStatus, subscriptions]);

  const removeDevice = useCallback(
    async (id: string): Promise<{ ok: boolean; message: string }> => {
      clearMessages();
      setActionPending(true);
      try {
        const target = subscriptions.find((s) => s.id === id);
        const res = await fetch(
          `/api/push/subscribe?id=${encodeURIComponent(id)}`,
          { method: "DELETE" }
        );
        if (!res.ok) {
          throw new Error(`Failed to remove device (${res.status})`);
        }
        if (target && target.endpoint === currentEndpoint) {
          const reg = await navigator.serviceWorker?.getRegistration("/");
          const localSub = await reg?.pushManager.getSubscription();
          if (localSub && localSub.endpoint === currentEndpoint) {
            await localSub.unsubscribe().catch(() => {});
          }
        }
        const msg = `Removed ${target?.deviceLabel || "device"}.`;
        setStatusMessage(msg);
        await refreshPushStatus();
        return { ok: true, message: msg };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Could not remove device.";
        setError(msg);
        return { ok: false, message: msg };
      } finally {
        setActionPending(false);
      }
    },
    [clearMessages, currentEndpoint, refreshPushStatus, subscriptions]
  );

  const sendTestPush = useCallback(async () => {
    clearMessages();
    setActionPending(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        sent?: boolean;
        delivered?: number;
        failed?: number;
        expiredRemoved?: number;
        historyEntry?: AlertHistoryEntry;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Test notification failed (${res.status})`);
      }
      if (data.expiredRemoved && data.expiredRemoved > 0) {
        await refreshPushStatus();
      }
      if (data.delivered && data.delivered > 0) {
        const msg = `Test alert delivered to ${data.delivered} device${data.delivered === 1 ? "" : "s"}.`;
        setStatusMessage(msg);
        return {
          ok: true,
          message: msg,
          delivered: data.delivered,
          historyEntry: data.historyEntry,
        };
      }
      const msg =
        data.failed && data.failed > 0
          ? `Test alert failed on ${data.failed} device${data.failed === 1 ? "" : "s"}. Try re-enabling push.`
          : "No active push devices registered yet.";
      setError(msg);
      return {
        ok: false,
        message: msg,
        delivered: data.delivered ?? 0,
        historyEntry: data.historyEntry,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to send test alert.";
      setError(msg);
      return { ok: false, message: msg };
    } finally {
      setActionPending(false);
    }
  }, [clearMessages, refreshPushStatus]);

  const simulateMatch = useCallback(
    async (options?: {
      offerId?: string;
      itemName?: string;
      price?: number;
      isBundle?: boolean;
    }): Promise<{ ok: boolean; message: string }> => {
      clearMessages();
      setActionPending(true);
      try {
        const res = await fetch("/api/shop/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options ?? {}),
        });
        const data = (await res.json().catch(() => ({}))) as {
          simulated?: boolean;
          itemName?: string;
          price?: number;
          delivered?: number;
          failed?: number;
          expiredRemoved?: number;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Simulation failed (${res.status})`);
        }
        if (data.expiredRemoved && data.expiredRemoved > 0) {
          await refreshPushStatus();
        }
        const msg =
          data.delivered && data.delivered > 0
            ? `Simulated "${data.itemName ?? "Shop Item"}" alert sent to ${data.delivered} device${data.delivered === 1 ? "" : "s"}.`
            : `Simulation logged for "${data.itemName ?? "Shop Item"}" (no active devices received it).`;
        setStatusMessage(msg);
        return { ok: true, message: msg };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to simulate shop match.";
        setError(msg);
        return { ok: false, message: msg };
      } finally {
        setActionPending(false);
      }
    },
    [clearMessages, refreshPushStatus]
  );

  return {
    isIOS,
    isStandalone,
    isSupported,
    permission,
    isSubscribed,
    needsResubscribe,
    currentEndpoint,
    subscriptions,
    vapidConfigured,
    vapidPublicKey,
    loading,
    actionPending,
    error,
    statusMessage,
    enablePush,
    disablePush,
    removeDevice,
    sendTestPush,
    simulateMatch,
    refreshPushStatus,
    clearMessages,
  };
}
