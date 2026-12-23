import { Pool } from "pg";
import type {
  AlertHistoryEntry,
  AlertHistoryKind,
  NotificationSettings,
  PushSubscriptionRecord,
  PushSubscriptionStatus,
  RotationState,
  ShopSnapshot,
  WatchlistItem,
} from "@/lib/types";
import {
  MAX_ALERT_HISTORY,
  normalizeRotationState,
  normalizeSettings,
  type DatabaseAdapter,
  type WatchlistItemPatch,
} from "@/lib/db/types";

interface WatchlistRow {
  id: string;
  target_type: WatchlistItem["targetType"];
  target_id: string;
  name: string;
  item_type: string | null;
  set_name: string | null;
  icon_url: string | null;
  match_scope: WatchlistItem["matchScope"];
  max_price: number | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface PushSubRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  device_label: string | null;
  status: PushSubscriptionStatus;
  created_at: string;
  last_success_at: string | null;
  last_error: string | null;
}

interface AlertHistoryRow {
  id: string;
  rotation_date: string;
  shop_hash: string;
  kind: AlertHistoryKind;
  watchlist_item_id: string | null;
  offer_id: string | null;
  item_name: string;
  item_type: string | null;
  price: number | null;
  icon_url: string | null;
  is_bundle: boolean;
  match_kind: string;
  sent_at: string;
  delivery_count: number;
  failed_count: number;
  status: AlertHistoryEntry["status"];
  message: string | null;
}

