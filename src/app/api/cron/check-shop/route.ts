import crypto from "node:crypto";
import { connection, NextRequest, NextResponse } from "next/server";
import { runShopCheck } from "@/lib/alerts/engine";

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return false;
  }
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (authHeader.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(authHeader),
    Buffer.from(expected),
  );
}

async function handleCron(request: NextRequest) {
  await connection();
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runShopCheck({ forceRefresh: true });
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Scheduled shop check failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}

export async function POST(request: NextRequest) {
  return handleCron(request);
}
