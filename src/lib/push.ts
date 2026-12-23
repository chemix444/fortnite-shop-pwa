import { sendNotification } from "web-push";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { PushPayload } from "@/lib/types";

const DEFAULT_VAPID_SUBJECT = "mailto:alerts@fortnite-shop-watch.local";

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

function getVapidConfig(): VapidConfig | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) {
    return null;
  }
  const subject =
    process.env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;
  return { publicKey, privateKey, subject };
}

export function isVapidConfigured(): boolean {
  return getVapidConfig() !== null;
}

export function getPublicVapidKey(): string | null {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
}

export async function sendPushToAll(
  payload: PushPayload,
  db: DatabaseAdapter,
): Promise<{ delivered: number; failed: number; expiredRemoved: number }> {
  const vapid = getVapidConfig();
  if (!vapid) {
    return { delivered: 0, failed: 0, expiredRemoved: 0 };
  }

  const subscriptions = await db.getPushSubscriptions();
  const activeSubs = subscriptions.filter((sub) => sub.status !== "expired");
  if (activeSubs.length === 0) {
    return { delivered: 0, failed: 0, expiredRemoved: 0 };
  }

  const serialized = JSON.stringify(payload);
  let delivered = 0;
  let failed = 0;
  let expiredRemoved = 0;

  await Promise.all(
    activeSubs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serialized,
          {
            vapidDetails: vapid,
            TTL: 60 * 60 * 12,
            urgency: "normal",
          },
        );
        delivered += 1;
        await db.markSubscriptionStatus(
          sub.id,
          "active",
          null,
          new Date().toISOString(),
        );
      } catch (err) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : undefined;
        if (statusCode === 404 || statusCode === 410) {
          expiredRemoved += 1;
          await db.deletePushSubscription(sub.id);
        } else {
          failed += 1;
          const message =
            err instanceof Error ? err.message : String(err ?? "Push failed");
          await db.markSubscriptionStatus(sub.id, "error", message);
        }
      }
    }),
  );

  return { delivered, failed, expiredRemoved };
}
