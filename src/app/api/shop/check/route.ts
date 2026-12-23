import { NextRequest, NextResponse } from "next/server";
import { runShopCheck } from "@/lib/alerts/engine";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Partial<{
      forceRefresh: boolean;
      ignoreQuietHours: boolean;
    }>;

    const result = await runShopCheck({
      forceRefresh: Boolean(body?.forceRefresh),
      ignoreQuietHours: Boolean(body?.ignoreQuietHours),
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run shop check";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
