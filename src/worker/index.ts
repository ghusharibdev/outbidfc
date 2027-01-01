import { Hono } from 'hono';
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
import { parseCustomPlayers } from '../shared/config';
import type { ClientCreateRoomPayload, GameMode, PlayerCard } from '../shared/types';

export { AuctionRoom } from './auction-room';

const ROOM_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += ROOM_CHARSET[bytes[i] % ROOM_CHARSET.length];
  }
  return code;
}

const app = new Hono<{ Bindings: Env }>();

// Canonical 301 redirects (apex HTTPS only) + clear cached QUIC Alt-Svc + cache policies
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
  return c.html(renderHomePage(origin));
});

app.get('/fc-mobile', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderModePage(origin, 'fc-mobile'));
});

app.get('/fc-27', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderModePage(origin, 'fc-27'));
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
  return c.html(renderBlogIndexPage(origin));
});

app.get('/blog/:slug', (c) => {
  const origin = new URL(c.req.url).origin;
  const html = renderBlogPostPage(origin, c.req.param('slug'));
  if (!html) return c.text('Article not found', 404);
  return c.html(html);
});

app.get('/pro', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(
    renderProPage(origin, {
      checkoutUrl: c.env.PRO_CHECKOUT_URL ?? '',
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

// Signed Paddle Billing v2 Webhook Endpoint (set PADDLE_WEBHOOK_SECRET via Wrangler secret)
const MAX_WEBHOOK_BYTES = 256 * 1024;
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
    console.log(
      JSON.stringify({
        event: 'paddle_webhook_verified',
        eventType: payload.event_type ?? 'unknown',
        eventId: payload.event_id ?? null,
        resourceId: payload.data?.id ?? null,
      }),
    );
    return c.json({ received: true, eventType: payload.event_type ?? 'unknown' });
  } catch {
    return c.json({ error: 'Malformed JSON body' }, 400);
  }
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
  const body = (await c.req.json()) as { raw?: string };
  const result = parseCustomPlayers(body.raw ?? '');
  if (result.error) {
    return c.json({ ok: false, error: result.error }, 400);
  }
  return c.json({ ok: true, count: result.players.length, sample: result.players.slice(0, 6) });
});

app.post('/api/rooms', async (c) => {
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
  const code = c.req.param('code').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 8) {
    return c.text('Invalid room code', 400);
  }
  const stub = c.env.AUCTION_ROOMS.getByName(code);
  return stub.fetch(c.req.raw);
});

app.notFound((c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderNotFoundPage(origin), 404);
});

export default app;
