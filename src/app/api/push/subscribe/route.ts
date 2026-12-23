import crypto from "node:crypto";
import { connection, NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getPublicVapidKey, isVapidConfigured } from "@/lib/push";
import type { PushSubscriptionRecord } from "@/lib/types";

export async function GET() {
  await connection();
  try {
    const db = getDb();
    const subscriptions = await db.getPushSubscriptions();
    return NextResponse.json({
      subscriptions,
      vapidConfigured: isVapidConfigured(),
      vapidPublicKey: getPublicVapidKey(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch subscriptions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Partial<{
      endpoint: string;
      keys: {
        p256dh?: string;
        auth?: string;
      };
      deviceLabel?: string;
      userAgent?: string;
    }> | null;

    if (
      !body ||
      !body.endpoint?.trim() ||
      !body.keys?.p256dh?.trim() ||
      !body.keys?.auth?.trim()
    ) {
      return NextResponse.json(
        { error: "endpoint, keys.p256dh, and keys.auth are required." },
        { status: 400 },
      );
    }

    const record: PushSubscriptionRecord = {
      id: crypto.randomUUID(),
      endpoint: body.endpoint.trim(),
      p256dh: body.keys.p256dh.trim(),
      auth: body.keys.auth.trim(),
      deviceLabel: body.deviceLabel?.trim() || undefined,
      userAgent:
        body.userAgent?.trim() ||
        request.headers.get("user-agent") ||
        undefined,
      status: "active",
      createdAt: new Date().toISOString(),
      lastSuccessAt: null,
      lastError: null,
    };

    const db = getDb();
    const subscription = await db.upsertPushSubscription(record);
    return NextResponse.json({ subscription }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save subscription";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const idParam = request.nextUrl.searchParams.get("id")?.trim();
    const endpointParam = request.nextUrl.searchParams.get("endpoint")?.trim();

    let id = idParam;
    let endpoint = endpointParam;

    if (!id && !endpoint) {
      const body = (await request.json().catch(() => null)) as Partial<{
        id: string;
        endpoint: string;
      }> | null;
      id = body?.id?.trim();
      endpoint = body?.endpoint?.trim();
    }

    const target = id || endpoint;
    if (!target) {
      return NextResponse.json(
        { error: "id or endpoint is required." },
        { status: 400 },
      );
    }

    const db = getDb();
    await db.deletePushSubscription(target);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to remove subscription";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
