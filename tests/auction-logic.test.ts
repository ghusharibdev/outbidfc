import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { getAllPools, getPoolById, getPoolsByMode, getPublicModeMeta, summarizePool } from '../src/data/pools';
import {
  computeMaxBid,
  evaluateSlotFit,
  findOpenSlot,
  getDealRating,
  getSlotFitScore,
  getSlotsForFormation,
  optimizeSquadPlacement,
  swapSquadSlots,
} from '../src/shared/formations';
import type { AcquiredPlayer, PlayerCard } from '../src/shared/types';
import { parseCustomPlayers, simulateAuctionSummary } from '../src/shared/config';
import {
  buildAcceleratedDeck,
  buildSmartDeck,
  normalizePlayerName,
  pickNextDemandedLot,
} from '../src/shared/auction-deck';
import { verifyPaddleSignature } from '../src/worker/paddle-webhook';
import {
  LICENSE_KEY_REGEX,
  OBS_TOKEN_REGEX,
  SESSION_TOKEN_REGEX,
  evaluateGumroadPurchase,
  generateLicenseKey,
  generateOpaqueToken,
  isValidLicenseKey,
  parseGumroadPing,
  parsePaddleEvent,
  sanitizeChannelName,
  sanitizeHexColor,
  sha256Hex,
} from '../src/shared/license';
import {
  renderBlogIndexPage,
  renderBlogPostPage,
  renderHomePage,
  renderLlmsTxt,
  renderModePage,
  renderPrivacyPage,
  renderProPage,
  renderProSuccessPage,
  renderRobotsTxt,
  renderSitemapXml,
} from '../src/worker/pages';
import type { ManagerState } from '../src/shared/types';

describe('OutbidFC player pools', () => {
  it('loads valid FC Mobile and FC 27 pools with balanced positions and unique IDs', () => {
    const fcm = getPoolsByMode('fc-mobile');
    const fc27 = getPoolsByMode('fc-27');
    expect(fcm.length).toBeGreaterThanOrEqual(3);
    expect(fc27.length).toBeGreaterThanOrEqual(3);

    for (const pool of getAllPools()) {
      const seen = new Set<string>();
      const counts = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
      for (const p of pool.players) {
        expect(seen.has(p.id)).toBe(false);
        seen.add(p.id);
        expect(p.ovr).toBeGreaterThanOrEqual(40);
        expect(p.ovr).toBeLessThanOrEqual(130);
        expect(p.baseValue).toBeGreaterThan(0);
        counts[p.posGroup] += 1;
      }
      expect(counts.GK).toBeGreaterThanOrEqual(4);
      expect(counts.DEF).toBeGreaterThanOrEqual(8);
      expect(counts.MID).toBeGreaterThanOrEqual(8);
      expect(counts.ATT).toBeGreaterThanOrEqual(8);
    }
  });
});

