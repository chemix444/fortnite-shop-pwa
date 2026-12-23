import crypto from "node:crypto";
import { connection, NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { MatchScope, WatchlistItem, WatchTargetType } from "@/lib/types";

const VALID_TARGET_TYPES = new Set<WatchTargetType>(["item", "set", "bundle"]);
const VALID_MATCH_SCOPES = new Set<MatchScope>(["standalone", "bundle", "both"]);

export async function GET() {
  await connection();
  try {
    const db = getDb();
    const items = await db.getWatchlist();
    return NextResponse.json({ items });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch watchlist";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Partial<{
      targetType: WatchTargetType;
      targetId: string;
      name: string;
      itemType?: string;
      set?: string;
      iconUrl?: string;
      matchScope?: MatchScope;
      maxPrice?: number | null;
      enabled?: boolean;
    }> | null;

    if (!body || !body.targetType || !body.targetId?.trim() || !body.name?.trim()) {
      return NextResponse.json(
        { error: "targetType, targetId, and name are required." },
        { status: 400 },
      );
    }

    if (!VALID_TARGET_TYPES.has(body.targetType)) {
      return NextResponse.json(
        { error: "Invalid targetType. Expected item, set, or bundle." },
        { status: 400 },
      );
    }

    const matchScope: MatchScope =
      body.matchScope && VALID_MATCH_SCOPES.has(body.matchScope)
        ? body.matchScope
        : "both";

    const maxPrice =
      body.maxPrice === null || body.maxPrice === undefined
        ? null
        : Number.isFinite(Number(body.maxPrice)) && Number(body.maxPrice) >= 0
          ? Math.round(Number(body.maxPrice))
          : null;

    const nowIso = new Date().toISOString();
    const newItem: WatchlistItem = {
      id: crypto.randomUUID(),
      targetType: body.targetType,
      targetId: body.targetId.trim(),
      name: body.name.trim(),
      itemType: body.itemType?.trim() || undefined,
      set: body.set?.trim() || undefined,
      iconUrl: body.iconUrl?.trim() || undefined,
      matchScope,
      maxPrice,
      enabled: body.enabled ?? true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const db = getDb();
    const item = await db.upsertWatchlistItem(newItem);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save watchlist item";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
