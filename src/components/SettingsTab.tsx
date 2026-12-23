"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Database,
  FlaskConical,
  Globe,
  Moon,
  Save,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
} from "lucide-react";
import type {
  DeliveryMode,
  NotificationSettings,
  NotifyFrequency,
  StorageBackendName,
} from "@/lib/types";
import type { UsePushNotificationsResult } from "@/hooks/usePushNotifications";
import { IosInstallBanner } from "./IosInstallBanner";
import { formatRelativeTime } from "./RarityUtils";

const CURATED_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Toronto",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Stockholm",
  "Europe/Warsaw",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Pacific/Auckland",
];

function backendLabel(backend: StorageBackendName | null): string {
  switch (backend) {
    case "vercel-blob":
      return "Vercel Blob";
    case "postgres":
      return "PostgreSQL";
    case "local-file":
      return "Local File";
    default:
      return "Loading...";
  }
}

export function SettingsTab({
  push,
  settings,
  storageBackend,
  loadingSettings,
  onSaveSettings,
  onNotify,
  onHistoryChanged,
}: {
  push: UsePushNotificationsResult;
  settings: NotificationSettings;
  storageBackend: StorageBackendName | null;
  loadingSettings: boolean;
  onSaveSettings: (patch: Partial<NotificationSettings>) => Promise<boolean>;
  onNotify: (tone: "success" | "error" | "info", title: string, desc?: string) => void;
  onHistoryChanged: () => void;
}) {
  const [deviceLabel, setDeviceLabel] = useState("");
  const [draftOverrides, setDraftOverrides] = useState<
    Partial<NotificationSettings>
  >({});
  const [savingRules, setSavingRules] = useState(false);

  const draft: NotificationSettings = useMemo(
    () => ({ ...settings, ...draftOverrides }),
    [settings, draftOverrides]
  );

  const updateDraft = (patch: Partial<NotificationSettings>) => {
    setDraftOverrides((prev) => ({ ...prev, ...patch }));
  };

  const timezoneOptions = useMemo(() => {
    const detected =
      typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : "UTC";
    const set = new Set<string>(CURATED_TIMEZONES);
    if (detected) set.add(detected);
    if (draft.timezone) set.add(draft.timezone);
    return Array.from(set).sort((a, b) => (a === "UTC" ? -1 : b === "UTC" ? 1 : a.localeCompare(b)));
  }, [draft.timezone]);

  const isDirty =
    draft.notifyFrequency !== settings.notifyFrequency ||
    draft.deliveryMode !== settings.deliveryMode ||
    draft.sendDailySummaryIfNoMatches !== settings.sendDailySummaryIfNoMatches ||
    draft.quietHoursEnabled !== settings.quietHoursEnabled ||
    draft.quietHoursStart !== settings.quietHoursStart ||
    draft.quietHoursEnd !== settings.quietHoursEnd ||
    draft.preferredDeliveryTime !== settings.preferredDeliveryTime ||
    draft.timezone !== settings.timezone;

  const statusPill = useMemo(() => {
    if (push.isSubscribed) {
      return {
        label: "Active",
        className: "border-emerald-400/35 bg-emerald-500/20 text-emerald-200",
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      };
    }
    if (push.needsResubscribe) {
      return {
        label: "Re-enable Required",
        className: "border-amber-400/40 bg-amber-500/20 text-amber-200",
        icon: <AlertTriangle className="h-3.5 w-3.5" />,
      };
    }
    if (push.isIOS && !push.isStandalone) {
      return {
        label: "Needs Install on Home Screen",
        className: "border-cyan-400/40 bg-cyan-500/20 text-cyan-200",
        icon: <Smartphone className="h-3.5 w-3.5" />,
      };
    }
    if (push.permission === "denied") {
      return {
        label: "Permission Denied",
        className: "border-rose-400/40 bg-rose-500/20 text-rose-200",
        icon: <ShieldAlert className="h-3.5 w-3.5" />,
      };
    }
    if (!push.isSupported) {
      return {
        label: "Unsupported Browser",
        className: "border-slate-400/35 bg-slate-500/20 text-slate-300",
        icon: <BellOff className="h-3.5 w-3.5" />,
      };
    }
    return {
      label: "Not Enabled",
      className: "border-slate-400/30 bg-slate-500/15 text-slate-300",
      icon: <Bell className="h-3.5 w-3.5" />,
    };
  }, [push]);

  const handleEnable = async () => {
    const res = await push.enablePush(deviceLabel);
    onNotify(res.ok ? "success" : "error", res.ok ? "Push enabled" : "Push error", res.message);
    if (res.ok) setDeviceLabel("");
  };

  const handleDisable = async () => {
    const res = await push.disablePush();
    onNotify(res.ok ? "info" : "error", res.ok ? "Push disabled" : "Error", res.message);
  };

  const handleTest = async () => {
    const res = await push.sendTestPush();
    onNotify(res.ok ? "success" : "error", res.ok ? "Test alert sent" : "Test alert", res.message);
    onHistoryChanged();
  };

  const handleSimulate = async () => {
    const res = await push.simulateMatch();
    onNotify(
      res.ok ? "success" : "error",
      res.ok ? "Shop match simulated" : "Simulation failed",
      res.message
    );
    onHistoryChanged();
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      const ok = await onSaveSettings({
        notifyFrequency: draft.notifyFrequency,
        deliveryMode: draft.deliveryMode,
        sendDailySummaryIfNoMatches: draft.sendDailySummaryIfNoMatches,
        quietHoursEnabled: draft.quietHoursEnabled,
        quietHoursStart: draft.quietHoursStart,
        quietHoursEnd: draft.quietHoursEnd,
        preferredDeliveryTime: draft.preferredDeliveryTime || null,
        timezone: draft.timezone,
      });
      if (ok) {
        setDraftOverrides({});
      }
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* iOS install guide when needed */}
      {push.isIOS && !push.isStandalone ? <IosInstallBanner /> : null}

      {/* Push Notifications card */}
      <section className="glass-card space-y-4 rounded-3xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Bell className="h-4 w-4 text-cyan-300" />
              Push Notifications
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Instant Web Push alerts to this device when watched items return.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusPill.className}`}
            >
              {statusPill.icon}
              {statusPill.label}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-medium text-slate-300">
            <Database className="h-3 w-3 text-cyan-300" />
            Storage: <strong className="text-white">{backendLabel(storageBackend)}</strong>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
              push.vapidConfigured
                ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                : "border-amber-400/30 bg-amber-500/10 text-amber-200"
            }`}
          >
            VAPID Keys: {push.vapidConfigured ? "Configured" : "Missing"}
          </span>
        </div>

        {push.needsResubscribe ? (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/12 p-3 text-xs leading-relaxed text-amber-100">
            This device&apos;s push subscription expired or was cleared on the server.
            Tap <strong>Re-enable Push Notifications</strong> below to restore alerts.
          </div>
        ) : null}

        {push.error ? (
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 p-3 text-xs text-rose-200">
            {push.error}
          </div>
        ) : null}

        {push.statusMessage && !push.error ? (
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/12 p-3 text-xs text-emerald-200">
            {push.statusMessage}
          </div>
        ) : null}

        {!push.isSubscribed ? (
          <div className="space-y-2.5">
            <input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="Optional device label (e.g. Kyle's iPhone)"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleEnable()}
              disabled={push.actionPending || push.loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-300 active:scale-[0.98] disabled:opacity-60"
            >
              <Bell className="h-4 w-4" />
              {push.actionPending
                ? "Enabling..."
                : push.needsResubscribe
                ? "Re-enable Push Notifications"
                : "Enable Push Notifications"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleDisable()}
            disabled={push.actionPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/25 active:scale-[0.98] disabled:opacity-60"
          >
            <BellOff className="h-4 w-4" />
            {push.actionPending ? "Updating..." : "Disable on This Device"}
          </button>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={push.actionPending}
            className="flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-white/10 active:scale-[0.98] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5 text-cyan-300" />
            Send Test Notification
          </button>
          <button
            type="button"
            onClick={() => void handleSimulate()}
            disabled={push.actionPending}
            className="flex items-center justify-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/15 px-3 py-2.5 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/25 active:scale-[0.98] disabled:opacity-50"
          >
            <FlaskConical className="h-3.5 w-3.5 text-violet-300" />
            Simulate Shop Match
          </button>
        </div>

        {/* Registered devices list */}
        <div className="border-t border-white/8 pt-3">
          <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Registered Devices ({push.subscriptions.length})
          </h3>
          {push.subscriptions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No devices subscribed yet. Enable push above on your iPhone or desktop browser.
            </p>
          ) : (
            <div className="space-y-2">
              {push.subscriptions.map((sub) => {
                const isThisDevice = sub.endpoint === push.currentEndpoint;
                return (
                  <div
                    key={sub.id}
                    className="flex items-center gap-3 rounded-xl border border-white/8 bg-black/25 p-2.5"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/5 text-cyan-300">
                      <Smartphone className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-bold text-slate-100">
                          {sub.deviceLabel || "Subscribed Device"}
                        </p>
                        {isThisDevice ? (
                          <span className="rounded bg-cyan-400/20 px-1.5 py-px text-[9px] font-bold uppercase text-cyan-200">
                            This device
                          </span>
                        ) : null}
                        <span
                          className={`rounded px-1.5 py-px text-[9px] font-bold uppercase ${
                            sub.status === "active"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                        >
                          {sub.status}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-slate-400">
                        Last sent: {formatRelativeTime(sub.lastSuccessAt)}
                        {sub.lastError ? ` · Error: ${sub.lastError}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void push.removeDevice(sub.id)}
                      disabled={push.actionPending}
                      aria-label={`Remove ${sub.deviceLabel || "device"}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-400/20 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Notification Rules Form */}
      <form
        onSubmit={(e) => void handleSaveRules(e)}
        className="glass-card space-y-4 rounded-3xl p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">Notification Rules</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Control alert frequency, batching, quiet hours, and timezone.
            </p>
          </div>
          {loadingSettings ? (
            <span className="text-[11px] text-slate-400">Loading...</span>
          ) : null}
        </div>

        {/* Match frequency */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">
            Match Frequency
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(
              [
                {
                  value: "once_per_return" as NotifyFrequency,
                  title: "Once per return",
                  desc: "Alert only when an item comes back into the shop.",
                },
                {
                  value: "every_day" as NotifyFrequency,
                  title: "Every day in shop",
                  desc: "Remind me each rotation while it stays available.",
                },
              ] as const
            ).map((opt) => {
              const active = draft.notifyFrequency === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateDraft({ notifyFrequency: opt.value })}
                  className={`rounded-2xl border p-3 text-left transition ${
                    active
                      ? "border-cyan-300/60 bg-cyan-400/15"
                      : "border-white/10 bg-black/20 hover:bg-white/[0.04]"
                  }`}
                >
                  <p className="text-xs font-bold text-white">{opt.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Delivery mode */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">
            Delivery Mode
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(
              [
                {
                  value: "digest" as DeliveryMode,
                  title: "Digest (grouped)",
                  desc: "One combined notification per shop rotation.",
                },
                {
                  value: "individual" as DeliveryMode,
                  title: "Individual",
                  desc: "Separate notification for every matched item.",
                },
              ] as const
            ).map((opt) => {
              const active = draft.deliveryMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateDraft({ deliveryMode: opt.value })}
                  className={`rounded-2xl border p-3 text-left transition ${
                    active
                      ? "border-cyan-300/60 bg-cyan-400/15"
                      : "border-white/10 bg-black/20 hover:bg-white/[0.04]"
                  }`}
                >
                  <p className="text-xs font-bold text-white">{opt.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Daily summary toggle */}
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 px-3.5 py-3">
          <div>
            <p className="text-xs font-bold text-slate-100">
              Send daily summary even if no watchlist matches
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Get a quiet confirmation that the shop check ran.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.sendDailySummaryIfNoMatches}
            onChange={(e) =>
              updateDraft({ sendDailySummaryIfNoMatches: e.target.checked })
            }
            className="h-5 w-5 accent-cyan-400"
          />
        </label>

        {/* Quiet hours */}
        <div className="space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3.5">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Moon className="h-4 w-4 text-violet-300" />
              <div>
                <p className="text-xs font-bold text-slate-100">Quiet Hours</p>
                <p className="text-[11px] text-slate-400">
                  Queue alerts overnight and deliver when quiet hours end.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.quietHoursEnabled}
              onChange={(e) =>
                updateDraft({ quietHoursEnabled: e.target.checked })
              }
              className="h-5 w-5 accent-violet-400"
            />
          </label>

          {draft.quietHoursEnabled ? (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-400">
                  Start
                </span>
                <input
                  type="time"
                  value={draft.quietHoursStart}
                  onChange={(e) =>
                    updateDraft({ quietHoursStart: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-slate-100 focus:border-violet-400/50 focus:outline-none tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-400">
                  End
                </span>
                <input
                  type="time"
                  value={draft.quietHoursEnd}
                  onChange={(e) =>
                    updateDraft({ quietHoursEnd: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-slate-100 focus:border-violet-400/50 focus:outline-none tabular-nums"
                />
              </label>
            </div>
          ) : null}
        </div>

        {/* Preferred delivery time + Timezone */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">
              Preferred Delivery Time
            </label>
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={draft.preferredDeliveryTime ?? ""}
                onChange={(e) =>
                  updateDraft({
                    preferredDeliveryTime: e.target.value || null,
                  })
                }
                className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-100 focus:border-cyan-400/50 focus:outline-none tabular-nums"
              />
              {draft.preferredDeliveryTime ? (
                <button
                  type="button"
                  onClick={() => updateDraft({ preferredDeliveryTime: null })}
                  className="rounded-xl border border-white/12 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <label className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Globe className="h-3.5 w-3.5 text-cyan-300" />
              Timezone
            </span>
            <select
              value={draft.timezone}
              onChange={(e) => updateDraft({ timezone: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400/50 focus:outline-none"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="submit"
          disabled={savingRules || !isDirty}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition active:scale-[0.98] disabled:cursor-not-allowed ${
            isDirty
              ? "bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/20 hover:bg-cyan-300"
              : "border border-white/10 bg-white/5 text-slate-400"
          }`}
        >
          <Save className="h-4 w-4" />
          {savingRules
            ? "Saving..."
            : isDirty
            ? "Save Notification Rules"
            : "All Rules Saved"}
        </button>
      </form>
    </div>
  );
}