describe('Formation & bidding math', () => {
  it('defines 11 slots for each formation', () => {
    for (const key of ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2'] as const) {
      expect(getSlotsForFormation(key)).toHaveLength(11);
    }
  });

  it('protects minimum reserve per remaining slot', () => {
    // 0 players bought -> 11 open slots -> reserve 10 * $5M = $50M -> max bid = $150M
    expect(computeMaxBid(200, [], '4-3-3', 5)).toBe(150);
  });

  it('matches exact position group before flex slot', () => {
    const slot = findOpenSlot([], '4-3-3', 'GK', true);
    expect(slot?.label).toBe('GK');
  });

  it('grades deal values accurately', () => {
    expect(getDealRating(20, 40)).toBe('STEAL');
    expect(getDealRating(36, 40)).toBe('GREAT');
    expect(getDealRating(42, 40)).toBe('FAIR');
    expect(getDealRating(50, 40)).toBe('OVERPAY');
    expect(getDealRating(65, 40)).toBe('MASSIVE_OVERPAY');
  });

  it('optimizes 4-4-2 placement logically for real positions (exact screenshot scenario)', () => {
    const mk = (id: string, name: string, pos: string, posGroup: PlayerCard['posGroup'], ovr: number, lotNumber: number): AcquiredPlayer => ({
      slotIndex: lotNumber - 1,
      slotLabel: 'UNK',
      paid: 20,
      deal: 'FAIR',
      stolen: false,
      lotNumber,
      card: {
        id,
        name,
        position: pos,
        posGroup,
        ovr,
        nation: 'World',
        club: 'Test',
        program: 'Test',
        rarity: 'promo',
        baseValue: 25,
        stats: { pac: 90, sho: 85, pas: 85, dri: 88, def: 80, phy: 80 },
      },
    });

    const squad: AcquiredPlayer[] = [
      mk('gk', 'Thibaut Courtois', 'GK', 'GK', 121, 1),
      mk('rb', 'Cafu', 'RB', 'DEF', 121, 2),
      mk('cb1', 'Gabriel', 'CB', 'DEF', 120, 3),
      mk('cb2', 'Saliba', 'CB', 'DEF', 119, 4),
      mk('lb1', 'Nuno Mendes', 'LB', 'DEF', 118, 5),
      mk('rw', 'Mohamed Salah', 'RW', 'ATT', 123, 6),
      mk('cam1', 'Zinedine Zidane', 'CAM', 'MID', 123, 7),
      mk('cm', 'Federico Valverde', 'CM', 'MID', 121, 8),
      mk('lb2', 'Roberto Carlos', 'LB', 'DEF', 122, 9),
      mk('st', 'Kylian Mbappé', 'ST', 'ATT', 123, 10),
      mk('cam2', 'Jude Bellingham', 'CAM', 'MID', 122, 11),
    ];

    const placed = optimizeSquadPlacement(squad, '4-4-2');
    const slotOf = (id: string) => placed.find((p) => p.card.id === id)!.slotLabel;

    expect(slotOf('gk')).toBe('GK');
    expect(slotOf('rb')).toBe('RB');
    expect(['LCB', 'RCB']).toContain(slotOf('cb1'));
    expect(['LCB', 'RCB']).toContain(slotOf('cb2'));
    expect(['LB', 'LM']).toContain(slotOf('lb1'));
    expect(['LB', 'LM']).toContain(slotOf('lb2'));
    expect(slotOf('rw')).toBe('RM');
    expect(['LS', 'RS']).toContain(slotOf('st'));
    expect(['LCM', 'RCM']).toContain(slotOf('cam1'));
    expect(['LCM', 'RCM']).toContain(slotOf('cm'));
    expect(['LS', 'RS']).toContain(slotOf('cam2'));

    // Every single slotIndex must be unique 0..10
    expect(new Set(placed.map((p) => p.slotIndex)).size).toBe(11);
    expect(getSlotFitScore('GK', 'ST')).toBeLessThan(0);
    expect(getSlotFitScore('ST', 'GK')).toBeLessThan(0);

    // Swap outfield slots allowed; GK rejected
    const badSwap = swapSquadSlots(placed, '4-4-2', 0, 1);
    expect(badSwap.ok).toBe(false);
    const okSwap = swapSquadSlots(placed, '4-4-2', 2, 3);
    expect(okSwap.ok).toBe(true);
  });

  it('evaluates slot fits accurately across formations and blocks extra GKs', () => {
    const gk = getAllPools()[0].players.find((p) => p.posGroup === 'GK')!;
    const filledGk: AcquiredPlayer[] = [
      { slotIndex: 0, slotLabel: 'GK', card: gk, paid: 25, deal: 'FAIR', stolen: false, lotNumber: 1 },
    ];
    for (const f of ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2'] as const) {
      expect(evaluateSlotFit(filledGk, f, { position: 'GK', posGroup: 'GK' }).canFit).toBe(false);
      expect(evaluateSlotFit([], f, { position: 'GK', posGroup: 'GK' }).fitType).toBe('exact');
    }
    expect(evaluateSlotFit([], '4-3-3', { position: 'RW', posGroup: 'ATT' })).toMatchObject({
      canFit: true,
      fitType: 'exact',
      targetSlotLabel: 'RW',
    });
  });
});

describe('Custom pool parser', () => {
  it('parses CSV player lists cleanly', () => {
    const csv = `Name,Pos,OVR,Program,Club,Nation,Price
Mbappe,ST,123,TOTY,Real Madrid,France,47
Yashin,GK,123,Icon,Icons,USSR,36
Pedri,CM,120,UCL,Barcelona,Spain,31
Maldini,CB,124,Icon,Icons,Italy,42`;
    const result = parseCustomPlayers(csv);
    expect(result.error).toBeUndefined();
    expect(result.players).toHaveLength(4);
    expect(result.players[1].posGroup).toBe('GK');
  });

  it('rejects invalid tiny inputs', () => {
    const res = parseCustomPlayers('OnlyOne,ST,90,Gold,Club,Nation,20');
    expect(res.error).toBeDefined();
  });
});

