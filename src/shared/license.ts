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

export const LICENSE_KEY_REGEX = /^OFC-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
export const DEFAULT_ACCENT = '#10b981';
const KEY_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeLicenseKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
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
