import React from "react";

export interface RarityStyle {
  label: string;
  barClass: string;
  badgeClass: string;
  borderHoverClass: string;
  glowClass: string;
  gradientBgClass: string;
}

const DEFAULT_STYLE: RarityStyle = {
  label: "Common",
  barClass: "bg-slate-400",
  badgeClass: "bg-slate-500/20 text-slate-200 border-slate-400/30",
  borderHoverClass: "hover:border-slate-400/40",
  glowClass: "from-slate-500/20 to-transparent",
  gradientBgClass: "from-slate-800/80 via-slate-900/90 to-[#0e1422]",
};

export function getRarityStyle(rarity?: string | null): RarityStyle {
  const raw = (rarity ?? "").trim();
  const key = raw.toLowerCase();

  if (key.includes("legendary")) {
    return {
      label: raw || "Legendary",
      barClass: "bg-gradient-to-r from-amber-400 via-orange-500 to-amber-300",
      badgeClass: "bg-orange-500/20 text-amber-300 border-orange-400/40",
      borderHoverClass: "hover:border-orange-400/50",
      glowClass: "from-orange-500/30 to-transparent",
      gradientBgClass: "from-orange-950/60 via-[#1b1520] to-[#0e1422]",
    };
  }
  if (key.includes("epic")) {
    return {
      label: raw || "Epic",
      barClass: "bg-gradient-to-r from-fuchsia-500 via-purple-500 to-violet-400",
      badgeClass: "bg-purple-500/20 text-purple-200 border-purple-400/40",
      borderHoverClass: "hover:border-purple-400/50",
      glowClass: "from-purple-500/30 to-transparent",
      gradientBgClass: "from-purple-950/60 via-[#171329] to-[#0e1422]",
    };
  }
  if (key.includes("rare") && !key.includes("dark")) {
    return {
      label: raw || "Rare",
      barClass: "bg-gradient-to-r from-sky-400 via-blue-500 to-cyan-400",
      badgeClass: "bg-sky-500/20 text-sky-200 border-sky-400/40",
      borderHoverClass: "hover:border-sky-400/50",
      glowClass: "from-sky-500/30 to-transparent",
      gradientBgClass: "from-sky-950/60 via-[#111c2f] to-[#0e1422]",
    };
  }
  if (key.includes("uncommon")) {
    return {
      label: raw || "Uncommon",
      barClass: "bg-gradient-to-r from-emerald-400 via-green-500 to-lime-400",
      badgeClass: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
      borderHoverClass: "hover:border-emerald-400/50",
      glowClass: "from-emerald-500/30 to-transparent",
      gradientBgClass: "from-emerald-950/60 via-[#102022] to-[#0e1422]",
    };
  }
  if (key.includes("icon")) {
    return {
      label: raw || "Icon Series",
      barClass: "bg-gradient-to-r from-cyan-300 via-teal-400 to-cyan-500",
      badgeClass: "bg-cyan-500/20 text-cyan-200 border-cyan-300/45",
      borderHoverClass: "hover:border-cyan-300/55",
      glowClass: "from-cyan-400/35 to-transparent",
      gradientBgClass: "from-cyan-950/65 via-[#0f1f2b] to-[#0e1422]",
    };
  }
  if (key.includes("marvel")) {
    return {
      label: raw || "Marvel Series",
      barClass: "bg-gradient-to-r from-red-600 via-rose-500 to-red-400",
      badgeClass: "bg-red-500/25 text-rose-200 border-red-400/45",
      borderHoverClass: "hover:border-red-400/55",
      glowClass: "from-red-500/30 to-transparent",
      gradientBgClass: "from-red-950/70 via-[#22121a] to-[#0e1422]",
    };
  }
  if (key.includes("star wars")) {
    return {
      label: raw || "Star Wars Series",
      barClass: "bg-gradient-to-r from-indigo-400 via-blue-600 to-red-500",
      badgeClass: "bg-indigo-500/25 text-indigo-200 border-indigo-400/45",
      borderHoverClass: "hover:border-indigo-400/55",
      glowClass: "from-indigo-500/30 to-transparent",
      gradientBgClass: "from-indigo-950/70 via-[#15172b] to-[#0e1422]",
    };
  }
  if (key.includes("gaming")) {
    return {
      label: raw || "Gaming Legends",
      barClass: "bg-gradient-to-r from-violet-400 via-indigo-500 to-fuchsia-500",
      badgeClass: "bg-violet-500/25 text-violet-200 border-violet-400/45",
      borderHoverClass: "hover:border-violet-400/55",
      glowClass: "from-violet-500/35 to-transparent",
      gradientBgClass: "from-violet-950/70 via-[#181330] to-[#0e1422]",
    };
  }
  if (key.includes("dc")) {
    return {
      label: raw || "DC Series",
      barClass: "bg-gradient-to-r from-blue-600 via-blue-400 to-sky-300",
      badgeClass: "bg-blue-600/25 text-blue-200 border-blue-400/45",
      borderHoverClass: "hover:border-blue-400/55",
      glowClass: "from-blue-500/30 to-transparent",
      gradientBgClass: "from-blue-950/70 via-[#101a32] to-[#0e1422]",
    };
  }
  if (key.includes("shadow")) {
    return {
      label: raw || "Shadow Series",
      barClass: "bg-gradient-to-r from-zinc-500 via-slate-300 to-zinc-600",
      badgeClass: "bg-zinc-600/30 text-zinc-200 border-zinc-400/40",
      borderHoverClass: "hover:border-zinc-300/45",
      glowClass: "from-zinc-400/20 to-transparent",
      gradientBgClass: "from-zinc-900/90 via-[#141722] to-[#0b0e17]",
    };
  }
  if (key.includes("slurp")) {
    return {
      label: raw || "Slurp Series",
      barClass: "bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500",
      badgeClass: "bg-cyan-400/20 text-cyan-200 border-cyan-300/45",
      borderHoverClass: "hover:border-cyan-300/55",
      glowClass: "from-cyan-400/35 to-transparent",
      gradientBgClass: "from-cyan-900/60 via-[#0e2032] to-[#0e1422]",
    };
  }
  if (key.includes("frozen")) {
    return {
      label: raw || "Frozen Series",
      barClass: "bg-gradient-to-r from-sky-200 via-cyan-200 to-blue-300",
      badgeClass: "bg-sky-300/20 text-sky-100 border-sky-200/40",
      borderHoverClass: "hover:border-sky-200/50",
      glowClass: "from-sky-200/30 to-transparent",
      gradientBgClass: "from-sky-900/55 via-[#132032] to-[#0e1422]",
    };
  }
  if (key.includes("lava")) {
    return {
      label: raw || "Lava Series",
      barClass: "bg-gradient-to-r from-amber-500 via-orange-600 to-red-600",
      badgeClass: "bg-orange-600/25 text-orange-200 border-orange-500/45",
      borderHoverClass: "hover:border-orange-400/55",
      glowClass: "from-orange-500/35 to-transparent",
      gradientBgClass: "from-orange-950/70 via-[#241315] to-[#0e1422]",
    };
  }
  if (key.includes("dark")) {
    return {
      label: raw || "Dark Series",
      barClass: "bg-gradient-to-r from-fuchsia-500 via-pink-500 to-purple-600",
      badgeClass: "bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/45",
      borderHoverClass: "hover:border-fuchsia-400/55",
      glowClass: "from-fuchsia-500/30 to-transparent",
      gradientBgClass: "from-fuchsia-950/65 via-[#1c1028] to-[#0e1422]",
    };
  }
  if (key.includes("crew")) {
    return {
      label: raw || "Crew Series",
      barClass: "bg-gradient-to-r from-emerald-400 via-teal-400 to-indigo-400",
      badgeClass: "bg-teal-500/20 text-teal-200 border-teal-400/45",
      borderHoverClass: "hover:border-teal-400/55",
      glowClass: "from-teal-500/30 to-transparent",
      gradientBgClass: "from-teal-950/65 via-[#121a2d] to-[#0e1422]",
    };
  }
  if (key.includes("golden")) {
    return {
      label: raw || "Golden Series",
      barClass: "bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500",
      badgeClass: "bg-yellow-500/20 text-yellow-200 border-yellow-400/50",
      borderHoverClass: "hover:border-yellow-400/60",
      glowClass: "from-yellow-400/35 to-transparent",
      gradientBgClass: "from-yellow-950/65 via-[#211a10] to-[#0e1422]",
    };
  }
  if (key.includes("bundle")) {
    return {
      label: raw || "Bundle",
      barClass: "bg-gradient-to-r from-violet-400 via-purple-500 to-cyan-400",
      badgeClass: "bg-violet-500/25 text-violet-200 border-violet-400/45",
      borderHoverClass: "hover:border-violet-400/55",
      glowClass: "from-violet-500/30 to-transparent",
      gradientBgClass: "from-violet-950/65 via-[#151830] to-[#0e1422]",
    };
  }

  return {
    ...DEFAULT_STYLE,
    label: raw || "Standard",
  };
}

