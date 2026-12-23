import { NextRequest, NextResponse } from "next/server";
import { getDb, type WatchlistItemPatch } from "@/lib/db";
import type { MatchScope } from "@/lib/types";

const VALID_MATCH_SCOPES = new Set<MatchScope>(["standalone", "bundle", "both"]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as Partial<{
      matchScope: MatchScope;
      maxPrice: number | null;
      enabled: boolean;
    }> | null;

    if (!body) {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 },
      );
    }

    const patch: WatchlistItemPatch = {};
    if (body.matchScope !== undefined) {
      if (!VALID_MATCH_SCOPES.has(body.matchScope)) {
        return NextResponse.json(
          { error: "Invalid matchScope. Expected standalone, bundle, or both." },
          { status: 400 },
        );
      }
      patch.matchScope = body.matchScope;
    }

    if (body.maxPrice !== undefined) {
      if (body.maxPrice === null) {
        patch.maxPrice = null;
      } else {
        const parsed = Number(body.maxPrice);
        if (!Number.isFinite(parsed) || parsed < 0) {
          return NextResponse.json(
            { error: "maxPrice must be a non-negative number or null." },
            { status: 400 },
          );
        }
        patch.maxPrice = Math.round(parsed);
      }
    }

    if (body.enabled !== undefined) {
      patch.enabled = Boolean(body.enabled);
    }

    const db = getDb();
    const updated = await db.updateWatchlistItem(id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Watchlist item not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ item: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update watchlist item";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    const deleted = await db.deleteWatchlistItem(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Watchlist item not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete watchlist item";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
