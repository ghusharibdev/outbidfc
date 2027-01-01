import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_ACCENT,
  GUMROAD_KEY_REGEX,
  LICENSE_KEY_REGEX,
  OBS_TOKEN_REGEX,
  SESSION_TOKEN_REGEX,
  evaluateGumroadPurchase,
  generateLicenseKey,
  generateOpaqueToken,
  isValidLicenseKey,
  normalizeLicenseKey,
  parseGumroadPing,
  parsePaddleEvent,
  sanitizeChannelName,
  sanitizeHexColor,
  sha256Hex,
  type LicensePlan,
  type LicenseStatus,
  type ParsedPaddleEvent,
} from '../shared/license';

export {
  GUMROAD_KEY_REGEX,
  LICENSE_KEY_REGEX,
  OBS_TOKEN_REGEX,
  SESSION_TOKEN_REGEX,
  evaluateGumroadPurchase,
  generateLicenseKey,
  generateOpaqueToken,
  isValidLicenseKey,
  normalizeLicenseKey,
  parseGumroadPing,
  parsePaddleEvent,
  sanitizeChannelName,
  sanitizeHexColor,
  sha256Hex,
};
export type { LicensePlan, LicenseStatus, ParsedPaddleEvent };

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_DEVICES = 3;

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
  obsToken?: string;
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

export interface CreateSessionResult {
  ok: boolean;
  code?: 'DEVICE_LIMIT' | 'INACTIVE' | 'INVALID';
  error?: string;
  sessionToken?: string;
  obsToken?: string;
  plan?: LicensePlan;
  status?: LicenseStatus;
  channelName?: string;
  accentColor?: string;
  activeDevices?: number;
  maxDevices?: number;
}

export interface SessionLookupResult {
  found: boolean;
  active: boolean;
  plan?: LicensePlan;
  status?: LicenseStatus;
  channelName?: string;
  accentColor?: string;
  obsToken?: string;
  activeDevices?: number;
  maxDevices?: number;
  updatedAt?: number;
  licenseKeyForRevalidate?: string;
}

export interface ObsLookupResult {
  found: boolean;
  active: boolean;
  plan?: LicensePlan;
  status?: LicenseStatus;
  channelName?: string;
  accentColor?: string;
  updatedAt?: number;
  licenseKeyForRevalidate?: string;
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
  obs_token: string | null;
  created_at: number;
  updated_at: number;
}

