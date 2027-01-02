import { Hono, type Context } from 'hono';
import { getPoolById, getPoolSummaries, getPublicModeMeta } from '../data/pools';
import {
  renderBlogIndexPage,
  renderBlogPostPage,
  renderHomePage,
  renderLlmsTxt,
  renderModePage,
  renderNotFoundPage,
  renderPrivacyPage,
  renderProPage,
  renderProSuccessPage,
  renderRefundPage,
  renderRobotsTxt,
  renderRoomPage,
  renderSitemapXml,
  renderTermsPage,
} from './pages';
import { verifyPaddleSignature } from './paddle-webhook';
import {
  GUMROAD_KEY_REGEX,
  OBS_TOKEN_REGEX,
  SESSION_TOKEN_REGEX,
  evaluateGumroadPurchase,
  isValidLicenseKey,
  normalizeLicenseKey,
  parseGumroadPing,
  parsePaddleEvent,
  sha256Hex,
  type GumroadPurchaseEval,
  type LicenseStatus,
} from '../shared/license';
import { parseCustomPlayers } from '../shared/config';
import type { ClientCreateRoomPayload, GameMode, PlayerCard } from '../shared/types';

export { AuctionRoom } from './auction-room';
export { LicenseStore } from './license-store';

const ROOM_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SESSION_COOKIE_NAME = 'outbidfc_pro_session';
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;
const MAX_DEVICES = 3;
const MAX_WEBHOOK_BYTES = 256 * 1024;
const GUMROAD_VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';
const GUMROAD_CACHE_TTL_MS = 15 * 60 * 1000;
const TXN_ID_REGEX = /^txn_[a-z0-9]{10,48}$/i;

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://gumroad.com https://assets.gumroad.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://gumroad.com https://assets.gumroad.com",
  "font-src 'self' https://fonts.gstatic.com https://assets.gumroad.com data:",
  "img-src 'self' data: blob: https://ratings-images-prod.pulse.ea.com https://drop-assets.ea.com https://thumb.wikimedia.org https://upload.wikimedia.org https://flagcdn.com https://public-files.gumroad.com https://assets.gumroad.com https://*.gumroad.com",
  "connect-src 'self' wss: https://api.gumroad.com https://cloudflareinsights.com",
  "frame-src 'self' https://gumroad.com https://*.gumroad.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self' https://gumroad.com https://*.gumroad.com",
].join('; ');

function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += ROOM_CHARSET[bytes[i] % ROOM_CHARSET.length];
  }
  return code;
}

function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

