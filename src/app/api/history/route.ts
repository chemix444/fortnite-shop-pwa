import { connection, NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { AlertHistoryKind } from "@/lib/types";

const VALID_KINDS = new Set<AlertHistoryKind>([
  "match",
  "daily_summary",
  "test",
  "simulated",
]);

export async function GET(request: NextRequest) {
  await connection();
  try {
    const kindParam = request.nextUrl.searchParams.get("kind")?.trim();
    const kind =
      kindParam && VALID_KINDS.has(kindParam as AlertHistoryKind)
        ? (kindParam as AlertHistoryKind)
        : undefined;

    const db = getDb();
    const entries = await db.getAlertHistory(kind);
    return NextResponse.json({ entries });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch alert history";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const db = getDb();
    await db.clearAlertHistory();
    return NextResponse.json({ cleared: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to clear alert history";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
