import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { formatVBucks } from "@/lib/alerts/engine";
import { getDb } from "@/lib/db";
import { fetchShopSnapshot } from "@/lib/fortnite/shop";
import { sendPushToAll } from "@/lib/push";
import type { AlertHistoryEntry, PushPayload, ShopItemEntry } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Partial<{
      offerId: string;
      itemName: string;
      price: number;
      isBundle: boolean;
    }>;

    const db = getDb();
    const nowIso = new Date().toISOString();

    let chosenOfferId = body?.offerId?.trim() || "";
    let chosenName = body?.itemName?.trim() || "";
    let chosenPrice =
      typeof body?.price === "number" && Number.isFinite(body.price)
        ? Math.round(body.price)
        : 0;
    let chosenIsBundle = Boolean(body?.isBundle);
    let chosenIconUrl: string | null = null;
    let chosenImageUrl: string | undefined;
    let chosenType: ShopItemEntry["type"] | undefined;
    let rotationDate = nowIso.slice(0, 10);
    let shopHash = "simulated";

    // Try to pick a real entry from today's shop when no custom name is forced
    if (!chosenName || chosenOfferId) {
      const snapshot = await fetchShopSnapshot({ db }).catch(() => null);
      if (snapshot && snapshot.entries.length > 0) {
        rotationDate = snapshot.rotationDate;
        shopHash = snapshot.hash;
        const found = chosenOfferId
          ? snapshot.entries.find((e) => e.offerId === chosenOfferId)
          : snapshot.entries.find((e) => !e.isBundle && e.imageUrl) ??
            snapshot.entries[0];

        if (found) {
          chosenOfferId = found.offerId;
          if (!chosenName) chosenName = found.name;
          if (typeof body?.price !== "number") chosenPrice = found.finalPrice;
          if (body?.isBundle === undefined) chosenIsBundle = found.isBundle;
          chosenIconUrl = found.smallIconUrl || found.imageUrl || null;
          chosenImageUrl = found.imageUrl;
          chosenType = found.type;
        }
      }
    }

    if (!chosenOfferId) {
      chosenOfferId = `sim-${Date.now()}`;
    }
    if (!chosenName) {
      chosenName = "Simulated Shop Item";
    }
    if (!chosenPrice) {
      chosenPrice = 1200;
    }

    const bundleSuffix = chosenIsBundle ? " (Bundle)" : "";
    const payload: PushPayload = {
      title: `[Simulated] ${chosenName}${bundleSuffix}`,
      body: `${chosenName} is in today's shop for ${formatVBucks(chosenPrice)}. Tap to view.`,
      icon: chosenIconUrl || "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      image: chosenImageUrl,
      tag: `fn-sim-${Date.now()}`,
      data: {
        url: `/?tab=shop&offer=${encodeURIComponent(chosenOfferId)}`,
        offerId: chosenOfferId,
        rotationDate,
        kind: "simulated",
      },
    };

    const { delivered, failed, expiredRemoved } = await sendPushToAll(
      payload,
      db,
    );

    const historyEntry: AlertHistoryEntry = {
      id: crypto.randomUUID(),
      rotationDate,
      shopHash,
      kind: "simulated",
      watchlistItemId: null,
      offerId: chosenOfferId,
      itemName: chosenName,
      itemType: chosenType,
      price: chosenPrice,
      iconUrl: chosenIconUrl,
      isBundle: chosenIsBundle,
      matchKind: "simulated",
      sentAt: nowIso,
      deliveryCount: delivered,
      failedCount: failed,
      status: delivered > 0 ? "simulated" : failed > 0 ? "failed" : "no_devices",
      message: payload.body,
    };

    await db.appendAlertHistory([historyEntry]);

    return NextResponse.json({
      simulated: true,
      itemName: chosenName,
      offerId: chosenOfferId,
      price: chosenPrice,
      delivered,
      failed,
      expiredRemoved,
      historyEntry,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to simulate shop match";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