interface RateLimitRow {
  [key: string]: SqlStorageValue;
  bucket_key: string;
  count: number;
  reset_at: number;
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
          obs_token TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS webhook_events (
          event_id TEXT PRIMARY KEY,
          event_type TEXT NOT NULL,
          received_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS license_sessions (
          token_hash TEXT PRIMARY KEY,
          license_key TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_license_sessions_key ON license_sessions(license_key);
        CREATE TABLE IF NOT EXISTS rate_limits (
          bucket_key TEXT PRIMARY KEY,
          count INTEGER NOT NULL,
          reset_at INTEGER NOT NULL
        );
      `);
      try {
        this.ctx.storage.sql.exec('ALTER TABLE licenses ADD COLUMN obs_token TEXT');
      } catch {
        // Column already exists
      }
      this.ctx.storage.sql.exec(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_licenses_obs_token ON licenses(obs_token)',
      );
    });
  }

  private ensureObsToken(row: LicenseRow): string {
    if (row.obs_token && OBS_TOKEN_REGEX.test(row.obs_token)) {
      return row.obs_token;
    }
    const token = generateOpaqueToken('obs_', 16);
    this.ctx.storage.sql.exec(
      'UPDATE licenses SET obs_token = ? WHERE license_key = ?',
      token,
      row.license_key,
    );
    return token;
  }

  private countActiveSessions(licenseKey: string, now: number): number {
    this.ctx.storage.sql.exec(
      'DELETE FROM license_sessions WHERE license_key = ? AND last_seen_at < ?',
      licenseKey,
      now - SESSION_TTL_MS,
    );
    const res = this.ctx.storage.sql
      .exec<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM license_sessions WHERE license_key = ?',
        licenseKey,
      )
      .toArray();
    return Number(res[0]?.cnt ?? 0);
  }

  async checkRateLimit(
    bucketKey: string,
    limit: number,
    windowMs: number,
  ): Promise<{ allowed: boolean; retryAfterSec: number }> {
    const now = Date.now();
    const existing = this.ctx.storage.sql
      .exec<RateLimitRow>('SELECT * FROM rate_limits WHERE bucket_key = ?', bucketKey)
      .toArray()[0];

    if (!existing || existing.reset_at <= now) {
      const resetAt = now + windowMs;
      this.ctx.storage.sql.exec(
        'INSERT OR REPLACE INTO rate_limits (bucket_key, count, reset_at) VALUES (?, 1, ?)',
        bucketKey,
        resetAt,
      );
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= limit) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.reset_at - now) / 1000));
      return { allowed: false, retryAfterSec };
    }

    this.ctx.storage.sql.exec(
      'UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?',
      bucketKey,
    );
    return { allowed: true, retryAfterSec: 0 };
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
        const obsToken = this.ensureObsToken(existing);
        this.ctx.storage.sql.exec(
          `UPDATE licenses
           SET plan = ?,
               status = ?,
               transaction_id = COALESCE(?, transaction_id),
               subscription_id = COALESCE(?, subscription_id),
               customer_id = COALESCE(?, customer_id),
               obs_token = ?,
               updated_at = ?
           WHERE license_key = ?`,
          plan,
          status,
          parsed.transactionId ?? null,
          parsed.subscriptionId ?? null,
          parsed.customerId ?? null,
          obsToken,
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
        const obsToken = generateOpaqueToken('obs_', 16);
        this.ctx.storage.sql.exec(
          `INSERT INTO licenses (
            license_key, plan, status, transaction_id, subscription_id, customer_id,
            channel_name, accent_color, obs_token, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
          key,
          plan,
          status,
          parsed.transactionId ?? null,
          parsed.subscriptionId ?? null,
          parsed.customerId ?? null,
          DEFAULT_ACCENT,
          obsToken,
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
      const obsToken = this.ensureObsToken(existing);
      this.ctx.storage.sql.exec(
        `UPDATE licenses
         SET plan = ?,
             status = ?,
             transaction_id = COALESCE(?, transaction_id),
             subscription_id = COALESCE(?, subscription_id),
             customer_id = COALESCE(?, customer_id),
             obs_token = ?,
             updated_at = ?
         WHERE license_key = ?`,
        input.plan,
        input.status,
        input.transactionId ?? null,
        input.subscriptionId ?? null,
        input.customerId ?? null,
        obsToken,
        now,
        key,
      );
      return {
        active: input.status === 'active',
        plan: input.plan,
        status: input.status,
        channelName: existing.channel_name,
        accentColor: sanitizeHexColor(existing.accent_color),
        obsToken,
        updatedAt: now,
      };
    }

    const obsToken = generateOpaqueToken('obs_', 16);
    this.ctx.storage.sql.exec(
      `INSERT INTO licenses (
        license_key, plan, status, transaction_id, subscription_id, customer_id,
        channel_name, accent_color, obs_token, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
      key,
      input.plan,
      input.status,
      input.transactionId ?? null,
      input.subscriptionId ?? null,
      input.customerId ?? null,
      DEFAULT_ACCENT,
      obsToken,
      now,
      now,
    );
    return {
      active: input.status === 'active',
      plan: input.plan,
      status: input.status,
      channelName: '',
      accentColor: DEFAULT_ACCENT,
      obsToken,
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
    const obsToken = this.ensureObsToken(row);
    return {
      active: row.status === 'active',
      plan: row.plan === 'setup' ? 'setup' : 'pro',
      status: row.status as LicenseStatus,
      channelName: row.channel_name,
      accentColor: sanitizeHexColor(row.accent_color),
      obsToken,
      updatedAt: row.updated_at,
    };
  }

  async createSession(
    rawKey: string,
    replaceOldest = false,
    maxDevices = DEFAULT_MAX_DEVICES,
  ): Promise<CreateSessionResult> {
    const key = normalizeLicenseKey(rawKey);
    if (!isValidLicenseKey(key)) {
      return { ok: false, code: 'INVALID', error: 'Invalid license key format.' };
    }
    const row = this.ctx.storage.sql
      .exec<LicenseRow>('SELECT * FROM licenses WHERE license_key = ?', key)
      .toArray()[0];
    if (!row || row.status !== 'active') {
      return { ok: false, code: 'INACTIVE', error: 'License key not found or inactive.' };
    }

    const now = Date.now();
    let activeDevices = this.countActiveSessions(key, now);
    if (activeDevices >= maxDevices) {
      if (replaceOldest) {
        this.ctx.storage.sql.exec('DELETE FROM license_sessions WHERE license_key = ?', key);
        activeDevices = 0;
      } else {
        return {
          ok: false,
          code: 'DEVICE_LIMIT',
          activeDevices,
          maxDevices,
          error: `Device limit reached (max ${maxDevices} active devices per license).`,
        };
      }
    }

    const sessionToken = generateOpaqueToken('ses_', 24);
    const tokenHash = await sha256Hex(sessionToken);
    this.ctx.storage.sql.exec(
      'INSERT INTO license_sessions (token_hash, license_key, created_at, last_seen_at) VALUES (?, ?, ?, ?)',
      tokenHash,
      key,
      now,
      now,
    );
    const obsToken = this.ensureObsToken(row);
    return {
      ok: true,
      sessionToken,
      obsToken,
      plan: row.plan === 'setup' ? 'setup' : 'pro',
      status: row.status as LicenseStatus,
      channelName: row.channel_name,
      accentColor: sanitizeHexColor(row.accent_color),
      activeDevices: activeDevices + 1,
      maxDevices,
    };
  }

  async getSession(rawSessionToken: string): Promise<SessionLookupResult> {
    const token = rawSessionToken.trim();
    if (!SESSION_TOKEN_REGEX.test(token)) return { found: false, active: false };
    const tokenHash = await sha256Hex(token);
    const now = Date.now();
    const joined = this.ctx.storage.sql
      .exec<LicenseRow & { last_seen_at: number }>(
        `SELECT l.*, s.last_seen_at
         FROM license_sessions s
         JOIN licenses l ON l.license_key = s.license_key
         WHERE s.token_hash = ?`,
        tokenHash,
      )
      .toArray()[0];

    if (!joined) return { found: false, active: false };
    if (joined.last_seen_at < now - SESSION_TTL_MS) {
      this.ctx.storage.sql.exec('DELETE FROM license_sessions WHERE token_hash = ?', tokenHash);
      return { found: false, active: false };
    }

    this.ctx.storage.sql.exec(
      'UPDATE license_sessions SET last_seen_at = ? WHERE token_hash = ?',
      now,
      tokenHash,
    );
    const obsToken = this.ensureObsToken(joined);
    const activeDevices = this.countActiveSessions(joined.license_key, now);
    return {
      found: true,
      active: joined.status === 'active',
      plan: joined.plan === 'setup' ? 'setup' : 'pro',
      status: joined.status as LicenseStatus,
      channelName: joined.channel_name,
      accentColor: sanitizeHexColor(joined.accent_color),
      obsToken,
      activeDevices,
      maxDevices: DEFAULT_MAX_DEVICES,
      updatedAt: joined.updated_at,
      licenseKeyForRevalidate: joined.license_key,
    };
  }

  async getByObsToken(rawObsToken: string): Promise<ObsLookupResult> {
    const obsToken = rawObsToken.trim();
    if (!OBS_TOKEN_REGEX.test(obsToken)) return { found: false, active: false };
    const row = this.ctx.storage.sql
      .exec<LicenseRow>('SELECT * FROM licenses WHERE obs_token = ?', obsToken)
      .toArray()[0];
    if (!row) return { found: false, active: false };
    return {
      found: true,
      active: row.status === 'active',
      plan: row.plan === 'setup' ? 'setup' : 'pro',
      status: row.status as LicenseStatus,
      channelName: row.channel_name,
      accentColor: sanitizeHexColor(row.accent_color),
      updatedAt: row.updated_at,
      licenseKeyForRevalidate: row.license_key,
    };
  }

  async updatePreferencesBySession(
    rawSessionToken: string,
    rawChannelName: string,
    rawAccentColor: string,
  ): Promise<{ ok: boolean; error?: string; channelName?: string; accentColor?: string }> {
    const session = await this.getSession(rawSessionToken);
    if (!session.found || !session.active || !session.licenseKeyForRevalidate) {
      return { ok: false, error: 'Active Creator Pro session required.' };
    }
    const channelName = sanitizeChannelName(rawChannelName);
    const accentColor = sanitizeHexColor(rawAccentColor);
    this.ctx.storage.sql.exec(
      'UPDATE licenses SET channel_name = ?, accent_color = ?, updated_at = ? WHERE license_key = ?',
      channelName,
      accentColor,
      Date.now(),
      session.licenseKeyForRevalidate,
    );
    return { ok: true, channelName, accentColor };
  }

  async rotateObsTokenBySession(
    rawSessionToken: string,
  ): Promise<{ ok: boolean; error?: string; obsToken?: string }> {
    const session = await this.getSession(rawSessionToken);
    if (!session.found || !session.active || !session.licenseKeyForRevalidate) {
      return { ok: false, error: 'Active Creator Pro session required.' };
    }
    const nextObsToken = generateOpaqueToken('obs_', 16);
    this.ctx.storage.sql.exec(
      'UPDATE licenses SET obs_token = ?, updated_at = ? WHERE license_key = ?',
      nextObsToken,
      Date.now(),
      session.licenseKeyForRevalidate,
    );
    return { ok: true, obsToken: nextObsToken };
  }

  async revokeSession(rawSessionToken: string): Promise<void> {
    const token = rawSessionToken.trim();
    if (!SESSION_TOKEN_REGEX.test(token)) return;
    const tokenHash = await sha256Hex(token);
    this.ctx.storage.sql.exec('DELETE FROM license_sessions WHERE token_hash = ?', tokenHash);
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
