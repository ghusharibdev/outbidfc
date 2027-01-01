export type LicensePlan = 'pro' | 'setup';
export type LicenseStatus = 'active' | 'past_due' | 'paused' | 'canceled';

export interface ParsedPaddleEvent {
  action: 'grant' | 'status' | 'ignore';
  eventId: string;
  eventType: string;
  plan?: LicensePlan;
  status?: LicenseStatus;
  transactionId?: string | null;
  subscriptionId?: string | null;
  customerId?: string | null;
}

export interface GumroadPurchaseEval {
  valid: boolean;
  active: boolean;
  status: LicenseStatus;
  plan?: LicensePlan;
  saleId?: string | null;
  subscriptionId?: string | null;
  productId?: string | null;
}

export interface ParsedGumroadPing {
  sellerId: string;
  productId: string;
  saleId: string | null;
  licenseKey: string;
  subscriptionId: string | null;
  resourceName: string;
  plan: LicensePlan;
  revoked: boolean;
  pastDue: boolean;
}

export const LICENSE_KEY_REGEX = /^OFC-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
export const GUMROAD_KEY_REGEX = /^[A-Z0-9]{8}-[A-Z0-9]{8}-[A-Z0-9]{8}-[A-Z0-9]{8}$/;
export const OBS_TOKEN_REGEX = /^obs_[a-f0-9]{24,48}$/;
export const SESSION_TOKEN_REGEX = /^ses_[a-f0-9]{32,64}$/;
export const DEFAULT_ACCENT = '#10b981';
const KEY_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeLicenseKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
}

export function isValidLicenseKey(raw: string): boolean {
  return LICENSE_KEY_REGEX.test(raw) || GUMROAD_KEY_REGEX.test(raw);
}

export function generateOpaqueToken(prefix: 'obs_' | 'ses_', byteLen = 24): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `${prefix}${hex}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hash);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function generateLicenseKey(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let chars = '';
  for (let i = 0; i < 12; i += 1) {
    chars += KEY_CHARSET[bytes[i] % KEY_CHARSET.length];
  }
  return `OFC-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function sanitizeHexColor(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_ACCENT;
  const trimmed = raw.trim();
  return /^#[0-9a-f]{6}$/i.test(trimmed) ? trimmed.toLowerCase() : DEFAULT_ACCENT;
}

export function sanitizeChannelName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32);
}

export function evaluateGumroadPurchase(
  payload: unknown,
  proProductId = '',
  setupProductId = '',
): GumroadPurchaseEval {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, active: false, status: 'canceled' };
  }
  const root = payload as {
    success?: unknown;
    purchase?: Record<string, unknown>;
  };
  if (root.success !== true || !root.purchase || typeof root.purchase !== 'object') {
    return { valid: false, active: false, status: 'canceled' };
  }
  const p = root.purchase;
  const refunded = Boolean(p.refunded);
  const chargebacked = Boolean(p.chargebacked);
  const disputed = Boolean(p.disputed);
  const endedAt = typeof p.subscription_ended_at === 'string' && p.subscription_ended_at.trim().length > 0;
  const failedAt = typeof p.subscription_failed_at === 'string' && p.subscription_failed_at.trim().length > 0;
  const productId = typeof p.product_id === 'string' && p.product_id.trim() ? p.product_id.trim() : null;
  const saleId = typeof p.id === 'string' && p.id.trim()
    ? p.id.trim()
    : typeof p.sale_id === 'string' && p.sale_id.trim()
      ? p.sale_id.trim()
      : null;
  const subscriptionId =
    typeof p.subscription_id === 'string' && p.subscription_id.trim()
      ? p.subscription_id.trim()
      : null;

  let status: LicenseStatus = 'active';
  if (refunded || chargebacked || disputed || endedAt) {
    status = 'canceled';
  } else if (failedAt) {
    status = 'past_due';
  }

  let plan: LicensePlan = 'pro';
  if (setupProductId && productId === setupProductId) {
    plan = 'setup';
  } else if (proProductId && productId === proProductId) {
    plan = 'pro';
  }

  return {
    valid: true,
    active: status === 'active',
    status,
    plan,
    saleId,
    subscriptionId,
    productId,
  };
}

