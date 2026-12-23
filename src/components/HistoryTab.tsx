"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  Clock,
  FlaskConical,
  History,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AlertHistoryEntry,
  AlertHistoryKind,
  AlertHistoryStatus,
} from "@/lib/types";
import {
  VBuckIcon,
  formatPrice,
  formatRelativeTime,
  formatShopDate,
  formatShortDateTime,
} from "./RarityUtils";

const FILTERS: Array<{ value: "" | AlertHistoryKind; label: string }> = [
  { value: "", label: "All" },
  { value: "match", label: "Matches" },
  { value: "daily_summary", label: "Daily Summaries" },
  { value: "test", label: "Tests" },
];

const STATUS_BADGES: Record<
  AlertHistoryStatus,
  { label: string; className: string }
> = {
  sent: {
    label: "Sent",
    className: "border-emerald-400/35 bg-emerald-500/20 text-emerald-200",
  },
  queued: {
    label: "Queued",
    className: "border-amber-400/35 bg-amber-500/20 text-amber-200",
  },
  no_devices: {
    label: "No Devices",
    className: "border-slate-400/35 bg-slate-500/20 text-slate-300",
  },
  failed: {
    label: "Failed",
    className: "border-rose-400/35 bg-rose-500/20 text-rose-200",
  },
  simulated: {
    label: "Simulated",
    className: "border-violet-400/35 bg-violet-500/20 text-violet-200",
  },
  test: {
    label: "Test",
    className: "border-cyan-400/35 bg-cyan-500/20 text-cyan-200",
  },
};

export function HistoryTab({
  refreshSignal,
  onOpenOffer,
  onNotify,
}: {
  refreshSignal: number;
  onOpenOffer: (offerId: string) => void;
  onNotify: (tone: "success" | "error" | "info", title: string, desc?: string) => void;
}) {
  const [kind, setKind] = useState<"" | AlertHistoryKind>("");
  const [entries, setEntries] = useState<AlertHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = kind ? `?kind=${encodeURIComponent(kind)}` : "";
      const res = await fetch(`/api/history${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Failed to load history (${res.status})`);
      const data = (await res.json()) as { entries: AlertHistoryEntry[] };
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load history.");
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    let cancelled = false;
    const qs = kind ? `?kind=${encodeURIComponent(kind)}` : "";
    fetch(`/api/history${qs}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Failed to load history (${res.status})`);
        return (await res.json()) as { entries: AlertHistoryEntry[] };
      })
      .then((data) => {
        if (cancelled) return;
        setEntries(Array.isArray(data.entries) ? data.entries : []);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load history.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, refreshSignal]);

  const handleClear = async () => {
    setClearing(true);
    try {
      const res = await fetch("/api/history", { method: "DELETE" });
      if (!res.ok) throw new Error(`Failed to clear history (${res.status})`);
      setEntries([]);
      setConfirmClear(false);
      onNotify("success", "Alert history cleared");
    } catch (err) {
      onNotify(
        "error",
        "Could not clear history",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto pb-0.5">
          {FILTERS.map((f) => {
            const active = kind === f.value;
            return (
              <button
                key={f.label}
                type="button"
                onClick={() => setKind(f.value)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-cyan-300/60 bg-cyan-400 text-slate-950"
                    : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadHistory()}
            disabled={loading}
            aria-label="Refresh alert history"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>

          {entries.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/15 px-2 py-1">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClear()}
                  className="text-xs font-bold text-rose-200 hover:text-white disabled:opacity-50"
                >
                  {clearing ? "Clearing..." : "Confirm"}
                </button>
                <span className="text-rose-400/60">|</span>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-400/25 bg-rose-500/10 px-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="glass-card flex items-center gap-2 rounded-2xl p-4 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-shimmer h-20 rounded-2xl border border-white/5"
            />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="glass-card flex flex-col items-center gap-2.5 rounded-3xl p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 text-slate-400">
            <History className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-white">No alerts yet</h3>
          <p className="max-w-xs text-xs text-slate-400">
            Shop matches, daily summaries, and test push notifications will show
            up here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {entries.map((entry) => {
            const badge = STATUS_BADGES[entry.status] ?? STATUS_BADGES.sent;
            const clickable = Boolean(entry.offerId);
            return (
              <div
                key={entry.id}
                onClick={
                  clickable && entry.offerId
                    ? () => onOpenOffer(entry.offerId!)
                    : undefined
                }
                role={clickable ? "button" : undefined}
                tabIndex={clickable ? 0 : undefined}
                onKeyDown={
                  clickable && entry.offerId
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onOpenOffer(entry.offerId!);
                        }
                      }
                    : undefined
                }
                className={`glass-card flex items-start gap-3 rounded-2xl p-3 transition ${
                  clickable ? "cursor-pointer hover:border-cyan-400/35" : ""
                }`}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0d1424]">
                  {entry.iconUrl ? (
                    <img
                      src={entry.iconUrl}
                      alt={entry.itemName}
                      className="h-full w-full object-contain"
                    />
                  ) : entry.kind === "test" ? (
                    <Bell className="h-5 w-5 text-cyan-300" />
                  ) : entry.kind === "simulated" ? (
                    <FlaskConical className="h-5 w-5 text-violet-300" />
                  ) : (
                    <Sparkles className="h-5 w-5 text-amber-300" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white">
                        {entry.itemName}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <span
                          className={`rounded-md border px-1.5 py-px text-[9px] font-bold uppercase tracking-wider ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {entry.price !== null ? (
                          <span className="inline-flex items-center gap-0.5 font-semibold text-amber-300 tabular-nums">
                            <VBuckIcon className="h-3 w-3" />
                            {formatPrice(entry.price)}
                          </span>
                        ) : null}
                        <span className="tabular-nums">
                          Shop {formatShopDate(entry.rotationDate)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right text-[10px] text-slate-400 tabular-nums">
                      <p className="flex items-center justify-end gap-1 font-semibold text-slate-300">
                        <Clock className="h-2.5 w-2.5" />
                        {formatRelativeTime(entry.sentAt)}
                      </p>
                      <p>{formatShortDateTime(entry.sentAt)}</p>
                    </div>
                  </div>

                  {entry.message ? (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {entry.message}
                    </p>
                  ) : null}

                  <p className="mt-1 text-[10px] text-slate-500 tabular-nums">
                    Delivered: {entry.deliveryCount}
                    {entry.failedCount > 0 ? ` · Failed: ${entry.failedCount}` : ""}
                    {entry.matchKind ? ` · ${entry.matchKind}` : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