function buildSessionCookie(token: string, secure: boolean): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}${secure ? '; Secure' : ''}`;
}

function clearSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

function isSameOriginRequest(req: Request): boolean {
  const reqOrigin = new URL(req.url).origin;
  const originHeader = req.headers.get('origin');
  if (originHeader) {
    try {
      return new URL(originHeader).origin === reqOrigin;
    } catch {
      return false;
    }
  }
  const refererHeader = req.headers.get('referer');
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === reqOrigin;
    } catch {
      return false;
    }
  }
  return true;
}

async function enforceRateLimit(
  c: Context<{ Bindings: Env }>,
  bucket: string,
  limit: number,
  windowMs: number,
): Promise<Response | null> {
  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';
  const ipHash = await sha256Hex(ip);
  const store = c.env.LICENSES.getByName('global');
  const check = await store.checkRateLimit(`${bucket}:${ipHash.slice(0, 24)}`, limit, windowMs);
  if (!check.allowed) {
    c.header('Retry-After', String(check.retryAfterSec));
    return c.json({ error: 'Too many requests. Please slow down and try again shortly.' }, 429);
  }
  return null;
}

async function verifySingleGumroadProduct(
  productId: string,
  licenseKey: string,
  proProductId: string,
  setupProductId: string,
): Promise<GumroadPurchaseEval> {
  try {
    const body = new URLSearchParams({
      product_id: productId,
      license_key: licenseKey,
      increment_uses_count: 'false',
    });
    const res = await fetch(GUMROAD_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = await res.json();
    return evaluateGumroadPurchase(data, proProductId, setupProductId);
  } catch {
    return { valid: false, active: false, status: 'canceled' };
  }
}

async function verifyWithGumroadApi(
  licenseKey: string,
  proProductId: string,
  setupProductId: string,
): Promise<GumroadPurchaseEval> {
  if (proProductId) {
    const res = await verifySingleGumroadProduct(proProductId, licenseKey, proProductId, setupProductId);
    if (res.valid) return res;
  }
  if (setupProductId) {
    const res = await verifySingleGumroadProduct(setupProductId, licenseKey, proProductId, setupProductId);
    if (res.valid) return res;
  }
  return { valid: false, active: false, status: 'canceled' };
}

const app = new Hono<{ Bindings: Env }>();

// Canonical 301 redirects (apex HTTPS only) + security headers + Alt-Svc clear + cache policies
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  if (
    url.hostname === 'www.outbidfc.app' ||
    (url.hostname === 'outbidfc.app' && url.protocol === 'http:')
  ) {
    return c.redirect(`https://outbidfc.app${url.pathname}${url.search}`, 301);
  }
  await next();
  // Evict previously cached HTTP/3 Alt-Svc hints on mobile networks that drop UDP/443
  c.header('Alt-Svc', 'clear');
  c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  c.header('Content-Security-Policy', CSP_HEADER);
  if (!c.res.headers.has('Cache-Control')) {
    const p = url.pathname;
    if (p.startsWith('/room/') || p.startsWith('/api/')) {
      c.header('Cache-Control', 'no-store');
    } else if (c.req.method === 'GET' && c.res.status === 200) {
      c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }
  }
});