export function parseGumroadPing(
  params: URLSearchParams,
  proProductId = '',
  setupProductId = '',
): ParsedGumroadPing {
  const sellerId = (params.get('seller_id') ?? '').trim();
  const productId = (params.get('product_id') ?? '').trim();
  const saleId = (params.get('sale_id') ?? '').trim() || null;
  const licenseKey = normalizeLicenseKey(params.get('license_key') ?? '');
  const subscriptionId = (params.get('subscription_id') ?? '').trim() || null;
  const resourceName = (params.get('resource_name') ?? '').trim().toLowerCase();
  const refunded = (params.get('refunded') ?? '').trim().toLowerCase() === 'true';
  const disputed = (params.get('disputed') ?? '').trim().toLowerCase() === 'true';
  const endedAt = (params.get('ended_at') ?? params.get('subscription_ended_at') ?? '').trim().length > 0;
  const cancelled =
    resourceName === 'refund' ||
    resourceName === 'dispute' ||
    resourceName === 'subscription_ended' ||
    refunded ||
    disputed ||
    endedAt;
  const pastDue =
    (params.get('subscription_failed_at') ?? '').trim().length > 0;

  let plan: LicensePlan = 'pro';
  if (setupProductId && productId === setupProductId) {
    plan = 'setup';
  } else if (proProductId && productId === proProductId) {
    plan = 'pro';
  }

  return {
    sellerId,
    productId,
    saleId,
    licenseKey,
    subscriptionId,
    resourceName,
    plan,
    revoked: cancelled,
    pastDue,
  };
}

function mapSubscriptionStatus(raw: unknown): LicenseStatus {
  switch (String(raw ?? '').toLowerCase()) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
      return 'past_due';
    case 'paused':
      return 'paused';
    case 'canceled':
    case 'cancelled':
      return 'canceled';
    default:
      return 'active';
  }
}

export function parsePaddleEvent(
  payload: unknown,
  proPriceId: string,
  setupPriceId: string,
): ParsedPaddleEvent | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as {
    event_id?: unknown;
    event_type?: unknown;
    data?: Record<string, unknown>;
  };

  const eventType = typeof root.event_type === 'string' ? root.event_type.trim() : '';
  if (!eventType) return null;

  const eventId =
    typeof root.event_id === 'string' && root.event_id.trim()
      ? root.event_id.trim()
      : `${eventType}:${typeof root.data?.id === 'string' ? root.data.id : 'unknown'}`;

  const data = root.data && typeof root.data === 'object' ? root.data : {};
  const dataId = typeof data.id === 'string' && data.id.trim() ? data.id.trim() : null;
  const customerId =
    typeof data.customer_id === 'string' && data.customer_id.trim()
      ? data.customer_id.trim()
      : null;

  if (eventType === 'transaction.completed') {
    const items = Array.isArray(data.items) ? data.items : [];
    const priceIds = items
      .map((item) => {
        if (!item || typeof item !== 'object') return '';
        const rec = item as { price?: { id?: unknown }; price_id?: unknown };
        if (typeof rec.price?.id === 'string') return rec.price.id.trim();
        if (typeof rec.price_id === 'string') return rec.price_id.trim();
        return '';
      })
      .filter(Boolean);

    const subId =
      typeof data.subscription_id === 'string' && data.subscription_id.trim()
        ? data.subscription_id.trim()
        : null;

    let plan: LicensePlan = 'pro';
    if (setupPriceId && priceIds.includes(setupPriceId) && !subId) {
      plan = 'setup';
    } else if (proPriceId && priceIds.includes(proPriceId)) {
      plan = 'pro';
    } else if (subId) {
      plan = 'pro';
    }

    return {
      action: 'grant',
      eventId,
      eventType,
      plan,
      status: 'active',
      transactionId: dataId,
      subscriptionId: subId,
      customerId,
    };
  }

  if (eventType === 'subscription.activated' || eventType === 'subscription.resumed') {
    return {
      action: 'grant',
      eventId,
      eventType,
      plan: 'pro',
      status: 'active',
      transactionId: null,
      subscriptionId: dataId,
      customerId,
    };
  }

  if (eventType === 'subscription.updated') {
    return {
      action: 'status',
      eventId,
      eventType,
      status: mapSubscriptionStatus(data.status),
      subscriptionId: dataId,
      customerId,
    };
  }

  if (eventType === 'subscription.canceled') {
    return {
      action: 'status',
      eventId,
      eventType,
      status: 'canceled',
      subscriptionId: dataId,
      customerId,
    };
  }

  if (eventType === 'subscription.past_due') {
    return {
      action: 'status',
      eventId,
      eventType,
      status: 'past_due',
      subscriptionId: dataId,
      customerId,
    };
  }

  if (eventType === 'subscription.paused') {
    return {
      action: 'status',
      eventId,
      eventType,
      status: 'paused',
      subscriptionId: dataId,
      customerId,
    };
  }

  return {
    action: 'ignore',
    eventId,
    eventType,
  };
}
