import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sendPushToAll } from "@/lib/push";
import type { AlertHistoryEntry, PushPayload } from "@/lib/types";

export async function POST() {
  try {
    const db = getDb();
    const nowIso = new Date().toISOString();
    const rotationDate = nowIso.slice(0, 10);

    const payload: PushPayload = {
      title: "FN Shop Watch Test",
      body: "iOS Web Push is working! Tap to open today's shop.",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      tag: `fn-test-${Date.now()}`,
      data: {
        url: "/?tab=shop",
        rotationDate,
        kind: "test",
      },
    };

    const { delivered, failed, expiredRemoved } = await sendPushToAll(
      payload,
      db,
    );

    const historyEntry: AlertHistoryEntry = {
      id: crypto.randomUUID(),
      rotationDate,
      shopHash: "test",
      kind: "test",
      watchlistItemId: null,
      offerId: null,
      itemName: "Test Push Notification",
      price: null,
      iconUrl: null,
      isBundle: false,
      matchKind: "test",
      sentAt: nowIso,
      deliveryCount: delivered,
      failedCount: failed,
      status: delivered > 0 ? "test" : failed > 0 ? "failed" : "no_devices",
      message: payload.body,
    };

    await db.appendAlertHistory([historyEntry]);

    return NextResponse.json({
      sent: true,
      delivered,
      failed,
      expiredRemoved,
      historyEntry,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send test push";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