// SEO & SSR Pages
app.get('/', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderHomePage(origin, c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

app.get('/fc-mobile', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderModePage(origin, 'fc-mobile', c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

app.get('/fc-27', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderModePage(origin, 'fc-27', c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

app.get('/room/:code', async (c) => {
  const origin = new URL(c.req.url).origin;
  const code = c.req.param('code').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (code.length < 4) {
    return c.html(renderRoomPage(origin, code, { initialRoom: null, notFound: true }), 404);
  }
  try {
    const stub = c.env.AUCTION_ROOMS.getByName(code);
    const res = await stub.fetch('https://internal/state');
    if (res.status === 404) {
      return c.html(renderRoomPage(origin, code, { initialRoom: null, notFound: true }), 404);
    }
    if (res.ok) {
      const initialRoom = await res.json();
      return c.html(renderRoomPage(origin, code, { initialRoom, notFound: false }));
    }
  } catch {
    // Fall back to live WebSocket connect on transient lookup failure
  }
  return c.html(renderRoomPage(origin, code));
});

app.get('/blog', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderBlogIndexPage(origin, c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

app.get('/blog/:slug', (c) => {
  const origin = new URL(c.req.url).origin;
  const html = renderBlogPostPage(
    origin,
    c.req.param('slug'),
    c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app',
  );
  if (!html) return c.text('Article not found', 404);
  return c.html(html);
});

app.get('/pro', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(
    renderProPage(origin, {
      checkoutUrl: c.env.PRO_CHECKOUT_URL ?? '',
      gumroadProUrl: c.env.GUMROAD_PRO_URL ?? '',
      gumroadSetupUrl: c.env.GUMROAD_SETUP_URL ?? '',
      paddleEnv: c.env.PADDLE_ENV ?? 'production',
      paddleClientToken: c.env.PADDLE_CLIENT_TOKEN ?? '',
      paddleProPriceId: c.env.PADDLE_PRO_PRICE_ID ?? '',
      paddleSetupPriceId: c.env.PADDLE_SETUP_PRICE_ID ?? '',
      supportEmail: c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app',
    }),
  );
});

app.get('/pro/success', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderProSuccessPage(origin, c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

app.get('/terms', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderTermsPage(origin, c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

app.get('/privacy', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderPrivacyPage(origin, c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

app.get('/refund', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderRefundPage(origin, c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'));
});

// Legacy signed Paddle Billing v2 Webhook Endpoint (protected by PADDLE_WEBHOOK_SECRET)
app.post('/api/webhooks/paddle', async (c) => {
  const secret = (c.env as unknown as Record<string, string | undefined>).PADDLE_WEBHOOK_SECRET;
  if (!secret) {
    return c.json({ error: 'Webhook secret not configured' }, 503);
  }
  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (contentLength > MAX_WEBHOOK_BYTES) {
    return c.json({ error: 'Payload too large' }, 413);
  }
  const rawBody = await c.req.text();
  if (rawBody.length > MAX_WEBHOOK_BYTES) {
    return c.json({ error: 'Payload too large' }, 413);
  }
  const sigHeader = c.req.header('paddle-signature');
  const check = await verifyPaddleSignature(rawBody, sigHeader, secret);
  if (!check.valid) {
    console.warn(JSON.stringify({ event: 'paddle_webhook_rejected', reason: check.reason }));
    return c.json({ error: 'Invalid signature' }, 400);
  }
  try {
    const payload = JSON.parse(rawBody) as { event_type?: string; event_id?: string; data?: { id?: string } };
    const parsed = parsePaddleEvent(
      payload,
      c.env.PADDLE_PRO_PRICE_ID ?? '',
      c.env.PADDLE_SETUP_PRICE_ID ?? '',
    );
    if (!parsed) {
      return c.json({ error: 'Unrecognized event payload' }, 400);
    }
    const store = c.env.LICENSES.getByName('global');
    const result = await store.applyWebhookEvent(parsed);
    console.log(
      JSON.stringify({
        event: 'paddle_webhook_verified',
        eventType: parsed.eventType,
        eventId: parsed.eventId,
        resourceId: payload.data?.id ?? null,
        duplicate: result.duplicate,
        status: result.status,
      }),
    );
    return c.json({
      received: true,
      eventType: parsed.eventType,
      duplicate: result.duplicate,
      status: result.status,
    });
  } catch {
    return c.json({ error: 'Malformed JSON body' }, 400);
  }
});

// Gumroad Ping Webhook Endpoint
// Security: NEVER trust unsigned Ping fields to grant OR revoke licenses—always reconcile strictly against Gumroad API v2!
app.post('/api/webhooks/gumroad', async (c) => {
  const limited = await enforceRateLimit(c, 'wh_gumroad', 60, 60_000);
  if (limited) return limited;

  const expectedSellerId = (c.env.GUMROAD_SELLER_ID ?? '').trim();
  if (!expectedSellerId) {
    return c.json({ error: 'Gumroad seller ID not configured' }, 503);
  }
  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (contentLength > MAX_WEBHOOK_BYTES) {
    return c.json({ error: 'Payload too large' }, 413);
  }
  const rawBody = await c.req.text();
  if (rawBody.length > MAX_WEBHOOK_BYTES) {
    return c.json({ error: 'Payload too large' }, 413);
  }
  const params = new URLSearchParams(rawBody);
  const proProductId = (c.env.GUMROAD_PRO_PRODUCT_ID ?? '').trim();
  const setupProductId = (c.env.GUMROAD_SETUP_PRODUCT_ID ?? '').trim();
  const parsed = parseGumroadPing(params, proProductId, setupProductId);

  if (!parsed.sellerId || parsed.sellerId !== expectedSellerId) {
    return c.json({ error: 'Forbidden' }, 403);
  }

  let status: string = 'ignored';
  if (parsed.licenseKey && isValidLicenseKey(parsed.licenseKey)) {
    const verified = await verifyWithGumroadApi(parsed.licenseKey, proProductId, setupProductId);
    if (verified.valid) {
      const store = c.env.LICENSES.getByName('global');
      await store.upsertVerifiedLicense({
        licenseKey: parsed.licenseKey,
        plan: verified.plan ?? parsed.plan,
        status: verified.status as LicenseStatus,
        transactionId: verified.saleId ?? parsed.saleId,
        subscriptionId: verified.subscriptionId ?? parsed.subscriptionId,
      });
      status = verified.status;
    } else {
      status = 'unverified';
    }
  }

  console.log(
    JSON.stringify({
      event: 'gumroad_ping_processed',
      resource: parsed.resourceName || 'ping',
      status,
    }),
  );
  return c.json({ received: true, resource: parsed.resourceName || 'ping', status }, 200);
});

// Helper to verify/refresh a license key against Gumroad API when stale or uncached
async function resolveAndRefreshLicense(
  c: Context<{ Bindings: Env }>,
  key: string,
): Promise<{
  active: boolean;
  plan?: 'pro' | 'setup';
  status?: LicenseStatus;
  channelName?: string;
  accentColor?: string;
  obsToken?: string;
}> {
  const store = c.env.LICENSES.getByName('global');
  const cached = await store.verifyKey(key);

  if (GUMROAD_KEY_REGEX.test(key)) {
    const isStale = !cached.updatedAt || Date.now() - cached.updatedAt > GUMROAD_CACHE_TTL_MS;
    if (isStale) {
      const proProductId = (c.env.GUMROAD_PRO_PRODUCT_ID ?? '').trim();
      const setupProductId = (c.env.GUMROAD_SETUP_PRODUCT_ID ?? '').trim();
      const verified = await verifyWithGumroadApi(key, proProductId, setupProductId);
      if (verified.valid) {
        const updated = await store.upsertVerifiedLicense({
          licenseKey: key,
          plan: verified.plan ?? 'pro',
          status: verified.status,
          transactionId: verified.saleId,
          subscriptionId: verified.subscriptionId,
        });
        return {
          active: updated.active,
          plan: updated.plan,
          status: updated.status,
          channelName: updated.channelName,
          accentColor: updated.accentColor,
          obsToken: updated.obsToken,
        };
      }
      return { active: false };
    }
  }

  return {
    active: cached.active,
    plan: cached.plan,
    status: cached.status,
    channelName: cached.channelName,
    accentColor: cached.accentColor,
    obsToken: cached.obsToken,
  };
}

// Creator Pro License Claim (legacy Paddle txn_...)
app.get('/api/pro/claim', async (c) => {
  const limited = await enforceRateLimit(c, 'pro_claim', 20, 10 * 60_000);
  if (limited) return limited;

  const txn = (c.req.query('txn') ?? '').trim();
  if (!TXN_ID_REGEX.test(txn)) {
    return c.json({ found: false, error: 'Invalid transaction ID format' }, 400);
  }
  const store = c.env.LICENSES.getByName('global');
  const result = await store.claimByTransaction(txn);
  if (!result.found) {
    return c.json({ found: false, pending: true }, 202);
  }
  return c.json(result, 200);
});

// Activate a license key into an HttpOnly device-limited session (max 3 devices)
app.post('/api/pro/activate', async (c) => {
  if (!isSameOriginRequest(c.req.raw)) {
    return c.json({ active: false, error: 'Cross-origin request blocked.' }, 403);
  }
  const limited = await enforceRateLimit(c, 'pro_activate', 10, 10 * 60_000);
  if (limited) return limited;

  try {
    const body = (await c.req.json()) as { key?: unknown; replaceOldest?: unknown };
    const key = normalizeLicenseKey(body.key);
    if (!isValidLicenseKey(key)) {
      return c.json({ active: false, error: 'Invalid license key format.' }, 400);
    }

    const resolved = await resolveAndRefreshLicense(c, key);
    if (!resolved.active) {
      return c.json({ active: false, error: 'License key not found or inactive.' }, 200);
    }

    const store = c.env.LICENSES.getByName('global');
    const created = await store.createSession(key, Boolean(body.replaceOldest), MAX_DEVICES);
    if (!created.ok) {
      const statusCode = created.code === 'DEVICE_LIMIT' ? 409 : 403;
      return c.json(
        {
          active: false,
          code: created.code,
          activeDevices: created.activeDevices,
          maxDevices: created.maxDevices,
          error: created.error,
        },
        statusCode,
      );
    }

    const isSecure = new URL(c.req.url).protocol === 'https:';
    c.header('Set-Cookie', buildSessionCookie(created.sessionToken!, isSecure));
    return c.json(
      {
        active: true,
        plan: created.plan,
        status: created.status,
        channelName: created.channelName,
        accentColor: created.accentColor,
        obsToken: created.obsToken,
        activeDevices: created.activeDevices,
        maxDevices: created.maxDevices,
      },
      200,
    );
  } catch {
    return c.json({ active: false, error: 'Invalid request body.' }, 400);
  }
});

// Check current HttpOnly Pro session OR read-only ?obsToken=obs_... OBS Browser Source token
app.get('/api/pro/session', async (c) => {
  const obsParam = (c.req.query('obsToken') ?? '').trim();
  const store = c.env.LICENSES.getByName('global');

  if (obsParam) {
    const limited = await enforceRateLimit(c, 'pro_obs', 60, 60_000);
    if (limited) return limited;
    if (!OBS_TOKEN_REGEX.test(obsParam)) {
      return c.json({ active: false }, 200);
    }
    const obsRow = await store.getByObsToken(obsParam);
    if (!obsRow.found) return c.json({ active: false }, 200);

    let active = obsRow.active;
    let status = obsRow.status;
    let plan = obsRow.plan;
    if (
      obsRow.licenseKeyForRevalidate &&
      GUMROAD_KEY_REGEX.test(obsRow.licenseKeyForRevalidate) &&
      (!obsRow.updatedAt || Date.now() - obsRow.updatedAt > GUMROAD_CACHE_TTL_MS)
    ) {
      const refreshed = await resolveAndRefreshLicense(c, obsRow.licenseKeyForRevalidate);
      active = refreshed.active;
      status = refreshed.status;
      plan = refreshed.plan;
    }

    return c.json(
      {
        active,
        plan,
        status,
        channelName: obsRow.channelName,
        accentColor: obsRow.accentColor,
      },
      200,
    );
  }

  const sessionToken = readCookie(c.req.header('cookie'), SESSION_COOKIE_NAME);
  if (!sessionToken || !SESSION_TOKEN_REGEX.test(sessionToken)) {
    return c.json({ active: false }, 200);
  }

  const session = await store.getSession(sessionToken);
  if (!session.found) {
    const isSecure = new URL(c.req.url).protocol === 'https:';
    c.header('Set-Cookie', clearSessionCookie(isSecure));
    return c.json({ active: false }, 200);
  }

  let active = session.active;
  let status = session.status;
  let plan = session.plan;
  if (
    session.licenseKeyForRevalidate &&
    GUMROAD_KEY_REGEX.test(session.licenseKeyForRevalidate) &&
    (!session.updatedAt || Date.now() - session.updatedAt > GUMROAD_CACHE_TTL_MS)
  ) {
    const refreshed = await resolveAndRefreshLicense(c, session.licenseKeyForRevalidate);
    active = refreshed.active;
    status = refreshed.status;
    plan = refreshed.plan;
  }

  return c.json(
    {
      active,
      plan,
      status,
      channelName: session.channelName,
      accentColor: session.accentColor,
      obsToken: active ? session.obsToken : undefined,
      activeDevices: session.activeDevices,
      maxDevices: session.maxDevices,
    },
    200,
  );
});

// Backwards-compatible key verify endpoint (rate-limited, never leaks obsToken or raw key)
app.post('/api/pro/verify', async (c) => {
  if (!isSameOriginRequest(c.req.raw)) {
    return c.json({ active: false, error: 'Cross-origin request blocked.' }, 403);
  }
  const limited = await enforceRateLimit(c, 'pro_verify', 12, 10 * 60_000);
  if (limited) return limited;

  try {
    const body = (await c.req.json()) as { key?: unknown };
    const key = normalizeLicenseKey(body.key);
    if (!isValidLicenseKey(key)) {
      return c.json({ active: false, error: 'Invalid license key format' }, 400);
    }
    const resolved = await resolveAndRefreshLicense(c, key);
    return c.json(
      {
        active: resolved.active,
        plan: resolved.plan,
        status: resolved.status,
        channelName: resolved.channelName,
        accentColor: resolved.accentColor,
      },
      200,
    );
  } catch {
    return c.json({ active: false, error: 'Invalid request body' }, 400);
  }
});

// Update branding preferences (prefers HttpOnly session cookie)
app.post('/api/pro/preferences', async (c) => {
  if (!isSameOriginRequest(c.req.raw)) {
    return c.json({ ok: false, error: 'Cross-origin request blocked.' }, 403);
  }
  const limited = await enforceRateLimit(c, 'pro_prefs', 30, 10 * 60_000);
  if (limited) return limited;

  try {
    const body = (await c.req.json()) as {
      key?: unknown;
      channelName?: unknown;
      accentColor?: unknown;
    };
    const channelName = typeof body.channelName === 'string' ? body.channelName : '';
    const accentColor = typeof body.accentColor === 'string' ? body.accentColor : '';
    const store = c.env.LICENSES.getByName('global');

    const sessionToken = readCookie(c.req.header('cookie'), SESSION_COOKIE_NAME);
    if (sessionToken && SESSION_TOKEN_REGEX.test(sessionToken)) {
      const result = await store.updatePreferencesBySession(sessionToken, channelName, accentColor);
      return c.json(result, result.ok ? 200 : 403);
    }

    const key = normalizeLicenseKey(body.key);
    if (!isValidLicenseKey(key)) {
      return c.json({ ok: false, error: 'Active Creator Pro session required.' }, 401);
    }
    const result = await store.updatePreferences(key, channelName, accentColor);
    return c.json(result, result.ok ? 200 : 403);
  } catch {
    return c.json({ ok: false, error: 'Invalid request body' }, 400);
  }
});

// Rotate OBS Browser Source token (invalidates any leaked old ?obsToken= link immediately)
app.post('/api/pro/rotate-obs', async (c) => {
  if (!isSameOriginRequest(c.req.raw)) {
    return c.json({ ok: false, error: 'Cross-origin request blocked.' }, 403);
  }
  const limited = await enforceRateLimit(c, 'pro_rotate', 15, 10 * 60_000);
  if (limited) return limited;

  const sessionToken = readCookie(c.req.header('cookie'), SESSION_COOKIE_NAME);
  if (!sessionToken || !SESSION_TOKEN_REGEX.test(sessionToken)) {
    return c.json({ ok: false, error: 'Active Creator Pro session required.' }, 401);
  }
  const store = c.env.LICENSES.getByName('global');
  const result = await store.rotateObsTokenBySession(sessionToken);
  return c.json(result, result.ok ? 200 : 403);
});

// Sign out current device session & clear HttpOnly cookie
app.post('/api/pro/logout', async (c) => {
  if (!isSameOriginRequest(c.req.raw)) {
    return c.json({ ok: false, error: 'Cross-origin request blocked.' }, 403);
  }
  const sessionToken = readCookie(c.req.header('cookie'), SESSION_COOKIE_NAME);
  if (sessionToken && SESSION_TOKEN_REGEX.test(sessionToken)) {
    const store = c.env.LICENSES.getByName('global');
    await store.revokeSession(sessionToken);
  }
  const isSecure = new URL(c.req.url).protocol === 'https:';
  c.header('Set-Cookie', clearSessionCookie(isSecure));
  return c.json({ ok: true }, 200);
});

app.get('/sitemap.xml', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.body(renderSitemapXml(origin), 200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
});

app.get('/robots.txt', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.text(renderRobotsTxt(origin), 200, {
    'Cache-Control': 'public, max-age=3600',
  });
});

app.get('/llms.txt', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.text(renderLlmsTxt(origin), 200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
});

// JSON APIs
app.get('/api/health', (c) => {
  return c.json({ ok: true, service: c.env.SITE_NAME ?? 'OutbidFC', ts: Date.now() });
});

app.get('/api/pools', (c) => {
  return c.json({
    fcMobile: {
      meta: getPublicModeMeta('fc-mobile'),
      pools: getPoolSummaries('fc-mobile'),
    },
    fc27: {
      meta: getPublicModeMeta('fc-27'),
      pools: getPoolSummaries('fc-27'),
    },
  });
});

app.get('/api/pools/:mode', (c) => {
  const rawMode = c.req.param('mode');
  if (rawMode !== 'fc-mobile' && rawMode !== 'fc-27') {
    const single = getPoolById(rawMode);
    if (!single) return c.json({ error: 'Pool not found' }, 404);
    const { updatedAt: _u, ...publicPool } = single;
    return c.json(publicPool);
  }
  const mode = rawMode as GameMode;
  return c.json({
    meta: getPublicModeMeta(mode),
    pools: getPoolSummaries(mode),
  });
});

app.post('/api/pools/validate', async (c) => {
  const limited = await enforceRateLimit(c, 'pool_validate', 30, 60_000);
  if (limited) return limited;

  const body = (await c.req.json()) as { raw?: string };
  const result = parseCustomPlayers(body.raw ?? '');
  if (result.error) {
    return c.json({ ok: false, error: result.error }, 400);
  }
  return c.json({ ok: true, count: result.players.length, sample: result.players.slice(0, 6) });
});

app.post('/api/rooms', async (c) => {
  const limited = await enforceRateLimit(c, 'create_room', 20, 10 * 60_000);
  if (limited) return limited;

  try {
    const body = (await c.req.json()) as ClientCreateRoomPayload & { rawCustomPool?: string };
    let customPlayers: PlayerCard[] = Array.isArray(body.customPlayers)
      ? body.customPlayers.slice(0, 120)
      : [];

    if (body.rawCustomPool && body.rawCustomPool.trim().length > 0) {
      const parsed = parseCustomPlayers(body.rawCustomPool);
      if (parsed.error) {
        return c.json({ error: parsed.error }, 400);
      }
      customPlayers = parsed.players;
    }

    let lastStatus = 500;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const code = generateRoomCode();
      const stub = c.env.AUCTION_ROOMS.getByName(code);
      const res = await stub.fetch('https://internal/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          hostName: body.hostName ?? 'Host',
          config: body.config ?? {},
          customPlayers,
        }),
      });
      if (res.status === 409) {
        lastStatus = 409;
        continue;
      }
      const data = await res.json();
      return c.json(data, res.status as 200 | 400 | 500);
    }
    return c.json({ error: 'Could not allocate unique room code', status: lastStatus }, 500);
  } catch (err) {
    console.error(JSON.stringify({ event: 'create_room_error', error: String(err) }));
    return c.json({ error: 'Invalid room creation payload' }, 400);
  }
});

app.get('/api/rooms/:code/state', async (c) => {
  const code = c.req.param('code').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 8) {
    return c.json({ error: 'Invalid room code' }, 400);
  }
  const stub = c.env.AUCTION_ROOMS.getByName(code);
  const res = await stub.fetch('https://internal/state');
  const body = await res.text();
  return new Response(body, {
    status: res.status,
    headers: { 'Content-Type': 'application/json' },
  });
});

app.get('/api/rooms/:code/ws', async (c) => {
  if (!isSameOriginRequest(c.req.raw)) {
    return c.text('Cross-origin WebSocket rejected', 403);
  }
  const code = c.req.param('code').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 8) {
    return c.text('Invalid room code', 400);
  }
  const stub = c.env.AUCTION_ROOMS.getByName(code);
  return stub.fetch(c.req.raw);
});

app.notFound((c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderNotFoundPage(origin, c.env.SUPPORT_EMAIL ?? 'support@outbidfc.app'), 404);
});

export default app;
