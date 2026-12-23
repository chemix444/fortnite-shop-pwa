import { connection, NextResponse } from "next/server";
import { getDb, getStorageBackendName } from "@/lib/db";
import { isVapidConfigured } from "@/lib/push";

export async function GET() {
  await connection();
  const db = getDb();
  const rotationState = await db.getRotationState().catch(() => null);
  return NextResponse.json({
    ok: true,
    storageBackend: getStorageBackendName(),
    vapidConfigured: isVapidConfigured(),
    rotationDate: rotationState?.lastRotationDate ?? null,
  });
}
