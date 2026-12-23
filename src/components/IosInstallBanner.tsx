"use client";

import React from "react";
import { BellRing, PlusSquare, Share, Smartphone, X } from "lucide-react";

export function IosInstallBanner({
  compact = false,
  onDismiss,
}: {
  compact?: boolean;
  onDismiss?: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/12 via-[#111a2c] to-violet-500/10 p-4 shadow-lg">
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="absolute right-2.5 top-2.5 rounded-full p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
          aria-label="Dismiss install guide"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}

      <div className="flex items-start gap-3 pr-6">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-300/30">
          <Smartphone className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">
            Install FN Shop Watch for iOS Push Alerts
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
            iOS requires installing this app to your Home Screen before Web Push
            notifications can be enabled.
          </p>
        </div>
      </div>

      <div
        className={`mt-3 grid gap-2 ${
          compact ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1"
        }`}
      >
        <div className="flex items-center gap-2.5 rounded-xl border border-white/8 bg-black/25 px-3 py-2 text-xs text-slate-200">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-400/20 text-[11px] font-bold text-cyan-300">
            1
          </span>
          <Share className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span>Tap Share in Safari</span>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-white/8 bg-black/25 px-3 py-2 text-xs text-slate-200">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-400/20 text-[11px] font-bold text-cyan-300">
            2
          </span>
          <PlusSquare className="h-3.5 w-3.5 shrink-0 text-violet-300" />
          <span>Tap &ldquo;Add to Home Screen&rdquo;</span>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-white/8 bg-black/25 px-3 py-2 text-xs text-slate-200">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-400/20 text-[11px] font-bold text-cyan-300">
            3
          </span>
          <BellRing className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>Open from Home Screen to enable alerts</span>
        </div>
      </div>
    </div>
  );
}