export function VBuckIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="10.5" fill="#facc15" fillOpacity="0.18" stroke="#facc15" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="7.2" fill="#facc15" />
      <path
        d="M8.6 8.3L12 16.3L15.4 8.3H13.4L12 12L10.6 8.3H8.6Z"
        fill="#0b1020"
      />
    </svg>
  );
}

export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || Number.isNaN(price)) return "—";
  return price.toLocaleString("en-US");
}

export function formatCountdownToUtcMidnight(nowMs: number = Date.now()): {
  hours: string;
  minutes: string;
  seconds: string;
  formatted: string;
} {
  const now = new Date(nowMs);
  const nextMidnightUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  const diffSec = Math.max(0, Math.floor((nextMidnightUtc - nowMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  const hours = String(h).padStart(2, "0");
  const minutes = String(m).padStart(2, "0");
  const seconds = String(s).padStart(2, "0");
  return {
    hours,
    minutes,
    seconds,
    formatted: `${hours}h ${minutes}m ${seconds}s`,
  };
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffMs = Date.now() - date.getTime();
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  if (absSec < 45) return diffMs >= 0 ? "Just now" : "Soon";
  const absMin = Math.floor(absSec / 60);
  if (absMin < 60) return diffMs >= 0 ? `${absMin}m ago` : `in ${absMin}m`;
  const absHr = Math.floor(absMin / 60);
  if (absHr < 24) return diffMs >= 0 ? `${absHr}h ago` : `in ${absHr}h`;
  const absDay = Math.floor(absHr / 24);
  if (absDay < 14) return diffMs >= 0 ? `${absDay}d ago` : `in ${absDay}d`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatShopDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return "—";
  const raw = isoOrDate.includes("T") ? isoOrDate : `${isoOrDate}T00:00:00Z`;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export type LastSeenTone = "live" | "new" | "recent" | "rare" | "never";

export function getDaysSinceUtcDate(
  isoOrDate: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!isoOrDate) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(isoOrDate.trim());
  if (!match) return null;
  const targetMs = Date.parse(`${match[1]}T00:00:00Z`);
  if (Number.isNaN(targetMs)) return null;
  const now = new Date(nowMs);
  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return Math.max(0, Math.round((todayUtcMs - targetMs) / 86_400_000));
}

export function formatLastSeen(opts: {
  lastSeen?: string | null;
  previousShopDate?: string | null;
  shopAppearances?: number;
  inShopContext?: boolean;
}): {
  shortText: string;
  fullText: string;
  tone: LastSeenTone;
} {
  const appearances = opts.shopAppearances ?? 0;
  const countSuffix = appearances > 0 ? ` (${appearances}×)` : "";

  if (opts.inShopContext) {
    if (opts.previousShopDate) {
      const days = getDaysSinceUtcDate(opts.previousShopDate);
      const dateText = formatShopDate(opts.previousShopDate);
      if (days === 1) {
        return {
          shortText: "Last: yesterday",
          fullText: `${dateText} · yesterday${countSuffix}`,
          tone: "recent",
        };
      }
      if (days !== null) {
        return {
          shortText: `Last: ${dateText} (${days}d)`,
          fullText: `${dateText} · ${days}d ago${countSuffix}`,
          tone: days >= 180 ? "rare" : "recent",
        };
      }
      return {
        shortText: `Last: ${dateText}`,
        fullText: `${dateText}${countSuffix}`,
        tone: "recent",
      };
    }

    if (appearances > 0) {
      return {
        shortText: "First time in shop",
        fullText: "First time in shop",
        tone: "new",
      };
    }

    return {
      shortText: "No shop history",
      fullText: "No prior shop history",
      tone: "never",
    };
  }

  // Catalog / Set / Watchlist context
  if (!opts.lastSeen) {
    return {
      shortText: "Never in shop",
      fullText: "Never in shop",
      tone: "never",
    };
  }

  const days = getDaysSinceUtcDate(opts.lastSeen);
  const dateText = formatShopDate(opts.lastSeen);

  if (days !== null && days <= 0) {
    return {
      shortText: "In shop today",
      fullText: `In shop today${countSuffix}`,
      tone: "live",
    };
  }
  if (days === 1) {
    return {
      shortText: "Last seen yesterday",
      fullText: `Last seen yesterday${countSuffix}`,
      tone: "recent",
    };
  }
  if (days !== null) {
    return {
      shortText: `Last seen ${dateText} (${days}d)`,
      fullText: `Last seen ${dateText} · ${days}d ago${countSuffix}`,
      tone: days >= 180 ? "rare" : "recent",
    };
  }

  return {
    shortText: `Last seen ${dateText}`,
    fullText: `Last seen ${dateText}${countSuffix}`,
    tone: "recent",
  };
}

export function getLastSeenToneClass(tone: LastSeenTone): string {
  switch (tone) {
    case "live":
      return "text-emerald-300";
    case "new":
      return "text-cyan-300";
    case "rare":
      return "text-amber-300/95";
    case "recent":
      return "text-slate-400";
    case "never":
    default:
      return "text-slate-500";
  }
}
