import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_ACCENT,
  GUMROAD_KEY_REGEX,
  LICENSE_KEY_REGEX,
  evaluateGumroadPurchase,
  generateLicenseKey,
  isValidLicenseKey,
  normalizeLicenseKey,
  parseGumroadPing,
  parsePaddleEvent,
  sanitizeChannelName,
  sanitizeHexColor,
  type LicensePlan,
  type LicenseStatus,
  type ParsedPaddleEvent,
} from '../shared/license';

export {
  GUMROAD_KEY_REGEX,
  LICENSE_KEY_REGEX,
  evaluateGumroadPurchase,
  generateLicenseKey,
  isValidLicenseKey,
  normalizeLicenseKey,
  parseGumroadPing,
  parsePaddleEvent,
  sanitizeChannelName,
  sanitizeHexColor,
};
export type { LicensePlan, LicenseStatus, ParsedPaddleEvent };

export interface LicenseClaimResult {
  found: boolean;
  licenseKey?: string;
  plan?: LicensePlan;
  status?: LicenseStatus;
  active?: boolean;
  channelName?: string;
  accentColor?: string;
}

export interface LicenseVerifyResult {
  active: boolean;
  plan?: LicensePlan;
  status?: LicenseStatus;
  channelName?: string;
  accentColor?: string;
  updatedAt?: number;
}

export interface UpsertVerifiedLicenseInput {
  licenseKey: string;
  plan: LicensePlan;
  status: LicenseStatus;
  transactionId?: string | null;
  subscriptionId?: string | null;
  customerId?: string | null;
}

export interface ApplyWebhookResult {
  duplicate: boolean;
  action: 'grant' | 'status' | 'ignore';
  status: string;
}

interface LicenseRow {
  [key: string]: SqlStorageValue;
  license_key: string;
  plan: string;
  status: string;
  transaction_id: string | null;
  subscription_id: string | null;
  customer_id: string | null;
  channel_name: string;
  accent_color: string;
  created_at: number;
  updated_at: number;
}

