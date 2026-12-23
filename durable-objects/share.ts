import { DurableObject } from "cloudflare:workers";

import { trackEvent } from "@/lib/analytics";
import type { DownloadSession, StoredShareRecord } from "@/lib/constants";
import { parseDownloadSession, parseShareRecord } from "@/lib/share-record";
import { deleteShareObjects } from "@/lib/storage";

type ShareEnv = {
  SHARES_BUCKET: R2Bucket;
  ANALYTICS?: AnalyticsEngineDataset;
};

type ShareRow = {
  record: string;
  expires_at: number;
};

type DownloadRow = {
  session: string;
  expires_at: number;
};

export type ConsumeResult =
  | { status: "missing" }
  | { status: "uploading" }
  | { status: "corrupt" }
  | { status: "consumed"; raw: string; record: StoredShareRecord };

export class ShareDurableObject extends DurableObject<ShareEnv> {
  constructor(ctx: DurableObjectState, env: ShareEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ensureSchema();
    });
  }

  private ensureSchema(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS share (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        record TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        upload_secret_hash TEXT,
        requested_ttl INTEGER NOT NULL DEFAULT 3600
      )
    `);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS download (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        session TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      )
    `);
    this.ensureShareColumns();
  }

  private ensureShareColumns(): void {
    const columns = this.ctx.storage.sql
      .exec<{ name: string }>("PRAGMA table_info(share)")
      .toArray()
      .map((column) => column.name);
    if (!columns.includes("upload_secret_hash")) {
      this.ctx.storage.sql.exec("ALTER TABLE share ADD COLUMN upload_secret_hash TEXT");
    }
    if (!columns.includes("requested_ttl")) {
      this.ctx.storage.sql.exec("ALTER TABLE share ADD COLUMN requested_ttl INTEGER NOT NULL DEFAULT 3600");
    }
  }

  async ping(): Promise<boolean> {
    this.ensureSchema();
    return true;
  }

  async createShare(
    recordJson: string,
    ttlSeconds: number,
    uploadSecretHash: string | null,
    requestedTtl: number,
  ): Promise<boolean> {
    this.ensureSchema();
    if (this.liveShareRow() || this.liveDownloadRow()) return false;
    if (this.readShareRow() || this.readDownloadRow()) {
      await this.cleanupStorage();
      this.ensureSchema();
    }

    const expiresAt = Date.now() + ttlSeconds * 1000;
    this.ctx.storage.sql.exec(
      "INSERT INTO share (id, record, expires_at, upload_secret_hash, requested_ttl) VALUES (1, ?, ?, ?, ?)",
      recordJson,
      expiresAt,
      uploadSecretHash,
      requestedTtl,
    );
    await this.ctx.storage.setAlarm(expiresAt);
    return true;
  }

  async readUploadSecretHash(): Promise<string | null> {
    this.ensureSchema();
    if (!this.liveShareRow()) return null;
    const rows = this.ctx.storage.sql
      .exec<{ upload_secret_hash: string | null }>(
        "SELECT upload_secret_hash FROM share WHERE id = 1",
      )
      .toArray();
    return rows[0]?.upload_secret_hash ?? null;
  }

  async completeUpload(previousRaw: string, nextJson: string): Promise<number | null> {
    this.ensureSchema();
    const current = this.liveShareRow();
    if (!current || current.record !== previousRaw) return null;
    const requested = this.ctx.storage.sql
      .exec<{ requested_ttl: number }>("SELECT requested_ttl FROM share WHERE id = 1")
      .toArray()[0]?.requested_ttl;
    const ttlSeconds = typeof requested === "number" && requested > 0 ? requested : 3600;
    const expiresAt = Date.now() + ttlSeconds * 1000;
    this.ctx.storage.sql.exec(
      "UPDATE share SET record = ?, expires_at = ?, upload_secret_hash = NULL WHERE id = 1",
      nextJson,
      expiresAt,
    );
    await this.ctx.storage.setAlarm(expiresAt);
    return ttlSeconds * 1000;
  }

  async readShareRaw(): Promise<string | null> {
    this.ensureSchema();
    return this.liveShareRow()?.record ?? null;
  }

  async replaceShareRecord(previousRaw: string, nextJson: string): Promise<number | null> {
    this.ensureSchema();
    const current = this.liveShareRow();
    if (!current || current.record !== previousRaw) return null;
    const remaining = current.expires_at - Date.now();
    if (remaining < 1) return null;
    this.ctx.storage.sql.exec("UPDATE share SET record = ? WHERE id = 1", nextJson);
    return remaining;
  }

  async consumeShare(): Promise<ConsumeResult> {
    this.ensureSchema();
    const current = this.liveShareRow();
    if (!current) return { status: "missing" };

    const record = parseShareRecord(current.record);
    if (!record) return { status: "corrupt" };
    if (record.status === "uploading") return { status: "uploading" };

    this.ctx.storage.sql.exec("DELETE FROM share WHERE id = 1");
    return { status: "consumed", raw: current.record, record };
  }

  async restoreShare(raw: string, ttlSeconds: number): Promise<void> {
    this.ensureSchema();
    const expiresAt = Date.now() + ttlSeconds * 1000;
    this.ctx.storage.sql.exec("DELETE FROM share WHERE id = 1");
    this.ctx.storage.sql.exec(
      "INSERT INTO share (id, record, expires_at) VALUES (1, ?, ?)",
      raw,
      expiresAt,
    );
    await this.ctx.storage.setAlarm(expiresAt);
  }

  async deleteUploadingShare(): Promise<boolean> {
    this.ensureSchema();
    const current = this.liveShareRow();
    if (!current) return false;
    const record = parseShareRecord(current.record);
    if (!record || record.status !== "uploading") return false;
    this.ctx.storage.sql.exec("DELETE FROM share WHERE id = 1");
    return true;
  }

  async writeDownloadSession(session: DownloadSession, ttlSeconds: number): Promise<void> {
    this.ensureSchema();
    const expiresAt = Date.now() + ttlSeconds * 1000;
    this.ctx.storage.sql.exec("DELETE FROM download WHERE id = 1");
    this.ctx.storage.sql.exec(
      "INSERT INTO download (id, session, expires_at) VALUES (1, ?, ?)",
      JSON.stringify(session),
      expiresAt,
    );
    await this.ctx.storage.setAlarm(expiresAt);
  }

  async readDownloadSession(): Promise<DownloadSession | null> {
    this.ensureSchema();
    const row = this.liveDownloadRow();
    if (!row) return null;
    return parseDownloadSession(row.session);
  }

  async purge(): Promise<void> {
    await this.cleanupStorage();
  }

  async alarm(): Promise<void> {
    const share = this.liveShareRow();
    const download = this.liveDownloadRow();
    const nextExpiry = [share?.expires_at, download?.expires_at]
      .filter((value): value is number => typeof value === "number")
      .sort((a, b) => a - b)[0];

    if (nextExpiry && nextExpiry > Date.now()) {
      await this.ctx.storage.setAlarm(nextExpiry);
      return;
    }

    await this.cleanupStorage("share_expired_cleaned");
  }

  private readShareRow(): ShareRow | null {
    const rows = this.ctx.storage.sql
      .exec<ShareRow>("SELECT record, expires_at FROM share WHERE id = 1")
      .toArray();
    return rows[0] ?? null;
  }

  private readDownloadRow(): DownloadRow | null {
    const rows = this.ctx.storage.sql
      .exec<DownloadRow>("SELECT session, expires_at FROM download WHERE id = 1")
      .toArray();
    return rows[0] ?? null;
  }

  private liveShareRow(): ShareRow | null {
    const row = this.readShareRow();
    if (!row || row.expires_at <= Date.now()) return null;
    return row;
  }

  private liveDownloadRow(): DownloadRow | null {
    const row = this.readDownloadRow();
    if (!row || row.expires_at <= Date.now()) return null;
    return row;
  }

  private async cleanupStorage(event?: "share_expired_cleaned"): Promise<void> {
    const token = this.ctx.id.name;
    const share = this.readShareRow();
    const download = this.readDownloadRow();
    const record = share ? parseShareRecord(share.record) : null;
    const session = download ? parseDownloadSession(download.session) : null;
    const files = record?.files ?? session?.files ?? [];

    if (token && this.env.SHARES_BUCKET) {
      await deleteShareObjects(this.env.SHARES_BUCKET, token);
    }

    if (event) {
      trackEvent(this.env, {
        event,
        shareType: files.length > 0 ? "file" : "text",
        fileCount: files.length,
        totalBytes: files.reduce((sum, file) => sum + (file.size ?? 0), 0),
      });
    }

    await this.ctx.storage.deleteAll();
    this.ensureSchema();
  }
}
