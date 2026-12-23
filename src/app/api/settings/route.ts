import { connection, NextRequest, NextResponse } from "next/server";
import { getDb, getStorageBackendName } from "@/lib/db";
import { getPublicVapidKey, isVapidConfigured } from "@/lib/push";
import type {
  DeliveryMode,
  NotificationSettings,
  NotifyFrequency,
} from "@/lib/types";

const VALID_FREQUENCIES = new Set<NotifyFrequency>([
  "once_per_return",
  "every_day",
]);
const VALID_DELIVERY_MODES = new Set<DeliveryMode>(["digest", "individual"]);
const TIME_RE = /^\d{2}:\d{2}$/;

export async function GET() {
  await connection();
  try {
    const db = getDb();
    const settings = await db.getSettings();
    return NextResponse.json({
      settings,
      storageBackend: getStorageBackendName(),
      vapidConfigured: isVapidConfigured(),
      vapidPublicKey: getPublicVapidKey(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Partial<NotificationSettings> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 },
      );
    }

    const patch: Partial<NotificationSettings> = {};

    if (body.notifyFrequency !== undefined) {
      if (!VALID_FREQUENCIES.has(body.notifyFrequency)) {
        return NextResponse.json(
          { error: "Invalid notifyFrequency." },
          { status: 400 },
        );
      }
      patch.notifyFrequency = body.notifyFrequency;
    }

    if (body.deliveryMode !== undefined) {
      if (!VALID_DELIVERY_MODES.has(body.deliveryMode)) {
        return NextResponse.json(
          { error: "Invalid deliveryMode." },
          { status: 400 },
        );
      }
      patch.deliveryMode = body.deliveryMode;
    }

    if (body.sendDailySummaryIfNoMatches !== undefined) {
      patch.sendDailySummaryIfNoMatches = Boolean(
        body.sendDailySummaryIfNoMatches,
      );
    }

    if (body.quietHoursEnabled !== undefined) {
      patch.quietHoursEnabled = Boolean(body.quietHoursEnabled);
    }

    if (body.quietHoursStart !== undefined) {
      if (!TIME_RE.test(body.quietHoursStart)) {
        return NextResponse.json(
          { error: "quietHoursStart must be HH:mm." },
          { status: 400 },
        );
      }
      patch.quietHoursStart = body.quietHoursStart;
    }

    if (body.quietHoursEnd !== undefined) {
      if (!TIME_RE.test(body.quietHoursEnd)) {
        return NextResponse.json(
          { error: "quietHoursEnd must be HH:mm." },
          { status: 400 },
        );
      }
      patch.quietHoursEnd = body.quietHoursEnd;
    }

    if (body.preferredDeliveryTime !== undefined) {
      if (body.preferredDeliveryTime === null || body.preferredDeliveryTime === "") {
        patch.preferredDeliveryTime = null;
      } else if (!TIME_RE.test(body.preferredDeliveryTime)) {
        return NextResponse.json(
          { error: "preferredDeliveryTime must be HH:mm or null." },
          { status: 400 },
        );
      } else {
        patch.preferredDeliveryTime = body.preferredDeliveryTime;
      }
    }

    if (body.timezone !== undefined && typeof body.timezone === "string") {
      patch.timezone = body.timezone.trim() || "UTC";
    }

    const db = getDb();
    const settings = await db.updateSettings(patch);
    return NextResponse.json({ settings });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