describe('Tournament simulator', () => {
  it('rejects GK flex slot once goalkeeper is already drafted', () => {
    const gk = getAllPools()[0].players.find((p) => p.posGroup === 'GK')!;
    const filled = [
      { slotIndex: 0, slotLabel: 'GK', card: gk, paid: 25, deal: 'FAIR' as const, stolen: false, lotNumber: 1 },
    ];
    expect(findOpenSlot(filled, '4-3-3', 'GK', true)).toBeNull();
  });

  it('parses optional 8th CSV column as imageUrl', () => {
    const csv = `Name,Pos,OVR,Program,Club,Nation,Price,ImageUrl
Mbappe,ST,123,TOTY,Real Madrid,France,47,https://example.com/mbappe.jpg
Yashin,GK,123,Icon,Icons,USSR,36,
Pedri,CM,120,UCL,Barcelona,Spain,31,not-a-url
Maldini,CB,124,Icon,Icons,Italy,42,https://example.com/maldini.jpg`;
    const result = parseCustomPlayers(csv);
    expect(result.error).toBeUndefined();
    expect(result.players[0].imageUrl).toBe('https://example.com/mbappe.jpg');
    expect(result.players[1].imageUrl).toBeUndefined();
    expect(result.players[2].imageUrl).toBeUndefined();
  });

  it('gives Double Value cards higher priority in simulated match scores', () => {
    const sampleCard = getAllPools()[0].players[0];
    const baseMgr = (id: string, name: string, dbl: boolean): ManagerState => ({
      id,
      name,
      color: '#10b981',
      isHost: false,
      isBot: false,
      ready: true,
      connected: true,
      budget: 100,
      startingBudget: 200,
      stealTokens: 1,
      transferBanLots: 0,
      totalSpent: 20,
      passedLotNumber: null,
      squad: [
        { slotIndex: 0, slotLabel: 'GK', card: sampleCard, paid: 20, deal: 'FAIR', stolen: false, isDoubleValue: dbl, lotNumber: 1 },
      ],
    });
    const res = simulateAuctionSummary('DBL123', [
      baseMgr('a', 'Standard', false),
      baseMgr('b', 'Boosted', true),
    ]);
    expect(res.standings.find((s) => s.managerId === 'b')!.points).toBeGreaterThanOrEqual(
      res.standings.find((s) => s.managerId === 'a')!.points,
    );
  });

  it('has self-hosted WebP portraits across all curated pool cards and Winter Wonders seeded', () => {
    const publicDir = resolve(process.cwd(), 'public');
    for (const pool of getAllPools()) {
      const seenNames = new Set<string>();
      for (const p of pool.players) {
        expect(p.imageUrl, `Missing portrait for ${p.name}`).toMatch(/^\/portraits\/[a-z0-9-]+\.webp$/);
        const diskPath = resolve(publicDir, p.imageUrl!.replace(/^\//, ''));
        expect(existsSync(diskPath), `Portrait file missing on disk: ${diskPath}`).toBe(true);
        expect(statSync(diskPath).size, `Portrait file too small: ${diskPath}`).toBeGreaterThan(1000);
        const norm = p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
        expect(seenNames.has(norm), `Duplicate player in ${pool.id}: ${p.name}`).toBe(false);
        seenNames.add(norm);
      }
    }

    const fcmMeta = getPoolById('fcm-weekly-meta')!;
    const winterCards = fcmMeta.players.filter((p) => p.rarity === 'winter');
    expect(winterCards.length).toBeGreaterThanOrEqual(20);
  });

  it('produces deterministic champion and standings', () => {
    const sampleCard = getAllPools()[0].players[0];
    const managers: ManagerState[] = [
      {
        id: 'm1',
        name: 'Ali',
        color: '#10b981',
        isHost: true,
        isBot: false,
        ready: true,
        connected: true,
        budget: 40,
        startingBudget: 200,
        stealTokens: 1,
        transferBanLots: 0,
        totalSpent: 20,
        passedLotNumber: null,
        squad: [
          { slotIndex: 0, slotLabel: 'GK', card: sampleCard, paid: 20, deal: 'STEAL', stolen: false, lotNumber: 1 },
        ],
      },
      {
        id: 'm2',
        name: 'ScoutBot',
        color: '#38bdf8',
        isHost: false,
        isBot: true,
        ready: true,
        connected: true,
        budget: 10,
        startingBudget: 200,
        stealTokens: 0,
        transferBanLots: 0,
        totalSpent: 55,
        passedLotNumber: null,
        squad: [
          { slotIndex: 0, slotLabel: 'GK', card: sampleCard, paid: 55, deal: 'MASSIVE_OVERPAY', stolen: false, lotNumber: 2 },
        ],
      },
    ];
    const a = simulateAuctionSummary('ABC123', managers);
    const b = simulateAuctionSummary('ABC123', managers);
    expect(a.championId).toBe(b.championId);
    expect(a.bestBargain?.managerName).toBe('Ali');
    expect(a.biggestOverpay?.managerName).toBe('ScoutBot');
  });
});

describe('Paddle webhook signature verification', () => {
  const secret = 'pdl_ntfset_test_secret_key';
  const body = JSON.stringify({ event_type: 'transaction.completed', data: { id: 'txn_123' } });

  async function sign(ts: number, raw: string, key: string): Promise<string> {
    const enc = new TextEncoder();
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(key),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(`${ts}:${raw}`));
    const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `ts=${ts};h1=${hex}`;
  }

  it('accepts valid recent signatures', async () => {
    const now = 1798726000;
    const header = await sign(now, body, secret);
    const res = await verifyPaddleSignature(body, header, secret, now + 10);
    expect(res.valid).toBe(true);
  });

  it('rejects tampered payloads', async () => {
    const now = 1798726000;
    const header = await sign(now, body, secret);
    const res = await verifyPaddleSignature(body.replace('txn_123', 'txn_999'), header, secret, now);
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('signature_mismatch');
  });

  it('rejects stale timestamps outside replay window', async () => {
    const now = 1798726000;
    const header = await sign(now - 600, body, secret);
    const res = await verifyPaddleSignature(body, header, secret, now);
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('timestamp_out_of_range');
  });
});

describe('Public privacy, clean cards & real EA FC ratings', () => {
  it('strips internal metadata from public mode meta and pool summaries', () => {
    for (const mode of ['fc-mobile', 'fc-27'] as const) {
      const meta = getPublicModeMeta(mode) as unknown as Record<string, unknown>;
      expect(Object.keys(meta).sort()).toEqual(['mode', 'season']);
      expect(meta.sourceNote).toBeUndefined();
      expect(meta.resetSchedule).toBeUndefined();
      expect(meta.updatedAt).toBeUndefined();
    }
    for (const pool of getAllPools()) {
      const summary = summarizePool(pool) as unknown as Record<string, unknown>;
      expect(summary.updatedAt).toBeUndefined();
    }
  });

  it('includes real FC 27 cutouts, club badges, flags, and GK stats in fc27-world-cup', () => {
    const pool = getPoolById('fc27-world-cup')!;
    expect(pool.players.length).toBeGreaterThanOrEqual(40);
    for (const p of pool.players) {
      expect(p.shieldUrl).toBeUndefined();
      expect(p.imageUrl, `Missing portrait for ${p.name}`).toMatch(/^\/portraits\/[a-z0-9-]+\.webp$/);
      expect(p.clubBadgeUrl, `Missing clubBadgeUrl for ${p.name}`).toMatch(/^https:\/\//);
      expect(p.nationFlagUrl, `Missing nationFlagUrl for ${p.name}`).toMatch(/^https:\/\//);
      if (p.posGroup === 'GK') {
        expect(p.stats.pac).toBeGreaterThanOrEqual(75);
        expect(p.stats.dri).toBeGreaterThanOrEqual(75);
        expect(p.stats.def).toBeLessThan(80);
      }
    }
  });

  it('removes Updated dates, personal email, and internal infra details from public HTML', () => {
    const origin = 'https://outbidfc.app';
    const pages = [
      renderHomePage(origin),
      renderModePage(origin, 'fc-mobile'),
      renderModePage(origin, 'fc-27'),
      renderBlogIndexPage(origin),
      renderBlogPostPage(origin, 'fc-mobile-thursday-reset-weekly-cards')!,
      renderProPage(origin, { checkoutUrl: '', supportEmail: 'support@outbidfc.app' }),
      renderPrivacyPage(origin, 'support@outbidfc.app'),
    ];
    for (const html of pages) {
      expect(html).not.toMatch(/Updated\s+20\d{2}/i);
      expect(html).not.toMatch(/Last snapshot/i);
      expect(html).not.toMatch(/GitHub Actions/i);
      expect(html).not.toMatch(/Cloudflare Durable/i);
      expect(html).not.toMatch(/Cloudflare Workers/i);
      expect(html).not.toMatch(/ghusharibnajam/i);
      expect(html).not.toMatch(/localStorage/i);
      expect(html).not.toMatch(/JazzCash|Easypaisa|Raast/i);
    }
  });

  it('exposes PNG og:image, WebSite/Organization schema, updated /fc-27 meta, and llms.txt', () => {
    const origin = 'https://outbidfc.app';
    const home = renderHomePage(origin);
    const fc27 = renderModePage(origin, 'fc-27');
    const llms = renderLlmsTxt(origin);
    expect(home).toContain('https://outbidfc.app/og-card.png');
    expect(home).toContain('"@type":"WebSite"');
    expect(home).toContain('"@type":"Organization"');
    expect(home).toContain('favicon-48.png');
    expect(home).toContain('apple-touch-icon.png');
    expect(fc27).not.toMatch(/World Cup, UCL/i);
    expect(fc27).toContain('Official Stars, UCL Live');
    expect(llms).toContain(`${origin}/fc-mobile`);
    expect(llms).toContain(`${origin}/fc-27`);
    expect(llms).toContain(`${origin}/blog`);
  });
});

describe('Creator Pro license store helpers & Paddle checkout UI', () => {
  const proPrice = 'pri_01mb67hzw0fmwf3p0fc5nswrz8';
  const setupPrice = 'pri_01mb67kc66xrz33r4hz7qp71m3';

  it('generates unique valid OFC license keys', () => {
    const keys = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const k = generateLicenseKey();
      expect(k).toMatch(LICENSE_KEY_REGEX);
      keys.add(k);
    }
    expect(keys.size).toBe(20);
  });

  it('sanitizes channel names and hex accent colors', () => {
    expect(sanitizeChannelName('  My\u0007Channel  ')).toBe('MyChannel');
    expect(sanitizeChannelName('A'.repeat(50))).toHaveLength(32);
    expect(sanitizeHexColor('#38BDF8')).toBe('#38bdf8');
    expect(sanitizeHexColor('not-a-color')).toBe('#10b981');
  });

  it('parses Paddle transaction and subscription lifecycle events', () => {
    const txnPro = parsePaddleEvent(
      {
        event_id: 'evt_1',
        event_type: 'transaction.completed',
        data: {
          id: 'txn_01pro',
          subscription_id: 'sub_01',
          customer_id: 'ctm_01',
          items: [{ price: { id: proPrice } }],
        },
      },
      proPrice,
      setupPrice,
    );
    expect(txnPro).toMatchObject({
      action: 'grant',
      plan: 'pro',
      status: 'active',
      transactionId: 'txn_01pro',
      subscriptionId: 'sub_01',
    });

    const txnSetup = parsePaddleEvent(
      {
        event_id: 'evt_2',
        event_type: 'transaction.completed',
        data: {
          id: 'txn_01setup',
          customer_id: 'ctm_02',
          items: [{ price: { id: setupPrice } }],
        },
      },
      proPrice,
      setupPrice,
    );
    expect(txnSetup).toMatchObject({ action: 'grant', plan: 'setup', status: 'active' });

    expect(
      parsePaddleEvent({ event_id: 'evt_3', event_type: 'subscription.activated', data: { id: 'sub_02' } }, proPrice, setupPrice),
    ).toMatchObject({ action: 'grant', plan: 'pro', status: 'active', subscriptionId: 'sub_02' });

    expect(
      parsePaddleEvent({ event_id: 'evt_4', event_type: 'subscription.updated', data: { id: 'sub_02', status: 'past_due' } }, proPrice, setupPrice),
    ).toMatchObject({ action: 'status', status: 'past_due' });

    expect(
      parsePaddleEvent({ event_id: 'evt_5', event_type: 'subscription.canceled', data: { id: 'sub_02' } }, proPrice, setupPrice),
    ).toMatchObject({ action: 'status', status: 'canceled' });

    expect(
      parsePaddleEvent({ event_id: 'evt_6', event_type: 'subscription.past_due', data: { id: 'sub_02' } }, proPrice, setupPrice),
    ).toMatchObject({ action: 'status', status: 'past_due' });

    expect(
      parsePaddleEvent({ event_id: 'evt_7', event_type: 'subscription.resumed', data: { id: 'sub_02' } }, proPrice, setupPrice),
    ).toMatchObject({ action: 'grant', plan: 'pro', status: 'active' });

    expect(
      parsePaddleEvent({ event_id: 'evt_8', event_type: 'customer.created', data: { id: 'ctm_03' } }, proPrice, setupPrice),
    ).toMatchObject({ action: 'ignore' });
  });

  it('renders Paddle error handling on /pro and key activation UI on /pro/success', () => {
    const proHtml = renderProPage('https://outbidfc.app', {
      checkoutUrl: '',
      paddleEnv: 'production',
      paddleClientToken: 'live_test_token',
      paddleProPriceId: proPrice,
      paddleSetupPriceId: setupPrice,
      supportEmail: 'support@outbidfc.app',
    });
    expect(proHtml).toContain('id="paddle-checkout-status"');
    expect(proHtml).toContain('checkout.completed');
    expect(proHtml).toContain('/pro/success?txn=');
    expect(proHtml).not.toMatch(/localStorage/i);

    const successHtml = renderProSuccessPage('https://outbidfc.app', 'support@outbidfc.app');
    expect(successHtml).toContain('id="pro-activate-form"');
    expect(successHtml).toContain('/api/pro/claim?txn=');
    expect(successHtml).toContain('/api/pro/activate');
    expect(successHtml).toContain('/api/pro/session');
    expect(successHtml).not.toMatch(/localStorage/i);
  });

  it('generates valid opaque session/OBS tokens, hashes deterministically, and tightens SEO titles', async () => {
    const obsTok = generateOpaqueToken('obs_', 16);
    const sesTok = generateOpaqueToken('ses_', 24);
    expect(obsTok).toMatch(OBS_TOKEN_REGEX);
    expect(sesTok).toMatch(SESSION_TOKEN_REGEX);
    expect(await sha256Hex('outbidfc-test')).toMatch(/^[a-f0-9]{64}$/);
    expect(await sha256Hex('outbidfc-test')).toBe(await sha256Hex('outbidfc-test'));

    const home = renderHomePage('https://outbidfc.app');
    expect(home).toContain('<title>OutbidFC (Outbid FC) — FC Mobile &amp; FC 27 Auction Game</title>');
    expect(home).toContain('"sameAs":["https://www.instagram.com/outbidfc/","https://outbidfc.gumroad.com","https://github.com/ghusharibdev/outbidfc"]');
    expect(home).toContain('"contactType":"customer support"');
    expect(home).toContain('OutbidFC (also searched as Outbid FC)');
    expect(home).toMatch(/world.*first/i);

    const sitemap = renderSitemapXml('https://outbidfc.app');
    expect(sitemap).toContain('<lastmod>2027-01-01</lastmod>');
    expect(sitemap).toContain('<lastmod>2026-12-31</lastmod>');

    const fcm = renderModePage('https://outbidfc.app', 'fc-mobile');
    const fc27 = renderModePage('https://outbidfc.app', 'fc-27');
    const blog = renderBlogIndexPage('https://outbidfc.app');
    expect(fcm).toContain('<title>FC Mobile Auction Game (Season 27) | OutbidFC</title>');
    expect(fc27).toContain('<title>EA FC 27 Player Auction Game | OutbidFC</title>');
    expect(blog).toContain('<title>FC Mobile &amp; FC 27 Auction Guides | OutbidFC</title>');
  });

  it('validates Gumroad license keys, evaluates purchases, parses pings, and renders overlay links', () => {
    const proPid = '0-Kzie2uZtiZjekq0v_V-w==';
    const setupPid = 'uCdfG0bjbiEXKsDjHFacpA==';

    expect(isValidLicenseKey('OFC-ABCD-2345-WXYZ')).toBe(true);
    expect(isValidLicenseKey('1234ABCD-5678EFGH-9012IJKL-3456MNOP')).toBe(true);
    expect(isValidLicenseKey('bad-key')).toBe(false);

    expect(
      evaluateGumroadPurchase(
        { success: true, purchase: { id: 'sale_1', product_id: proPid, refunded: false, disputed: false } },
        proPid,
        setupPid,
      ),
    ).toMatchObject({ valid: true, active: true, status: 'active', plan: 'pro', saleId: 'sale_1' });

    expect(
      evaluateGumroadPurchase(
        { success: true, purchase: { id: 'sale_2', product_id: setupPid, refunded: true } },
        proPid,
        setupPid,
      ),
    ).toMatchObject({ valid: true, active: false, status: 'canceled', plan: 'setup' });

    expect(
      evaluateGumroadPurchase(
        { success: true, purchase: { id: 'sale_3', product_id: proPid, subscription_failed_at: '2027-01-01T00:00:00Z' } },
        proPid,
        setupPid,
      ),
    ).toMatchObject({ valid: true, active: false, status: 'past_due' });

    expect(
      evaluateGumroadPurchase(
        { success: true, purchase: { id: 'sale_4', product_id: proPid, subscription_ended_at: '2027-01-01T00:00:00Z' } },
        proPid,
        setupPid,
      ),
    ).toMatchObject({ valid: true, active: false, status: 'canceled' });

    expect(
      evaluateGumroadPurchase(
        { success: true, purchase: { id: 'sale_5', product_id: proPid, chargebacked: true } },
        proPid,
        setupPid,
      ),
    ).toMatchObject({ valid: true, active: false, status: 'canceled' });

    const ping = parseGumroadPing(
      new URLSearchParams({
        seller_id: 'seller_abc',
        product_id: setupPid,
        sale_id: 'sale_9',
        license_key: '1234abcd-5678efgh-9012ijkl-3456mnop',
        resource_name: 'sale',
      }),
      proPid,
      setupPid,
    );
    expect(ping).toMatchObject({
      sellerId: 'seller_abc',
      productId: setupPid,
      plan: 'setup',
      licenseKey: '1234ABCD-5678EFGH-9012IJKL-3456MNOP',
      revoked: false,
    });

    const proGumroadHtml = renderProPage('https://outbidfc.app', {
      checkoutUrl: '',
      gumroadProUrl: 'https://outbidfc.gumroad.com/l/creator-pro',
      gumroadSetupUrl: 'https://outbidfc.gumroad.com/l/custom-event-setup',
      supportEmail: 'support@outbidfc.app',
    });
    expect(proGumroadHtml).toContain('https://gumroad.com/js/gumroad.js');
    expect(proGumroadHtml).toContain('https://outbidfc.gumroad.com/l/creator-pro?wanted=true');
    expect(proGumroadHtml).toContain('https://outbidfc.gumroad.com/l/custom-event-setup?wanted=true');
    expect(proGumroadHtml).not.toMatch(/ghusharibnajam/i);
    expect(proGumroadHtml).not.toMatch(/localStorage/i);
  });
});

describe('Real-world auction deck, demand pruning & Accelerated Round', () => {
  const makeMgr = (id: string, squad: AcquiredPlayer[] = []): ManagerState => ({
    id,
    name: id,
    color: '#10b981',
    isHost: false,
    isBot: false,
    ready: true,
    connected: true,
    budget: 200,
    startingBudget: 200,
    stealTokens: 1,
    transferBanLots: 0,
    squad,
    totalSpent: 0,
    passedLotNumber: null,
  });

  it('builds marquee opening set, spaces GKs >= 4 lots apart, avoids 3x group streaks & zero duplicates', () => {
    const fcmMeta = getPoolById('fcm-weekly-meta')!;
    // Deterministic seeded PRNG
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    const deck = buildSmartDeck(fcmMeta.players, { formation: '4-4-2', totalLots: 36 }, 2, rng);
    expect(deck.length).toBeGreaterThanOrEqual(32);

    // Zero duplicate names across entire Main Round
    const names = deck.map((d) => normalizePlayerName(d.card.name));
    expect(new Set(names).size).toBe(deck.length);

    // Marquee opening lot is never a GK and is high OVR
    expect(deck[0].card.posGroup).not.toBe('GK');
    expect(deck[0].card.ovr).toBeGreaterThanOrEqual(122);

    // GK spacing >= 4 lots
    let lastGk = -10;
    for (let i = 0; i < deck.length; i += 1) {
      if (deck[i].card.posGroup === 'GK') {
        expect(i - lastGk, `GKs too close at ${lastGk} and ${i}`).toBeGreaterThanOrEqual(4);
        lastGk = i;
      }
    }

    // No 3+ consecutive cards of same posGroup
    for (let i = 2; i < deck.length; i += 1) {
      const same3 =
        deck[i].card.posGroup === deck[i - 1].card.posGroup &&
        deck[i].card.posGroup === deck[i - 2].card.posGroup;
      expect(same3, `3x streak of ${deck[i].card.posGroup} at index ${i}`).toBe(false);
    }

    // Strong Winter Wonders representation
    const winterCount = deck.filter((d) => d.card.rarity === 'winter').length;
    expect(winterCount).toBeGreaterThanOrEqual(14);
  });

  it('prunes ALL full position groups (GK + DEF) when remaining supply covers open slots and prefers exact role fit', () => {
    const fcmMeta = getPoolById('fcm-weekly-meta')!;
    const byPos = (pos: string) => fcmMeta.players.find((p) => p.position === pos)!;
    const mkSq = (cards: Array<{ slotIndex: number; slotLabel: string; card: PlayerCard }>): AcquiredPlayer[] =>
      cards.map((c, idx) => ({
        slotIndex: c.slotIndex,
        slotLabel: c.slotLabel,
        card: c.card,
        paid: 20,
        deal: 'FAIR',
        stolen: false,
        lotNumber: idx + 1,
      }));

    // Both managers have GK + all 4 DEF slots filled in 4-4-2, still need MID/ATT
    const gk = byPos('GK');
    const lb = byPos('LB');
    const rb = byPos('RB');
    const cb = byPos('CB');
    const filled = mkSq([
      { slotIndex: 0, slotLabel: 'GK', card: gk },
      { slotIndex: 1, slotLabel: 'LB', card: lb },
      { slotIndex: 2, slotLabel: 'LCB', card: cb },
      { slotIndex: 3, slotLabel: 'RCB', card: cb },
      { slotIndex: 4, slotLabel: 'RB', card: rb },
    ]);
    const managers = [makeMgr('m1', filled), makeMgr('m2', filled)];
    const mids = fcmMeta.players.filter((p) => p.posGroup === 'MID').slice(0, 8);
    const atts = fcmMeta.players.filter((p) => p.posGroup === 'ATT').slice(0, 6);
    const rawDeck = [
      { card: gk, isDiscounted: false },
      { card: lb, isDiscounted: false },
      { card: rb, isDiscounted: false },
      ...mids.map((card) => ({ card, isDiscounted: false })),
      ...atts.map((card) => ({ card, isDiscounted: false })),
    ];

    const res = pickNextDemandedLot(rawDeck, managers, '4-4-2');
    expect(res.nextItem?.card.posGroup).toBe('MID');
    expect(res.deck.some((d) => d.card.posGroup === 'GK')).toBe(false);
    expect(res.deck.some((d) => d.card.posGroup === 'DEF')).toBe(false);

    // Role-affinity preference: manager has LB filled, needs RB -> picks RB ahead of redundant LB
    const lbOnly = mkSq([
      { slotIndex: 0, slotLabel: 'GK', card: gk },
      { slotIndex: 1, slotLabel: 'LB', card: lb },
    ]);
    const roleDeck = [
      { card: { ...lb, id: 'lb-extra' }, isDiscounted: false },
      { card: { ...rb, id: 'rb-needed' }, isDiscounted: false },
    ];
    const rolePick = pickNextDemandedLot(roleDeck, [makeMgr('m1', lbOnly)], '4-4-2');
    expect(rolePick.nextItem?.card.position).toBe('RB');
  });

  it('runs Accelerated Round cleanly with unsold dedup and purges filled GK positions', () => {
    const fcmMeta = getPoolById('fcm-weekly-meta')!;
    const gk = fcmMeta.players.find((p) => p.posGroup === 'GK')!;
    const st = fcmMeta.players.find((p) => p.position === 'ST')!;
    const cm = fcmMeta.players.find((p) => p.position === 'CM')!;

    const managers = [
      makeMgr('m1', [{ slotIndex: 0, slotLabel: 'GK', card: gk, paid: 20, deal: 'FAIR', stolen: false, lotNumber: 1 }]),
      makeMgr('m2', [{ slotIndex: 0, slotLabel: 'GK', card: gk, paid: 20, deal: 'FAIR', stolen: false, lotNumber: 2 }]),
    ];

    const unsold = [
      { card: gk, isDiscounted: true, openingBidOverride: 10 },
      { card: st, isDiscounted: true, openingBidOverride: 15 },
      { card: st, isDiscounted: true, openingBidOverride: 15 }, // duplicate guard
      { card: cm, isDiscounted: true, openingBidOverride: 12 },
    ];
    const accel = buildAcceleratedDeck(unsold, managers, '4-3-3');
    expect(accel.map((x) => x.card.name)).toEqual([st.name, cm.name]);
    expect(accel.every((x) => x.isDiscounted)).toBe(true);
  });

  it("carries unified World's First positioning for both FC Mobile and EA FC 27", () => {
    const home = renderHomePage('https://outbidfc.app');
    const fcm = renderModePage('https://outbidfc.app', 'fc-mobile');
    const fc27 = renderModePage('https://outbidfc.app', 'fc-27');
    expect(home).toContain("World&apos;s First Free FC Mobile &amp; EA FC 27 Live Auction Arena");
    expect(home).toContain('fc-shield-icon');
    expect(home).toContain('fc-badge-icon-crest');
    expect(home).toContain('Pelé');
    expect(home).toContain('OutbidFC: Live Auction Stage for');
    expect(home).toContain('type="image/x-icon" href="https://outbidfc.app/favicon.ico"');
    expect(home).toContain('href="https://outbidfc.app/favicon-192.png"');
    expect(home).toContain('name="application-name" content="OutbidFC"');
    expect(renderRobotsTxt('https://outbidfc.app')).toContain('User-agent: Googlebot-Image');
    expect(fcm).toContain("World's First · FC Mobile Live Multiplayer Auction");
    expect(fc27).toContain("World's First · EA FC 27 Live Multiplayer Auction");
  });
});
