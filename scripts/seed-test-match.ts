import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runShopCheck } from "../src/lib/alerts/engine";
import { LocalFileAdapter } from "../src/lib/db/local";
import { fetchShopSnapshot } from "../src/lib/fortnite/shop";
import type { PushPayload } from "../src/lib/types";

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function runDirect() {
  const nameArg = getArg("--name");
  const priceArg = getArg("--price");
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "fn-seed-match-"));

  try {
    const db = new LocalFileAdapter(tempDir);
    const snapshot = await fetchShopSnapshot({ db });
    const sampleEntry = nameArg
      ? snapshot.entries.find((e) =>
          e.name.toLowerCase().includes(nameArg.toLowerCase()),
        ) ?? snapshot.entries[0]
      : snapshot.entries[0];

    if (!sampleEntry) {
      throw new Error("Live shop returned 0 entries.");
    }

    const firstItem = sampleEntry.items[0];
    const nowIso = new Date().toISOString();
    await db.upsertWatchlistItem({
      id: "seed-watch-1",
      targetType: sampleEntry.isBundle ? "bundle" : "item",
      targetId: sampleEntry.isBundle
        ? sampleEntry.offerId
        : firstItem?.id ?? sampleEntry.offerId,
      name: sampleEntry.isBundle
        ? sampleEntry.bundleName ?? sampleEntry.name
        : firstItem?.name ?? sampleEntry.name,
      itemType: sampleEntry.type,
      set: sampleEntry.set,
      iconUrl: sampleEntry.smallIconUrl ?? sampleEntry.imageUrl,
      matchScope: "both",
      maxPrice: priceArg ? Number(priceArg) : null,
      enabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const payloads: PushPayload[] = [];
    const result = await runShopCheck({
      db,
      shopSnapshot: snapshot,
      ignoreQuietHours: true,
      sendPush: async (payload) => {
        payloads.push(payload);
        return { delivered: 1, failed: 0, expiredRemoved: 0 };
      },
    });

    console.log("Direct offline check result:");
    console.log(JSON.stringify({ result, payloads }, null, 2));
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function runHttp() {
  const baseUrl = (getArg("--url") ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const name = getArg("--name");
  const priceRaw = getArg("--price");
  const body: Record<string, unknown> = {};
  if (name) body.itemName = name;
  if (priceRaw && Number.isFinite(Number(priceRaw))) {
    body.price = Number(priceRaw);
  }

  const res = await fetch(`${baseUrl}/api/shop/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`HTTP ${res.status}: ${text}`);
    process.exit(1);
  }
  console.log(JSON.stringify(JSON.parse(text), null, 2));
}

if (process.argv.includes("--direct")) {
  runDirect().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  runHttp().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