function mapWatchlistRow(row: WatchlistRow): WatchlistItem {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    name: row.name,
    itemType: row.item_type ?? undefined,
    set: row.set_name ?? undefined,
    iconUrl: row.icon_url ?? undefined,
    matchScope: row.match_scope,
    maxPrice: row.max_price,
    enabled: row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPushSubRow(row: PushSubRow): PushSubscriptionRecord {
  return {
    id: row.id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    userAgent: row.user_agent ?? undefined,
    deviceLabel: row.device_label ?? undefined,
    status: row.status,
    createdAt: row.created_at,
    lastSuccessAt: row.last_success_at,
    lastError: row.last_error,
  };
}

function mapAlertHistoryRow(row: AlertHistoryRow): AlertHistoryEntry {
  return {
    id: row.id,
    rotationDate: row.rotation_date,
    shopHash: row.shop_hash,
    kind: row.kind,
    watchlistItemId: row.watchlist_item_id,
    offerId: row.offer_id,
    itemName: row.item_name,
    itemType: row.item_type ?? undefined,
    price: row.price,
    iconUrl: row.icon_url,
    isBundle: row.is_bundle,
    matchKind: row.match_kind,
    sentAt: row.sent_at,
    deliveryCount: row.delivery_count,
    failedCount: row.failed_count,
    status: row.status,
    message: row.message ?? undefined,
  };
}

export class PostgresAdapter implements DatabaseAdapter {
  private pool: Pool | null = null;
  private initPromise: Promise<void> | null = null;

  private getPool(): Pool {
    if (!this.pool) {
      const connectionString =
        process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL;
      if (!connectionString) {
        throw new Error(
          "PostgresAdapter requires DATABASE_URL_POOLED or DATABASE_URL to be set.",
        );
      }
      this.pool = new Pool({
        connectionString,
        max: 5,
      });
    }
    return this.pool;
  }

  private async ensureInitialized(): Promise<Pool> {
    const pool = this.getPool();
    if (!this.initPromise) {
      this.initPromise = this.runMigrations(pool).catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
    return pool;
  }

  private async runMigrations(pool: Pool): Promise<void> {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS watchlist (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        name TEXT NOT NULL,
        item_type TEXT,
        set_name TEXT,
        icon_url TEXT,
        match_scope TEXT NOT NULL DEFAULT 'both',
        max_price INTEGER,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (target_type, target_id)
      );

      CREATE TABLE IF NOT EXISTS settings (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id TEXT PRIMARY KEY,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent TEXT,
        device_label TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        last_success_at TEXT,
        last_error TEXT
      );

      CREATE TABLE IF NOT EXISTS alert_history (
        id TEXT PRIMARY KEY,
        rotation_date TEXT NOT NULL,
        shop_hash TEXT NOT NULL,
        kind TEXT NOT NULL,
        watchlist_item_id TEXT,
        offer_id TEXT,
        item_name TEXT NOT NULL,
        item_type TEXT,
        price INTEGER,
        icon_url TEXT,
        is_bundle BOOLEAN NOT NULL DEFAULT FALSE,
        match_kind TEXT NOT NULL,
        sent_at TEXT NOT NULL,
        delivery_count INTEGER NOT NULL DEFAULT 0,
        failed_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        message TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_alert_history_sent_at ON alert_history (sent_at DESC);

      CREATE TABLE IF NOT EXISTS rotation_state (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shop_cache (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  async getWatchlist(): Promise<WatchlistItem[]> {
    const pool = await this.ensureInitialized();
    const res = await pool.query<WatchlistRow>(
      `SELECT * FROM watchlist ORDER BY updated_at DESC`,
    );
    return res.rows.map(mapWatchlistRow);
  }

  async upsertWatchlistItem(item: WatchlistItem): Promise<WatchlistItem> {
    const pool = await this.ensureInitialized();
    const res = await pool.query<WatchlistRow>(
      `INSERT INTO watchlist (
         id, target_type, target_id, name, item_type, set_name, icon_url,
         match_scope, max_price, enabled, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (target_type, target_id) DO UPDATE SET
         name = EXCLUDED.name,
         item_type = COALESCE(EXCLUDED.item_type, watchlist.item_type),
         set_name = COALESCE(EXCLUDED.set_name, watchlist.set_name),
         icon_url = COALESCE(EXCLUDED.icon_url, watchlist.icon_url),
         match_scope = EXCLUDED.match_scope,
         max_price = EXCLUDED.max_price,
         enabled = EXCLUDED.enabled,
         updated_at = EXCLUDED.updated_at
       RETURNING *`,
      [
        item.id,
        item.targetType,
        item.targetId,
        item.name,
        item.itemType ?? null,
        item.set ?? null,
        item.iconUrl ?? null,
        item.matchScope,
        item.maxPrice,
        item.enabled,
        item.createdAt,
        item.updatedAt,
      ],
    );
    return mapWatchlistRow(res.rows[0]);
  }

  async updateWatchlistItem(
    id: string,
    patch: WatchlistItemPatch,
  ): Promise<WatchlistItem | null> {
    const pool = await this.ensureInitialized();
    const existingRes = await pool.query<WatchlistRow>(
      `SELECT * FROM watchlist WHERE id = $1`,
      [id],
    );
    if (existingRes.rowCount === 0) return null;
    const current = mapWatchlistRow(existingRes.rows[0]);
    const updated: WatchlistItem = {
      ...current,
      ...patch,
      id: current.id,
      updatedAt: new Date().toISOString(),
    };
    const res = await pool.query<WatchlistRow>(
      `UPDATE watchlist SET
         name = $2,
         item_type = $3,
         set_name = $4,
         icon_url = $5,
         match_scope = $6,
         max_price = $7,
         enabled = $8,
         updated_at = $9
       WHERE id = $1
       RETURNING *`,
      [
        updated.id,
        updated.name,
        updated.itemType ?? null,
        updated.set ?? null,
        updated.iconUrl ?? null,
        updated.matchScope,
        updated.maxPrice,
        updated.enabled,
        updated.updatedAt,
      ],
    );
    return mapWatchlistRow(res.rows[0]);
  }

  async deleteWatchlistItem(id: string): Promise<boolean> {
    const pool = await this.ensureInitialized();
    const res = await pool.query(`DELETE FROM watchlist WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async getSettings(): Promise<NotificationSettings> {
    const pool = await this.ensureInitialized();
    const res = await pool.query<{ data: Partial<NotificationSettings> }>(
      `SELECT data FROM settings WHERE id = 'default'`,
    );
    return normalizeSettings(res.rows[0]?.data);
  }

  async updateSettings(
    patch: Partial<NotificationSettings>,
  ): Promise<NotificationSettings> {
    const pool = await this.ensureInitialized();
    const current = await this.getSettings();
    const updated: NotificationSettings = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await pool.query(
      `INSERT INTO settings (id, data) VALUES ('default', $1::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [JSON.stringify(updated)],
    );
    return updated;
  }

  async getPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
    const pool = await this.ensureInitialized();
    const res = await pool.query<PushSubRow>(
      `SELECT * FROM push_subscriptions ORDER BY created_at DESC`,
    );
    return res.rows.map(mapPushSubRow);
  }

  async upsertPushSubscription(
    sub: PushSubscriptionRecord,
  ): Promise<PushSubscriptionRecord> {
    const pool = await this.ensureInitialized();
    const res = await pool.query<PushSubRow>(
      `INSERT INTO push_subscriptions (
         id, endpoint, p256dh, auth, user_agent, device_label,
         status, created_at, last_success_at, last_error
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (endpoint) DO UPDATE SET
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         user_agent = COALESCE(EXCLUDED.user_agent, push_subscriptions.user_agent),
         device_label = COALESCE(EXCLUDED.device_label, push_subscriptions.device_label),
         status = EXCLUDED.status,
         last_error = EXCLUDED.last_error
       RETURNING *`,
      [
        sub.id,
        sub.endpoint,
        sub.p256dh,
        sub.auth,
        sub.userAgent ?? null,
        sub.deviceLabel ?? null,
        sub.status,
        sub.createdAt,
        sub.lastSuccessAt,
        sub.lastError,
      ],
    );
    return mapPushSubRow(res.rows[0]);
  }

  async deletePushSubscription(idOrEndpoint: string): Promise<boolean> {
    const pool = await this.ensureInitialized();
    const res = await pool.query(
      `DELETE FROM push_subscriptions WHERE id = $1 OR endpoint = $1`,
      [idOrEndpoint],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async markSubscriptionStatus(
    id: string,
    status: PushSubscriptionStatus,
    error?: string | null,
    successAt?: string | null,
  ): Promise<void> {
    const pool = await this.ensureInitialized();
    await pool.query(
      `UPDATE push_subscriptions SET
         status = $2,
         last_error = CASE WHEN $3::boolean THEN $4 ELSE last_error END,
         last_success_at = CASE WHEN $5::boolean THEN $6 ELSE last_success_at END
       WHERE id = $1`,
      [
        id,
        status,
        error !== undefined,
        error ?? null,
        successAt !== undefined,
        successAt ?? null,
      ],
    );
  }

  async getAlertHistory(kind?: AlertHistoryKind): Promise<AlertHistoryEntry[]> {
    const pool = await this.ensureInitialized();
    const res = kind
      ? await pool.query<AlertHistoryRow>(
          `SELECT * FROM alert_history WHERE kind = $1 ORDER BY sent_at DESC LIMIT $2`,
          [kind, MAX_ALERT_HISTORY],
        )
      : await pool.query<AlertHistoryRow>(
          `SELECT * FROM alert_history ORDER BY sent_at DESC LIMIT $1`,
          [MAX_ALERT_HISTORY],
        );
    return res.rows.map(mapAlertHistoryRow);
  }

  async appendAlertHistory(entries: AlertHistoryEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const pool = await this.ensureInitialized();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const entry of entries) {
        await client.query(
          `INSERT INTO alert_history (
             id, rotation_date, shop_hash, kind, watchlist_item_id, offer_id,
             item_name, item_type, price, icon_url, is_bundle, match_kind,
             sent_at, delivery_count, failed_count, status, message
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           ON CONFLICT (id) DO NOTHING`,
          [
            entry.id,
            entry.rotationDate,
            entry.shopHash,
            entry.kind,
            entry.watchlistItemId,
            entry.offerId,
            entry.itemName,
            entry.itemType ?? null,
            entry.price,
            entry.iconUrl,
            entry.isBundle,
            entry.matchKind,
            entry.sentAt,
            entry.deliveryCount,
            entry.failedCount,
            entry.status,
            entry.message ?? null,
          ],
        );
      }
      await client.query(
        `DELETE FROM alert_history WHERE id NOT IN (
           SELECT id FROM alert_history ORDER BY sent_at DESC LIMIT $1
         )`,
        [MAX_ALERT_HISTORY],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async clearAlertHistory(): Promise<void> {
    const pool = await this.ensureInitialized();
    await pool.query(`DELETE FROM alert_history`);
  }

  async getRotationState(): Promise<RotationState> {
    const pool = await this.ensureInitialized();
    const res = await pool.query<{ data: Partial<RotationState> }>(
      `SELECT data FROM rotation_state WHERE id = 'default'`,
    );
    return normalizeRotationState(res.rows[0]?.data);
  }

  async saveRotationState(state: RotationState): Promise<void> {
    const pool = await this.ensureInitialized();
    const normalized = normalizeRotationState(state);
    await pool.query(
      `INSERT INTO rotation_state (id, data) VALUES ('default', $1::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [JSON.stringify(normalized)],
    );
  }

  async getCachedShop(): Promise<ShopSnapshot | null> {
    const pool = await this.ensureInitialized();
    const res = await pool.query<{ data: ShopSnapshot }>(
      `SELECT data FROM shop_cache WHERE id = 'latest'`,
    );
    return res.rows[0]?.data ?? null;
  }

  async saveCachedShop(snapshot: ShopSnapshot): Promise<void> {
    const pool = await this.ensureInitialized();
    await pool.query(
      `INSERT INTO shop_cache (id, data, updated_at) VALUES ('latest', $1::jsonb, $2)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
      [JSON.stringify(snapshot), new Date().toISOString()],
    );
  }
}