export class LicenseStore extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS licenses (
          license_key TEXT PRIMARY KEY,
          plan TEXT NOT NULL,
          status TEXT NOT NULL,
          transaction_id TEXT UNIQUE,
          subscription_id TEXT UNIQUE,
          customer_id TEXT,
          channel_name TEXT NOT NULL DEFAULT '',
          accent_color TEXT NOT NULL DEFAULT '#10b981',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS webhook_events (
          event_id TEXT PRIMARY KEY,
          event_type TEXT NOT NULL,
          received_at INTEGER NOT NULL
        );
      `);
    });
  }

  async applyWebhookEvent(parsed: ParsedPaddleEvent): Promise<ApplyWebhookResult> {
    const now = Date.now();
    const existingEvt = this.ctx.storage.sql
      .exec<{ event_id: string }>(
        'SELECT event_id FROM webhook_events WHERE event_id = ?',
        parsed.eventId,
      )
      .toArray();

    if (existingEvt.length > 0) {
      return { duplicate: true, action: parsed.action, status: 'duplicate' };
    }

    if (parsed.action === 'ignore') {
      this.ctx.storage.sql.exec(
        'INSERT OR IGNORE INTO webhook_events (event_id, event_type, received_at) VALUES (?, ?, ?)',
        parsed.eventId,
        parsed.eventType,
        now,
      );
      return { duplicate: false, action: 'ignore', status: 'ignored' };
    }

    if (parsed.action === 'grant') {
      const status: LicenseStatus = parsed.status ?? 'active';
      const plan: LicensePlan = parsed.plan ?? 'pro';
      let existing: LicenseRow | undefined;

      if (parsed.subscriptionId) {
        existing = this.ctx.storage.sql
          .exec<LicenseRow>(
            'SELECT * FROM licenses WHERE subscription_id = ?',
            parsed.subscriptionId,
          )
          .toArray()[0];
      }
      if (!existing && parsed.transactionId) {
        existing = this.ctx.storage.sql
          .exec<LicenseRow>(
            'SELECT * FROM licenses WHERE transaction_id = ?',
            parsed.transactionId,
          )
          .toArray()[0];
      }

      if (existing) {
        this.ctx.storage.sql.exec(
          `UPDATE licenses
           SET plan = ?,
               status = ?,
               transaction_id = COALESCE(?, transaction_id),
               subscription_id = COALESCE(?, subscription_id),
               customer_id = COALESCE(?, customer_id),
               updated_at = ?
           WHERE license_key = ?`,
          plan,
          status,
          parsed.transactionId ?? null,
          parsed.subscriptionId ?? null,
          parsed.customerId ?? null,
          now,
          existing.license_key,
        );
      } else {
        let key = generateLicenseKey();
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const collide = this.ctx.storage.sql
            .exec<{ license_key: string }>(
              'SELECT license_key FROM licenses WHERE license_key = ?',
              key,
            )
            .toArray();
          if (collide.length === 0) break;
          key = generateLicenseKey();
        }
        this.ctx.storage.sql.exec(
          `INSERT INTO licenses (
            license_key, plan, status, transaction_id, subscription_id, customer_id,
            channel_name, accent_color, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
          key,
          plan,
          status,
          parsed.transactionId ?? null,
          parsed.subscriptionId ?? null,
          parsed.customerId ?? null,
          DEFAULT_ACCENT,
          now,
          now,
        );
      }

      this.ctx.storage.sql.exec(
        'INSERT INTO webhook_events (event_id, event_type, received_at) VALUES (?, ?, ?)',
        parsed.eventId,
        parsed.eventType,
        now,
      );
      return { duplicate: false, action: 'grant', status };
    }

    // action === 'status'
    const nextStatus: LicenseStatus = parsed.status ?? 'canceled';
    let updated = false;
    if (parsed.subscriptionId) {
      const existing = this.ctx.storage.sql
        .exec<{ license_key: string }>(
          'SELECT license_key FROM licenses WHERE subscription_id = ?',
          parsed.subscriptionId,
        )
        .toArray()[0];
      if (existing) {
        this.ctx.storage.sql.exec(
          'UPDATE licenses SET status = ?, updated_at = ? WHERE license_key = ?',
          nextStatus,
          now,
          existing.license_key,
        );
        updated = true;
      }
    }
    if (!updated && parsed.transactionId) {
      const existing = this.ctx.storage.sql
        .exec<{ license_key: string }>(
          'SELECT license_key FROM licenses WHERE transaction_id = ?',
          parsed.transactionId,
        )
        .toArray()[0];
      if (existing) {
        this.ctx.storage.sql.exec(
          'UPDATE licenses SET status = ?, updated_at = ? WHERE license_key = ?',
          nextStatus,
          now,
          existing.license_key,
        );
        updated = true;
      }
    }

    this.ctx.storage.sql.exec(
      'INSERT INTO webhook_events (event_id, event_type, received_at) VALUES (?, ?, ?)',
      parsed.eventId,
      parsed.eventType,
      now,
    );
    return { duplicate: false, action: 'status', status: updated ? nextStatus : 'not_found' };
  }

  async claimByTransaction(transactionId: string): Promise<LicenseClaimResult> {
    const clean = transactionId.trim();
    if (!clean) return { found: false };
    const row = this.ctx.storage.sql
      .exec<LicenseRow>('SELECT * FROM licenses WHERE transaction_id = ?', clean)
      .toArray()[0];
    if (!row) return { found: false };
    return {
      found: true,
      licenseKey: row.license_key,
      plan: row.plan === 'setup' ? 'setup' : 'pro',
      status: row.status as LicenseStatus,
      active: row.status === 'active',
      channelName: row.channel_name,
      accentColor: sanitizeHexColor(row.accent_color),
    };
  }

  async upsertVerifiedLicense(input: UpsertVerifiedLicenseInput): Promise<LicenseVerifyResult> {
    const key = normalizeLicenseKey(input.licenseKey);
    if (!isValidLicenseKey(key)) return { active: false };
    const now = Date.now();
    const existing = this.ctx.storage.sql
      .exec<LicenseRow>('SELECT * FROM licenses WHERE license_key = ?', key)
      .toArray()[0];

    if (existing) {
      this.ctx.storage.sql.exec(
        `UPDATE licenses
         SET plan = ?,
             status = ?,
             transaction_id = COALESCE(?, transaction_id),
             subscription_id = COALESCE(?, subscription_id),
             customer_id = COALESCE(?, customer_id),
             updated_at = ?
         WHERE license_key = ?`,
        input.plan,
        input.status,
        input.transactionId ?? null,
        input.subscriptionId ?? null,
        input.customerId ?? null,
        now,
        key,
      );
      return {
        active: input.status === 'active',
        plan: input.plan,
        status: input.status,
        channelName: existing.channel_name,
        accentColor: sanitizeHexColor(existing.accent_color),
        updatedAt: now,
      };
    }

    this.ctx.storage.sql.exec(
      `INSERT INTO licenses (
        license_key, plan, status, transaction_id, subscription_id, customer_id,
        channel_name, accent_color, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
      key,
      input.plan,
      input.status,
      input.transactionId ?? null,
      input.subscriptionId ?? null,
      input.customerId ?? null,
      DEFAULT_ACCENT,
      now,
      now,
    );
    return {
      active: input.status === 'active',
      plan: input.plan,
      status: input.status,
      channelName: '',
      accentColor: DEFAULT_ACCENT,
      updatedAt: now,
    };
  }

  async verifyKey(rawKey: string): Promise<LicenseVerifyResult> {
    const key = normalizeLicenseKey(rawKey);
    if (!isValidLicenseKey(key)) return { active: false };
    const row = this.ctx.storage.sql
      .exec<LicenseRow>('SELECT * FROM licenses WHERE license_key = ?', key)
      .toArray()[0];
    if (!row) return { active: false };
    return {
      active: row.status === 'active',
      plan: row.plan === 'setup' ? 'setup' : 'pro',
      status: row.status as LicenseStatus,
      channelName: row.channel_name,
      accentColor: sanitizeHexColor(row.accent_color),
      updatedAt: row.updated_at,
    };
  }

  async updatePreferences(
    rawKey: string,
    rawChannelName: string,
    rawAccentColor: string,
  ): Promise<{ ok: boolean; error?: string; channelName?: string; accentColor?: string }> {
    const key = normalizeLicenseKey(rawKey);
    if (!isValidLicenseKey(key)) {
      return { ok: false, error: 'Invalid license key format' };
    }
    const row = this.ctx.storage.sql
      .exec<LicenseRow>('SELECT * FROM licenses WHERE license_key = ?', key)
      .toArray()[0];
    if (!row || row.status !== 'active') {
      return { ok: false, error: 'Active Creator Pro license required' };
    }
    const channelName = sanitizeChannelName(rawChannelName);
    const accentColor = sanitizeHexColor(rawAccentColor);
    this.ctx.storage.sql.exec(
      'UPDATE licenses SET channel_name = ?, accent_color = ?, updated_at = ? WHERE license_key = ?',
      channelName,
      accentColor,
      Date.now(),
      key,
    );
    return { ok: true, channelName, accentColor };
  }
}
