import { connection, NextRequest, NextResponse } from "next/server";
import { searchCatalog } from "@/lib/fortnite/cosmetics";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const { searchParams } = request.nextUrl;
    const q = searchParams.get("q") ?? undefined;
    const type = searchParams.get("type") ?? undefined;
    const rarity = searchParams.get("rarity") ?? undefined;
    const modeParam = searchParams.get("mode");
    const mode = modeParam === "sets" ? "sets" : "items";
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const offsetParam = searchParams.get("offset");
    const parsedOffset = offsetParam ? Number.parseInt(offsetParam, 10) : 0;
    const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;

    const result = await searchCatalog({
      q,
      type,
      rarity,
      mode,
      limit: Number.isFinite(limit) ? limit : 50,
      offset,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load cosmetics catalog";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
