import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_CHAOS_CONFIG,
  DEFAULT_ROOM_CONFIG,
  MANAGER_COLORS,
  simulateAuctionSummary,
} from '../shared/config';
import {
  FORMATION_SLOTS,
  computeMaxBid,
  countOpenSlots,
  countOpenSlotsByGroup,
  evaluateSlotFit,
  findOpenSlot,
  formatMoney,
  getDealRating,
  optimizeSquadPlacement,
  swapSquadSlots,
} from '../shared/formations';
import { getPoolById } from '../data/pools';
import type {
  ActiveChaosEvent,
  ActiveLot,
  AuctionSummary,
  BidFeedEntry,
  ChaosEventType,
  ClientCreateRoomPayload,
  ClientWsMessage,
  ManagerState,
  PlayerCard,
  PublicRoomState,
  RedactedPlayerCard,
  RoomConfig,
  RoomPhase,
  ServerWsMessage,
} from '../shared/types';

interface StoredDeckItem {
  card: PlayerCard;
  isDiscounted: boolean;
  openingBidOverride?: number;
}

interface StoredRoomState {
  code: string;
  phase: RoomPhase;
  previousPhase: RoomPhase | null;
  createdAt: number;
  updatedAt: number;
  config: RoomConfig;
  managers: ManagerState[];
  tokens: Record<string, string>; // managerId -> secret token
  deck: StoredDeckItem[];
  customPlayers: PlayerCard[];
  lotIndex: number;
  totalDeckInitial: number;
  unsoldRequeued: number;
  activeLot: {
    lotNumber: number;
    card: PlayerCard;
    openingBid: number;
    currentBid: number;
    highestBidderId: string | null;
    highestBidderName: string | null;
    isMystery: boolean;
    isDiscounted: boolean;
    isDoubleValue: boolean;
    revealed: boolean;
    stealPrice: number | null;
    stolenById: string | null;
    stolenByName: string | null;
    originalWinnerId: string | null;
    originalWinnerName: string | null;
    statusText: string;
  } | null;
  activeEvent: ActiveChaosEvent | null;
  phaseEndsAt: number | null;
  remainingMsWhenPaused: number | null;
  nextBotTickAt: number | null;
  feed: BidFeedEntry[];
  summary: AuctionSummary | null;
}

interface WsAttachment {
  managerId: string | null;
  name: string;
  isSpectator: boolean;
  msgWindowStart?: number;
  msgCount?: number;
}

const BOT_NAMES = ['TacticBot', 'GafferAI', 'ScoutBot'];
const STEAL_WINDOW_MS = 6500;
const REVEAL_MS = 3200;
const EVENT_MS = 3600;
const MAX_FEED = 60;

function secureRandomFloat(): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] / 0xffffffff;
}

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  return Math.floor(secureRandomFloat() * maxExclusive);
}

function shuffleSecure<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function generateToken(): string {
  return `${crypto.randomUUID()}-${crypto.randomUUID().slice(0, 8)}`;
}

function tokensEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function normalizePlayerName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function isWinterCard(card: PlayerCard): boolean {
  return card.rarity === 'winter' || card.program.toLowerCase().includes('winter');
}

function sumOpenSlotsByGroup(managers: ManagerState[], formation: RoomConfig['formation']) {
  const totals = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const m of managers) {
    const c = countOpenSlotsByGroup(m.squad, formation);
    totals.GK += c.GK;
    totals.DEF += c.DEF;
    totals.MID += c.MID;
    totals.ATT += c.ATT;
  }
  return totals;
}

function sanitizeName(raw: string | undefined, fallback: string): string {
  const cleaned = String(raw ?? '').replace(/[<>]/g, '').trim().slice(0, 22);
  return cleaned || fallback;
}

function normalizeConfig(input: Partial<RoomConfig> | undefined): RoomConfig {
  const mode = input?.mode === 'fc-27' ? 'fc-27' : 'fc-mobile';
  const defaultPoolId = mode === 'fc-27' ? 'fc27-world-cup' : 'fcm-weekly-meta';
  const candidatePool = input?.poolId ? getPoolById(input.poolId) : null;
  const isCustom = input?.poolId === 'custom';
  const pool = isCustom ? null : candidatePool && candidatePool.mode === mode ? candidatePool : getPoolById(defaultPoolId);

  const chaosTypes = {
    ...DEFAULT_CHAOS_CONFIG.types,
    ...(input?.chaos?.types ?? {}),
  };

  return {
    ...DEFAULT_ROOM_CONFIG,
    mode,
    poolId: isCustom ? 'custom' : pool?.id ?? defaultPoolId,
    poolName: isCustom ? 'Custom Imported Pool' : pool?.name ?? 'Curated Pool',
    formation:
      input?.formation && ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2'].includes(input.formation)
        ? input.formation
        : '4-3-3',
    startingBudget: Math.max(80, Math.min(800, Math.round(Number(input?.startingBudget ?? pool?.defaultBudget ?? 250)))),
    bidTimerSec: Math.max(6, Math.min(30, Math.round(Number(input?.bidTimerSec ?? 12)))),
    bidIncrement: Math.max(1, Math.min(25, Math.round(Number(input?.bidIncrement ?? pool?.defaultIncrement ?? 5)))),
    minReservePerSlot: Math.max(1, Math.min(20, Math.round(Number(input?.minReservePerSlot ?? pool?.defaultReserve ?? 5)))),
    totalLots: Math.max(11, Math.min(80, Math.round(Number(input?.totalLots ?? 36)))),
    mysteryEnabled: Boolean(input?.mysteryEnabled ?? true),
    mysteryChance: Math.max(0.05, Math.min(0.8, Number(input?.mysteryChance ?? 0.25))),
    stealTokens: Math.max(0, Math.min(3, Math.round(Number(input?.stealTokens ?? 1)))),
    priceDropEnabled: Boolean(input?.priceDropEnabled ?? true),
    priceDropPercent: Math.max(10, Math.min(50, Math.round(Number(input?.priceDropPercent ?? 25)))),
    botCount: Math.max(0, Math.min(3, Math.round(Number(input?.botCount ?? 2)))),
    chaos: {
      enabled: Boolean(input?.chaos?.enabled ?? true),
      frequency:
        input?.chaos?.frequency === 'low' || input?.chaos?.frequency === 'high'
          ? input.chaos.frequency
          : 'medium',
      types: chaosTypes,
    },
    proBrandName: input?.proBrandName ? String(input.proBrandName).replace(/[<>]/g, '').trim().slice(0, 28) : undefined,
    hideWatermark: Boolean(input?.hideWatermark ?? false),
  };
}

export class AuctionRoom extends DurableObject<Env> {
  private state: StoredRoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          data TEXT NOT NULL
        )
      `);
      const rows = this.ctx.storage.sql
        .exec<{ data: string }>('SELECT data FROM room_state WHERE id = 1')
        .toArray();
      if (rows.length > 0) {
        try {
          this.state = JSON.parse(rows[0].data) as StoredRoomState;
        } catch {
          this.state = null;
        }
      }
    });
  }

  private saveState(next: StoredRoomState): void {
    next.updatedAt = Date.now();
    this.state = next;
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO room_state (id, data) VALUES (1, ?)',
      JSON.stringify(next),
    );
  }

  private getState(): StoredRoomState | null {
    if (this.state) return this.state;
    const rows = this.ctx.storage.sql
      .exec<{ data: string }>('SELECT data FROM room_state WHERE id = 1')
      .toArray();
    if (rows.length > 0) {
      this.state = JSON.parse(rows[0].data) as StoredRoomState;
    }
    return this.state;
  }

  private pushFeed(
    s: StoredRoomState,
    entry: Omit<BidFeedEntry, 'id' | 'ts'>,
  ): void {
    s.feed.unshift({
      ...entry,
      id: crypto.randomUUID().slice(0, 8),
      ts: Date.now(),
    });
    if (s.feed.length > MAX_FEED) {
      s.feed.length = MAX_FEED;
    }
  }

  private toPublicState(s: StoredRoomState): PublicRoomState {
    let activeLot: ActiveLot | null = null;
    if (s.activeLot) {
      const shouldRedact =
        s.activeLot.isMystery && !s.activeLot.revealed && s.phase === 'bidding';
      const redacted: RedactedPlayerCard = {
        id: s.activeLot.card.id,
        posGroup: s.activeLot.card.posGroup,
        position: s.activeLot.card.position,
        rarity: s.activeLot.card.rarity,
        isMystery: true,
      };
      activeLot = {
        lotNumber: s.activeLot.lotNumber,
        card: shouldRedact ? redacted : s.activeLot.card,
        revealedCard: shouldRedact ? undefined : s.activeLot.card,
        openingBid: s.activeLot.openingBid,
        currentBid: s.activeLot.currentBid,
        highestBidderId: s.activeLot.highestBidderId,
        highestBidderName: s.activeLot.highestBidderName,
        isMystery: s.activeLot.isMystery,
        isDiscounted: s.activeLot.isDiscounted,
        isDoubleValue: s.activeLot.isDoubleValue,
        revealed: s.activeLot.revealed,
        stealPrice: s.activeLot.stealPrice,
        stolenById: s.activeLot.stolenById,
        stolenByName: s.activeLot.stolenByName,
        originalWinnerId: s.activeLot.originalWinnerId,
        originalWinnerName: s.activeLot.originalWinnerName,
        statusText: s.activeLot.statusText,
      };
    }

    const spectators = this.ctx
      .getWebSockets()
      .filter((ws) => (ws.deserializeAttachment() as WsAttachment | null)?.isSpectator)
      .length;

    return {
      code: s.code,
      phase: s.phase,
      previousPhase: s.previousPhase,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      serverTime: Date.now(),
      config: s.config,
      managers: s.managers,
      spectatorCount: spectators,
      lotIndex: s.lotIndex,
      totalDeck:
        s.phase === 'lobby'
          ? s.config.totalLots
          : Math.max(s.lotIndex, s.lotIndex + s.deck.length),
      unsoldRequeued: s.unsoldRequeued,
      activeLot,
      activeEvent: s.activeEvent,
      phaseEndsAt: s.phaseEndsAt,
      remainingMsWhenPaused: s.remainingMsWhenPaused,
      feed: s.feed.slice(0, 30),
      summary: s.summary,
      customPoolCount: s.customPlayers.length,
    };
  }

  private broadcastState(excludeWs?: WebSocket): void {
    const s = this.getState();
    if (!s) return;
    const msg: ServerWsMessage = { type: 'state', state: this.toPublicState(s) };
    const raw = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      try {
        ws.send(raw);
      } catch {
        // Ignore stale sockets
      }
    }
  }

  private sendTo(ws: WebSocket, msg: ServerWsMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Ignore closed socket
    }
  }

  private buildDeck(
    config: RoomConfig,
    customPlayers: PlayerCard[],
    managerCount = 2,
  ): StoredDeckItem[] {
    const rawSource =
      config.poolId === 'custom' && customPlayers.length >= 4
        ? customPlayers
        : (getPoolById(config.poolId)?.players ?? getPoolById('fcm-weekly-meta')?.players ?? []);

    // Deduplicate strictly by normalized player name (preferring Winter Wonders cards if duplicate exists)
    const dedupMap = new Map<string, PlayerCard>();
    for (const card of shuffleSecure(rawSource)) {
      const key = normalizePlayerName(card.name);
      const existing = dedupMap.get(key);
      if (!existing || (isWinterCard(card) && !isWinterCard(existing))) {
        dedupMap.set(key, card);
      }
    }
    const sourcePlayers = [...dedupMap.values()];

    // Helper: pick cards within a group giving strong share to Winter Wonders when present
    const pickGroup = (cards: PlayerCard[], limit: number): PlayerCard[] => {
      if (limit <= 0 || cards.length === 0) return [];
      const winter = shuffleSecure(cards.filter(isWinterCard));
      const others = shuffleSecure(cards.filter((c) => !isWinterCard(c)));
      if (winter.length === 0) return others.slice(0, limit);
      const desiredWinter = Math.min(winter.length, Math.max(1, Math.ceil(limit * 0.52)));
      const out = [...winter.slice(0, desiredWinter)];
      out.push(...others.slice(0, Math.max(0, limit - out.length)));
      if (out.length < limit) {
        out.push(...winter.slice(desiredWinter, desiredWinter + (limit - out.length)));
      }
      return shuffleSecure(out);
    };

    const byGroup: Record<'GK' | 'DEF' | 'MID' | 'ATT', PlayerCard[]> = {
      GK: sourcePlayers.filter((p) => p.posGroup === 'GK'),
      DEF: sourcePlayers.filter((p) => p.posGroup === 'DEF'),
      MID: sourcePlayers.filter((p) => p.posGroup === 'MID'),
      ATT: sourcePlayers.filter((p) => p.posGroup === 'ATT'),
    };

    // Realistic formation- & manager-aware quotas
    const formSlots = FORMATION_SLOTS[config.formation] ?? FORMATION_SLOTS['4-3-3'];
    const formCounts = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
    for (const sl of formSlots) formCounts[sl.posGroup] += 1;

    const neededGk = Math.min(
      byGroup.GK.length,
      Math.max(managerCount + 1, Math.ceil(managerCount * 1.4)),
    );
    const outfieldTarget = Math.min(
      sourcePlayers.length - neededGk,
      Math.max(managerCount * 10, Math.min(config.totalLots, sourcePlayers.length) - neededGk),
    );
    const totalOutfieldSlots = formCounts.DEF + formCounts.MID + formCounts.ATT;
    const targetDef = Math.min(
      byGroup.DEF.length,
      Math.max(managerCount * formCounts.DEF, Math.round((outfieldTarget * formCounts.DEF) / totalOutfieldSlots)),
    );
    const targetMid = Math.min(
      byGroup.MID.length,
      Math.max(managerCount * formCounts.MID, Math.round((outfieldTarget * formCounts.MID) / totalOutfieldSlots)),
    );
    const targetAtt = Math.min(
      byGroup.ATT.length,
      Math.max(managerCount * formCounts.ATT, outfieldTarget - targetDef - targetMid),
    );

    const selected: PlayerCard[] = [
      ...pickGroup(byGroup.GK, neededGk),
      ...pickGroup(byGroup.DEF, targetDef),
      ...pickGroup(byGroup.MID, targetMid),
      ...pickGroup(byGroup.ATT, targetAtt),
    ];

    const usedKeys = new Set(selected.map((c) => normalizePlayerName(c.name)));
    const maxTotal = Math.min(sourcePlayers.length, Math.max(config.totalLots, managerCount * 11 + 3));
    if (selected.length < maxTotal) {
      const leftoverOutfield = shuffleSecure(
        sourcePlayers.filter((p) => p.posGroup !== 'GK' && !usedKeys.has(normalizePlayerName(p.name))),
      );
      selected.push(...leftoverOutfield.slice(0, maxTotal - selected.length));
    }

    // Anti-streak interleaving:
    // - Never 2 GKs within 4 lots of each other
    // - Never 3+ cards of the same posGroup consecutively
    // - Spread Winter Wonders cards evenly across the deck
    const remaining = [...selected];
    const ordered: PlayerCard[] = [];
    let lastGkIdx = -10;

    while (remaining.length > 0) {
      const prev1 = ordered[ordered.length - 1]?.posGroup;
      const prev2 = ordered[ordered.length - 2]?.posGroup;
      const prevWinter = ordered[ordered.length - 1] ? isWinterCard(ordered[ordered.length - 1]) : false;
      const needMoreSpacing = ordered.length - lastGkIdx < 4;

      let pool = remaining.filter((c) => {
        if (c.posGroup === 'GK' && needMoreSpacing) return false;
        if (prev1 && prev2 && prev1 === prev2 && c.posGroup === prev1) return false;
        return true;
      });
      if (pool.length === 0) {
        pool = remaining.filter((c) => !(c.posGroup === 'GK' && ordered.length - lastGkIdx < 2));
      }
      if (pool.length === 0) pool = remaining;

      // Alternate event freshness gently when Winter Wonders cards are available
      const altPool = pool.filter((c) => isWinterCard(c) !== prevWinter);
      const pickFrom = altPool.length > 0 && secureRandomFloat() < 0.72 ? altPool : pool;

      // Slightly bias against picking GK right at lot 1 unless small deck
      const nonGk = pickFrom.filter((c) => c.posGroup !== 'GK');
      const finalPool = ordered.length === 0 && nonGk.length > 0 ? nonGk : pickFrom;

      const chosen = finalPool[secureRandomInt(finalPool.length)];
      ordered.push(chosen);
      if (chosen.posGroup === 'GK') lastGkIdx = ordered.length - 1;
      const idx = remaining.indexOf(chosen);
      if (idx >= 0) remaining.splice(idx, 1);
    }

    return ordered.map((card) => ({
      card,
      isDiscounted: false,
    }));
  }

  private ensureBots(s: StoredRoomState): void {
    s.managers = s.managers.filter((m) => !m.isBot);
    const maxTotal = 8;
    const allowedBots = Math.min(s.config.botCount, Math.max(0, maxTotal - s.managers.length));
    for (let i = 0; i < allowedBots; i += 1) {
      const botId = `bot-${i + 1}-${crypto.randomUUID().slice(0, 4)}`;
      s.managers.push({
        id: botId,
        name: BOT_NAMES[i] ?? `Bot ${i + 1}`,
        color: MANAGER_COLORS[(s.managers.length) % MANAGER_COLORS.length],
        isHost: false,
        isBot: true,
        ready: true,
        connected: true,
        budget: s.config.startingBudget,
        startingBudget: s.config.startingBudget,
        stealTokens: s.config.stealTokens,
        transferBanLots: 0,
        squad: [],
        totalSpent: 0,
        passedLotNumber: null,
      });
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path.endsWith('/init') && request.method === 'POST') {
      const body = (await request.json()) as ClientCreateRoomPayload & { code: string };
      const existing = this.getState();
      if (existing) {
        return Response.json({ error: 'Room code already exists' }, { status: 409 });
      }
      const code = body.code.toUpperCase();
      const customPlayers = Array.isArray(body.customPlayers)
        ? body.customPlayers.slice(0, 120)
        : [];
      const config = normalizeConfig({
        ...body.config,
        poolId: customPlayers.length >= 4 ? 'custom' : body.config?.poolId,
      });

      const hostId = `mgr-${crypto.randomUUID().slice(0, 8)}`;
      const hostToken = generateToken();
      const hostName = sanitizeName(body.hostName, 'Host');

      const state: StoredRoomState = {
        code,
        phase: 'lobby',
        previousPhase: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        config,
        managers: [
          {
            id: hostId,
            name: hostName,
            color: MANAGER_COLORS[0],
            isHost: true,
            isBot: false,
            ready: true,
            connected: false,
            budget: config.startingBudget,
            startingBudget: config.startingBudget,
            stealTokens: config.stealTokens,
            transferBanLots: 0,
            squad: [],
            totalSpent: 0,
            passedLotNumber: null,
          },
        ],
        tokens: { [hostId]: hostToken },
        deck: [],
        customPlayers,
        lotIndex: 0,
        totalDeckInitial: config.totalLots,
        unsoldRequeued: 0,
        activeLot: null,
        activeEvent: null,
        phaseEndsAt: null,
        remainingMsWhenPaused: null,
        nextBotTickAt: null,
        feed: [],
        summary: null,
      };
      this.ensureBots(state);
      this.pushFeed(state, {
        kind: 'system',
        text: `Room ${code} opened by ${hostName} (${config.poolName}).`,
      });
      this.saveState(state);
      return Response.json({
        code,
        hostId,
        hostToken,
        state: this.toPublicState(state),
      });
    }

    if (path.endsWith('/state') && request.method === 'GET') {
      const s = this.getState();
      if (!s) {
        return Response.json({ error: 'Room not found' }, { status: 404 });
      }
      return Response.json(this.toPublicState(s));
    }

    if (path.endsWith('/ws')) {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const s = this.getState();
      if (!s) {
        return new Response('Room not found', { status: 404 });
      }
      if (this.ctx.getWebSockets().length >= 40) {
        return new Response('Room connection limit reached', { status: 429 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      const attachment: WsAttachment = {
        managerId: null,
        name: 'Guest',
        isSpectator: true,
      };
      server.serializeAttachment(attachment);
      this.sendTo(server, {
        type: 'welcome',
        managerId: null,
        token: null,
        isSpectator: true,
        state: this.toPublicState(s),
      });
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const s = this.getState();
    if (!s) {
      this.sendTo(ws, { type: 'error', message: 'Room no longer exists.' });
      return;
    }
    const rawLen = typeof raw === 'string' ? raw.length : raw.byteLength;
    if (rawLen > 8192) {
      this.sendTo(ws, { type: 'error', message: 'Message payload too large.' });
      return;
    }
    const att = (ws.deserializeAttachment() as WsAttachment | null) ?? {
      managerId: null,
      name: 'Guest',
      isSpectator: true,
    };
    const nowMs = Date.now();
    const winStart = att.msgWindowStart ?? nowMs;
    const withinWin = nowMs - winStart < 2000;
    const nextCount = withinWin ? (att.msgCount ?? 0) + 1 : 1;
    att.msgWindowStart = withinWin ? winStart : nowMs;
    att.msgCount = nextCount;
    ws.serializeAttachment(att);
    if (nextCount > 25) {
      this.sendTo(ws, { type: 'error', message: 'Slow down — too many actions sent.' });
      return;
    }

    let msg: ClientWsMessage;
    try {
      const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
      msg = JSON.parse(text) as ClientWsMessage;
    } catch {
      this.sendTo(ws, { type: 'error', message: 'Invalid message payload.' });
      return;
    }

    switch (msg.type) {
      case 'join': {
        if (msg.spectate) {
          ws.serializeAttachment({
            managerId: null,
            name: sanitizeName(msg.name, 'Spectator'),
            isSpectator: true,
          });
          this.sendTo(ws, {
            type: 'welcome',
            managerId: null,
            token: null,
            isSpectator: true,
            state: this.toPublicState(s),
          });
          this.broadcastState(ws);
          return;
        }

        // Reconnect existing manager if token matches
        if (msg.managerId && msg.token && s.tokens[msg.managerId]) {
          if (tokensEqual(s.tokens[msg.managerId], msg.token)) {
            const mgr = s.managers.find((m) => m.id === msg.managerId);
            if (mgr) {
              mgr.connected = true;
              ws.serializeAttachment({
                managerId: mgr.id,
                name: mgr.name,
                isSpectator: false,
              });
              this.saveState(s);
              this.sendTo(ws, {
                type: 'welcome',
                managerId: mgr.id,
                token: msg.token,
                isSpectator: false,
                state: this.toPublicState(s),
              });
              this.broadcastState(ws);
              return;
            }
          }
        }

        // New manager join (lobby only, or spectate if auction started)
        if (s.phase !== 'lobby') {
          ws.serializeAttachment({
            managerId: null,
            name: sanitizeName(msg.name, 'Spectator'),
            isSpectator: true,
          });
          this.sendTo(ws, {
            type: 'welcome',
            managerId: null,
            token: null,
            isSpectator: true,
            state: this.toPublicState(s),
          });
          this.sendTo(ws, {
            type: 'error',
            message: 'Auction already started — joined as Spectator.',
          });
          this.broadcastState(ws);
          return;
        }

        const humans = s.managers.filter((m) => !m.isBot);
        if (humans.length >= 8) {
          this.sendTo(ws, { type: 'error', message: 'Room is full (max 8 managers).' });
          return;
        }
        const newId = `mgr-${crypto.randomUUID().slice(0, 8)}`;
        const newToken = generateToken();
        const name = sanitizeName(msg.name, `Manager ${humans.length + 1}`);
        s.managers.push({
          id: newId,
          name,
          color: MANAGER_COLORS[s.managers.length % MANAGER_COLORS.length],
          isHost: false,
          isBot: false,
          ready: true,
          connected: true,
          budget: s.config.startingBudget,
          startingBudget: s.config.startingBudget,
          stealTokens: s.config.stealTokens,
          transferBanLots: 0,
          squad: [],
          totalSpent: 0,
          passedLotNumber: null,
        });
        s.tokens[newId] = newToken;
        this.ensureBots(s);
        this.pushFeed(s, { kind: 'system', text: `${name} joined the auction lobby.` });
        ws.serializeAttachment({ managerId: newId, name, isSpectator: false });
        this.saveState(s);
        this.sendTo(ws, {
          type: 'welcome',
          managerId: newId,
          token: newToken,
          isSpectator: false,
          state: this.toPublicState(s),
        });
        this.broadcastState(ws);
        return;
      }

      case 'ready': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr || s.phase !== 'lobby') return;
        mgr.ready = Boolean(msg.ready);
        this.saveState(s);
        this.broadcastState();
        return;
      }

      case 'updateConfig': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr?.isHost || s.phase !== 'lobby') return;
        s.config = normalizeConfig({
          ...s.config,
          ...msg.patch,
          chaos: {
            ...s.config.chaos,
            ...(msg.patch.chaos ?? {}),
            types: {
              ...s.config.chaos.types,
              ...(msg.patch.chaos?.types ?? {}),
            },
          },
        });
        for (const m of s.managers) {
          m.budget = s.config.startingBudget;
          m.startingBudget = s.config.startingBudget;
          m.stealTokens = s.config.stealTokens;
        }
        this.ensureBots(s);
        this.saveState(s);
        this.broadcastState();
        return;
      }

      case 'startAuction': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr?.isHost || s.phase !== 'lobby') return;
        if (s.managers.length < 2) {
          this.sendTo(ws, {
            type: 'error',
            message: 'Need at least 2 managers (or enable AI bots) to start.',
          });
          return;
        }
        s.deck = this.buildDeck(s.config, s.customPlayers, s.managers.length);
        s.totalDeckInitial = s.deck.length;
        s.lotIndex = 0;
        s.unsoldRequeued = 0;
        s.summary = null;
        for (const m of s.managers) {
          m.budget = s.config.startingBudget;
          m.startingBudget = s.config.startingBudget;
          m.stealTokens = s.config.stealTokens;
          m.transferBanLots = 0;
          m.squad = [];
          m.totalSpent = 0;
          m.passedLotNumber = null;
        }
        this.pushFeed(s, {
          kind: 'system',
          text: `Auction live! ${s.deck.length} players entering the ring.`,
        });
        this.advanceToNextLot(s, true);
        this.saveState(s);
        await this.scheduleNextAlarm(s);
        this.broadcastState();
        return;
      }

      case 'bid': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr) return;
        const result = this.placeBid(s, mgr, Math.round(Number(msg.amount)));
        if (!result.ok) {
          this.sendTo(ws, { type: 'error', message: result.error });
          return;
        }
        this.saveState(s);
        await this.scheduleNextAlarm(s);
        this.broadcastState();
        return;
      }

      case 'pass': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr || s.phase !== 'bidding' || !s.activeLot) return;
        if (s.activeLot.highestBidderId === mgr.id) {
          this.sendTo(ws, { type: 'error', message: 'You currently hold the highest bid.' });
          return;
        }
        mgr.passedLotNumber = s.activeLot.lotNumber;
        this.pushFeed(s, { kind: 'system', actor: mgr.name, text: `${mgr.name} passed.` });

        // Fast-close lot if every other eligible human manager has passed (or leads) and no bot can bid
        const lot = s.activeLot;
        const minNext =
          lot.highestBidderId === null ? lot.openingBid : lot.currentBid + s.config.bidIncrement;
        const someoneStillActive = s.managers.some((m) => {
          if (m.id === lot.highestBidderId) return false;
          if (m.transferBanLots > 0) return false;
          if (m.passedLotNumber === lot.lotNumber) return false;
          if (!evaluateSlotFit(m.squad, s.config.formation, lot.card).canFit) return false;
          const max = computeMaxBid(
            m.budget,
            m.squad,
            s.config.formation,
            s.config.minReservePerSlot,
          );
          if (minNext > max) return false;
          return true;
        });
        if (!someoneStillActive && s.phaseEndsAt && s.phaseEndsAt - Date.now() > 1800) {
          s.phaseEndsAt = Date.now() + 1800;
          s.nextBotTickAt = null;
          await this.scheduleNextAlarm(s);
        }

        this.saveState(s);
        this.broadcastState();
        return;
      }

      case 'steal': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr) return;
        const res = this.executeSteal(s, mgr);
        if (!res.ok) {
          this.sendTo(ws, { type: 'error', message: res.error });
          return;
        }
        this.saveState(s);
        await this.scheduleNextAlarm(s);
        this.broadcastState();
        return;
      }

      case 'skipLot': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr?.isHost) return;
        if (s.phase === 'bidding' || s.phase === 'steal' || s.phase === 'event') {
          this.handlePhaseExpired(s);
          this.saveState(s);
          await this.scheduleNextAlarm(s);
          this.broadcastState();
        }
        return;
      }

      case 'pauseToggle': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr?.isHost) return;
        if (s.phase === 'paused' && s.previousPhase) {
          s.phase = s.previousPhase;
          s.previousPhase = null;
          s.phaseEndsAt = Date.now() + (s.remainingMsWhenPaused ?? 5000);
          s.remainingMsWhenPaused = null;
          s.nextBotTickAt = s.phase === 'bidding' ? Date.now() + 1200 : null;
          this.pushFeed(s, { kind: 'system', text: 'Auction resumed.' });
        } else if (s.phase === 'bidding' || s.phase === 'steal' || s.phase === 'event' || s.phase === 'reveal') {
          s.previousPhase = s.phase;
          s.remainingMsWhenPaused = Math.max(1000, (s.phaseEndsAt ?? Date.now() + 5000) - Date.now());
          s.phase = 'paused';
          s.phaseEndsAt = null;
          s.nextBotTickAt = null;
          this.pushFeed(s, { kind: 'system', text: 'Auction paused by host.' });
        }
        this.saveState(s);
        await this.scheduleNextAlarm(s);
        this.broadcastState();
        return;
      }

      case 'finishEarly': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr?.isHost) return;
        this.finishAuction(s);
        this.saveState(s);
        await this.ctx.storage.deleteAlarm();
        this.broadcastState();
        return;
      }

      case 'restart': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr?.isHost) return;
        s.phase = 'lobby';
        s.previousPhase = null;
        s.activeLot = null;
        s.activeEvent = null;
        s.phaseEndsAt = null;
        s.remainingMsWhenPaused = null;
        s.nextBotTickAt = null;
        s.summary = null;
        s.lotIndex = 0;
        s.unsoldRequeued = 0;
        s.deck = [];
        for (const m of s.managers) {
          m.budget = s.config.startingBudget;
          m.startingBudget = s.config.startingBudget;
          m.stealTokens = s.config.stealTokens;
          m.transferBanLots = 0;
          m.squad = [];
          m.totalSpent = 0;
          m.passedLotNumber = null;
        }
        this.pushFeed(s, { kind: 'system', text: 'Room reset to lobby by host.' });
        this.saveState(s);
        await this.ctx.storage.deleteAlarm();
        this.broadcastState();
        return;
      }

      case 'swapSlots': {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (!mgr) return;
        const fromSlot = Math.round(Number(msg.fromSlot));
        const toSlot = Math.round(Number(msg.toSlot));
        const res = swapSquadSlots(mgr.squad, s.config.formation, fromSlot, toSlot);
        if (!res.ok) {
          this.sendTo(ws, { type: 'error', message: res.error });
          return;
        }
        mgr.squad = res.squad;
        this.saveState(s);
        this.broadcastState();
        return;
      }

      case 'chat': {
        const text = String(msg.text ?? '').replace(/[<>]/g, '').trim().slice(0, 120);
        if (!text) return;
        this.pushFeed(s, { kind: 'chat', actor: att.name, text });
        this.saveState(s);
        this.broadcastState();
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const s = this.getState();
    if (!s) return;
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att?.managerId) {
      const stillOpen = this.ctx
        .getWebSockets()
        .some(
          (sock) =>
            sock !== ws &&
            (sock.deserializeAttachment() as WsAttachment | null)?.managerId === att.managerId,
        );
      if (!stillOpen) {
        const mgr = s.managers.find((m) => m.id === att.managerId);
        if (mgr) {
          mgr.connected = false;
          this.saveState(s);
        }
      }
    }
    this.broadcastState();
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  private placeBid(
    s: StoredRoomState,
    mgr: ManagerState,
    amount: number,
  ): { ok: true } | { ok: false; error: string } {
    if (s.phase !== 'bidding' || !s.activeLot) {
      return { ok: false, error: 'Bidding is not currently active.' };
    }
    if (mgr.transferBanLots > 0) {
      return { ok: false, error: `Transfer banned for ${mgr.transferBanLots} more lot(s).` };
    }
    if (s.activeLot.highestBidderId === mgr.id) {
      return { ok: false, error: 'You already hold the highest bid.' };
    }
    const fit = evaluateSlotFit(mgr.squad, s.config.formation, s.activeLot.card);
    if (!fit.canFit) {
      return { ok: false, error: 'No valid slot left for this position.' };
    }
    const minRequired =
      s.activeLot.highestBidderId === null
        ? s.activeLot.openingBid
        : s.activeLot.currentBid + s.config.bidIncrement;

    if (!Number.isFinite(amount) || amount < minRequired) {
      return { ok: false, error: `Minimum bid is ${formatMoney(minRequired)}.` };
    }

    const maxAllowed = computeMaxBid(
      mgr.budget,
      mgr.squad,
      s.config.formation,
      s.config.minReservePerSlot,
    );
    if (amount > maxAllowed) {
      return {
        ok: false,
        error: `Max bid is ${formatMoney(maxAllowed)} (reserving ${formatMoney(s.config.minReservePerSlot)}/empty slot).`,
      };
    }

    s.activeLot.currentBid = amount;
    s.activeLot.highestBidderId = mgr.id;
    s.activeLot.highestBidderName = mgr.name;
    s.activeLot.statusText = `${mgr.name} leads at ${formatMoney(amount)}`;
    mgr.passedLotNumber = null;

    // Anti-snipe timer reset
    const now = Date.now();
    const minResetMs = Math.min(s.config.bidTimerSec * 1000, Math.max(5500, s.config.bidTimerSec * 650));
    if (!s.phaseEndsAt || s.phaseEndsAt - now < minResetMs) {
      s.phaseEndsAt = now + minResetMs;
    }
    s.nextBotTickAt = now + 900 + secureRandomInt(1100);

    this.pushFeed(s, {
      kind: 'bid',
      actor: mgr.name,
      amount,
      text: `${mgr.name} bid ${formatMoney(amount)}`,
    });
    return { ok: true };
  }

  private executeSteal(
    s: StoredRoomState,
    mgr: ManagerState,
  ): { ok: true } | { ok: false; error: string } {
    if (s.phase !== 'steal' || !s.activeLot) {
      return { ok: false, error: 'Steal window is closed.' };
    }
    if (mgr.stealTokens <= 0) {
      return { ok: false, error: 'You have no steal tokens left.' };
    }
    if (mgr.id === s.activeLot.originalWinnerId) {
      return { ok: false, error: 'You already won this player.' };
    }
    if (mgr.transferBanLots > 0) {
      return { ok: false, error: 'Cannot steal while Transfer Banned.' };
    }
    const stealPrice = s.activeLot.stealPrice ?? Math.ceil(s.activeLot.currentBid * 1.15);
    const maxAllowed = computeMaxBid(
      mgr.budget,
      mgr.squad,
      s.config.formation,
      s.config.minReservePerSlot,
    );
    if (stealPrice > maxAllowed) {
      return {
        ok: false,
        error: `Need ${formatMoney(stealPrice)} available (max ${formatMoney(maxAllowed)}).`,
      };
    }
    const fit = evaluateSlotFit(mgr.squad, s.config.formation, s.activeLot.card);
    if (!fit.canFit) {
      return { ok: false, error: 'No valid slot left in your XI for this player.' };
    }

    // Hijack lot!
    const victimName = s.activeLot.originalWinnerName ?? 'Winner';
    mgr.stealTokens -= 1;
    s.activeLot.stolenById = mgr.id;
    s.activeLot.stolenByName = mgr.name;
    s.activeLot.highestBidderId = mgr.id;
    s.activeLot.highestBidderName = mgr.name;
    s.activeLot.currentBid = stealPrice;
    s.activeLot.revealed = true;
    s.activeLot.statusText = `STOLEN by ${mgr.name} from ${victimName} for ${formatMoney(stealPrice)}!`;

    this.pushFeed(s, {
      kind: 'steal',
      actor: mgr.name,
      amount: stealPrice,
      text: `${mgr.name} triggered a STEAL on ${s.activeLot.card.name} for ${formatMoney(stealPrice)}!`,
    });

    this.finalizeLotWinner(s, true);
    return { ok: true };
  }

  private finalizeLotWinner(s: StoredRoomState, wasStolen: boolean): void {
    const lot = s.activeLot;
    if (!lot) return;
    lot.revealed = true;
    const winner = s.managers.find((m) => m.id === lot.highestBidderId);

    if (winner) {
      const slot = findOpenSlot(winner.squad, s.config.formation, lot.card.posGroup, true);
      if (slot) {
        const deal = getDealRating(lot.currentBid, lot.card.baseValue);
        winner.budget = Math.max(0, winner.budget - lot.currentBid);
        winner.totalSpent += lot.currentBid;
        winner.squad.push({
          slotIndex: slot.index,
          slotLabel: slot.label,
          card: lot.card,
          paid: lot.currentBid,
          deal,
          stolen: wasStolen,
          isDoubleValue: lot.isDoubleValue,
          lotNumber: lot.lotNumber,
        });
        winner.squad = optimizeSquadPlacement(winner.squad, s.config.formation);
        if (!wasStolen) {
          lot.statusText = `SOLD to ${winner.name} for ${formatMoney(lot.currentBid)}!`;
          this.pushFeed(s, {
            kind: 'sold',
            actor: winner.name,
            amount: lot.currentBid,
            text: `${lot.card.name} (${lot.card.ovr}) sold to ${winner.name} for ${formatMoney(lot.currentBid)}`,
          });
        }
      }
    } else {
      // Unsold lot — smart price-cut re-queue only if someone still naturally needs this position group
      const openByGroup = sumOpenSlotsByGroup(s.managers, s.config.formation);
      const stillNeeded = openByGroup[lot.card.posGroup] > 0;
      if (s.config.priceDropEnabled && !lot.isDiscounted && stillNeeded && s.deck.length >= 2) {
        const discounted = Math.max(
          s.config.minReservePerSlot,
          Math.round(lot.openingBid * (1 - s.config.priceDropPercent / 100)),
        );
        const minGap = Math.min(s.deck.length, 6);
        const maxGap = Math.min(s.deck.length, Math.max(minGap, Math.min(10, Math.floor(s.deck.length * 0.65))));
        const insertAt = minGap + (maxGap > minGap ? secureRandomInt(maxGap - minGap + 1) : 0);
        s.deck.splice(insertAt, 0, {
          card: lot.card,
          isDiscounted: true,
          openingBidOverride: discounted,
        });
        s.unsoldRequeued += 1;
        lot.statusText = `UNSOLD — returning later with ${s.config.priceDropPercent}% Price Cut (${formatMoney(discounted)})`;
        this.pushFeed(s, {
          kind: 'unsold',
          text: `${lot.card.name} went unsold — re-queued later at ${formatMoney(discounted)}.`,
        });
      } else {
        lot.statusText = 'UNSOLD — passed over.';
        this.pushFeed(s, {
          kind: 'unsold',
          text: `${lot.card.name} went unsold.`,
        });
      }
    }

    s.phase = 'reveal';
    s.phaseEndsAt = Date.now() + REVEAL_MS;
    s.nextBotTickAt = null;
  }

  private rollChaosEvent(s: StoredRoomState): ActiveChaosEvent | null {
    if (!s.config.chaos.enabled || s.lotIndex < 2) return null;
    const chance =
      s.config.chaos.frequency === 'high'
        ? 0.42
        : s.config.chaos.frequency === 'low'
          ? 0.14
          : 0.26;
    if (secureRandomFloat() > chance) return null;

    const enabledTypes = (Object.keys(s.config.chaos.types) as ChaosEventType[]).filter(
      (t) => s.config.chaos.types[t],
    );
    if (enabledTypes.length === 0) return null;
    const picked = enabledTypes[secureRandomInt(enabledTypes.length)];
    const eligible = s.managers.filter((m) => countOpenSlots(m.squad, s.config.formation) > 0);
    if (eligible.length === 0) return null;

    const target = eligible[secureRandomInt(eligible.length)];
    const endsAt = Date.now() + EVENT_MS;

    switch (picked) {
      case 'transferBan': {
        target.transferBanLots = 2;
        return {
          type: 'transferBan',
          title: 'TRANSFER BAN!',
          description: `${target.name} is frozen for the next 2 lots. No bidding or stealing!`,
          targetManagerId: target.id,
          targetManagerName: target.name,
          amount: 2,
          endsAt,
        };
      }
      case 'budgetCut': {
        const cut = Math.max(8, Math.round(target.budget * 0.15));
        target.budget = Math.max(s.config.minReservePerSlot * countOpenSlots(target.squad, s.config.formation), target.budget - cut);
        return {
          type: 'budgetCut',
          title: 'BUDGET CUT (-15%)',
          description: `Board slashes ${target.name}'s transfer purse by ${formatMoney(cut)}!`,
          targetManagerId: target.id,
          targetManagerName: target.name,
          amount: -cut,
          endsAt,
        };
      }
      case 'budgetHike': {
        const boost = 25 + secureRandomInt(16);
        target.budget += boost;
        return {
          type: 'budgetHike',
          title: 'SPONSOR WINDFALL!',
          description: `New shirt deal drops +${formatMoney(boost)} into ${target.name}'s budget!`,
          targetManagerId: target.id,
          targetManagerName: target.name,
          amount: boost,
          endsAt,
        };
      }
      case 'taxAudit': {
        const richest = [...eligible].sort((a, b) => b.budget - a.budget)[0];
        const rawTax = Math.max(10, Math.round(richest.budget * 0.12));
        const reserveFloor =
          s.config.minReservePerSlot * countOpenSlots(richest.squad, s.config.formation);
        const nextBudget = Math.max(reserveFloor, richest.budget - rawTax);
        const actualTax = richest.budget - nextBudget;
        richest.budget = nextBudget;
        return {
          type: 'taxAudit',
          title: 'LUXURY TAX AUDIT',
          description:
            actualTax > 0
              ? `League taxes top cash holder ${richest.name} for ${formatMoney(actualTax)}!`
              : `${richest.name} avoided Luxury Tax thanks to reserve protection!`,
          targetManagerId: richest.id,
          targetManagerName: richest.name,
          amount: -actualTax,
          endsAt,
        };
      }
      case 'doubleValue': {
        return {
          type: 'doubleValue',
          title: 'DOUBLE VALUE LOT',
          description: 'The upcoming card awards 2× hype & showcase prestige!',
          targetManagerId: null,
          targetManagerName: null,
          amount: 2,
          endsAt,
        };
      }
      case 'flashBlitz': {
        for (const m of s.managers) {
          m.budget += 15;
        }
        return {
          type: 'flashBlitz',
          title: 'LEAGUE STIMULUS (+$15M)',
          description: 'Broadcast rights payout! Every manager receives +$15M instantly.',
          targetManagerId: null,
          targetManagerName: null,
          amount: 15,
          endsAt,
        };
      }
    }
  }

  private advanceToNextLot(s: StoredRoomState, skipEvent = false): void {
    // Decrement bans only when moving to a genuinely new lot (not right after the event banner!)
    if (!skipEvent) {
      for (const m of s.managers) {
        if (m.transferBanLots > 0) m.transferBanLots -= 1;
        m.passedLotNumber = null;
      }
    } else {
      for (const m of s.managers) {
        m.passedLotNumber = null;
      }
    }

    // Hard purge unneeded GKs whenever all managers already have their GK filled
    const openByGroup = sumOpenSlotsByGroup(s.managers, s.config.formation);
    if (openByGroup.GK === 0) {
      s.deck = s.deck.filter((item) => item.card.posGroup !== 'GK');
    }

    const anyoneNeedsPlayers = s.managers.some(
      (m) => countOpenSlots(m.squad, s.config.formation) > 0,
    );
    if (!anyoneNeedsPlayers || s.deck.length === 0) {
      this.finishAuction(s);
      return;
    }

    if (!skipEvent) {
      const evt = this.rollChaosEvent(s);
      if (evt) {
        s.activeEvent = evt;
        s.phase = 'event';
        s.phaseEndsAt = evt.endsAt;
        s.nextBotTickAt = null;
        this.pushFeed(s, {
          kind: 'event',
          actor: evt.targetManagerName ?? undefined,
          text: `${evt.title} — ${evt.description}`,
        });
        return;
      }
    }

    // Demand-driven selection: pick the first card in deck that gives at least one manager a natural/exact/secondary fit
    let pickIdx = s.deck.findIndex((item) => {
      if (openByGroup[item.card.posGroup] <= 0) return false;
      return s.managers.some((m) => {
        const fit = evaluateSlotFit(m.squad, s.config.formation, item.card);
        return fit.canFit && fit.fitType !== 'out_of_pos';
      });
    });
    if (pickIdx < 0) {
      pickIdx = s.deck.findIndex((item) => openByGroup[item.card.posGroup] > 0);
    }
    if (pickIdx < 0) {
      // Only flex slots left — pick next non-GK card so managers can finish 11/11
      pickIdx = s.deck.findIndex((item) => item.card.posGroup !== 'GK');
    }
    if (pickIdx < 0) {
      this.finishAuction(s);
      return;
    }
    const [nextItem] = s.deck.splice(pickIdx, 1);
    if (!nextItem) {
      this.finishAuction(s);
      return;
    }

    s.lotIndex += 1;
    const isDoubleValue = s.activeEvent?.type === 'doubleValue';
    s.activeEvent = null;

    const isMystery =
      s.config.mysteryEnabled &&
      !nextItem.isDiscounted &&
      secureRandomFloat() < s.config.mysteryChance;

    const eligibleAfford = s.managers
      .filter((m) => evaluateSlotFit(m.squad, s.config.formation, nextItem.card).canFit)
      .map((m) => computeMaxBid(m.budget, m.squad, s.config.formation, s.config.minReservePerSlot));
    const maxAffordable = eligibleAfford.length > 0 ? Math.max(...eligibleAfford) : s.config.minReservePerSlot;

    const rawOpening = Math.max(
      s.config.minReservePerSlot,
      nextItem.openingBidOverride ?? Math.round(nextItem.card.baseValue * 0.55),
    );
    const baseOpening = Math.max(
      s.config.minReservePerSlot,
      Math.min(rawOpening, maxAffordable),
    );

    s.activeLot = {
      lotNumber: s.lotIndex,
      card: nextItem.card,
      openingBid: baseOpening,
      currentBid: baseOpening,
      highestBidderId: null,
      highestBidderName: null,
      isMystery,
      isDiscounted: nextItem.isDiscounted,
      isDoubleValue,
      revealed: !isMystery,
      stealPrice: null,
      stolenById: null,
      stolenByName: null,
      originalWinnerId: null,
      originalWinnerName: null,
      statusText: isMystery
        ? `Mystery ${nextItem.card.posGroup} — opens at ${formatMoney(baseOpening)}`
        : `Opens at ${formatMoney(baseOpening)}${nextItem.isDiscounted ? ' (Price Cut!)' : ''}`,
    };
    s.phase = 'bidding';
    s.phaseEndsAt = Date.now() + s.config.bidTimerSec * 1000;
    s.nextBotTickAt = Date.now() + 1100 + secureRandomInt(1000);
  }

  private finishAuction(s: StoredRoomState): void {
    s.phase = 'finished';
    s.activeLot = null;
    s.activeEvent = null;
    s.phaseEndsAt = null;
    s.nextBotTickAt = null;
    s.summary = simulateAuctionSummary(s.code, s.managers);
    this.pushFeed(s, {
      kind: 'system',
      text: `Auction complete! Champion: ${s.summary.championName}!`,
    });
  }

  private handlePhaseExpired(s: StoredRoomState): void {
    if (s.phase === 'event') {
      this.advanceToNextLot(s, true);
      return;
    }

    if (s.phase === 'bidding' && s.activeLot) {
      const lot = s.activeLot;
      if (lot.highestBidderId) {
        const stealPrice = Math.ceil(lot.currentBid * 1.15);
        const anyoneCanSteal =
          s.config.stealTokens > 0 &&
          s.managers.some((m) => {
            if (m.id === lot.highestBidderId) return false;
            if (m.stealTokens <= 0 || m.transferBanLots > 0) return false;
            const max = computeMaxBid(
              m.budget,
              m.squad,
              s.config.formation,
              s.config.minReservePerSlot,
            );
            return (
              max >= stealPrice &&
              evaluateSlotFit(m.squad, s.config.formation, lot.card).canFit
            );
          });

        if (anyoneCanSteal) {
          lot.originalWinnerId = lot.highestBidderId;
          lot.originalWinnerName = lot.highestBidderName;
          lot.stealPrice = stealPrice;
          lot.revealed = true;
          lot.statusText = `STEAL WINDOW! Grab ${lot.card.name} for ${formatMoney(stealPrice)}!`;
          s.phase = 'steal';
          s.phaseEndsAt = Date.now() + STEAL_WINDOW_MS;
          s.nextBotTickAt = Date.now() + 1800 + secureRandomInt(1800);
          this.pushFeed(s, {
            kind: 'system',
            text: `Steal window open for ${lot.card.name} (${formatMoney(stealPrice)})!`,
          });
          return;
        }
      }
      this.finalizeLotWinner(s, false);
      return;
    }

    if (s.phase === 'steal') {
      this.finalizeLotWinner(s, false);
      return;
    }

    if (s.phase === 'reveal') {
      this.advanceToNextLot(s, false);
    }
  }

  private runBotTurn(s: StoredRoomState): boolean {
    if (s.phase === 'steal' && s.activeLot) {
      const lot = s.activeLot;
      const stealPrice = lot.stealPrice ?? Math.ceil(lot.currentBid * 1.15);
      // Only occasionally steal when it's a genuinely great value & natural/exact fit
      if (stealPrice <= lot.card.baseValue * 0.96 && secureRandomFloat() < 0.35) {
        const candidates = s.managers.filter((m) => {
          if (!m.isBot || m.id === lot.originalWinnerId) return false;
          if (m.stealTokens <= 0 || m.transferBanLots > 0) return false;
          const fit = evaluateSlotFit(m.squad, s.config.formation, lot.card);
          const max = computeMaxBid(m.budget, m.squad, s.config.formation, s.config.minReservePerSlot);
          return fit.canFit && (fit.fitType === 'exact' || fit.fitType === 'natural') && max >= stealPrice;
        });
        if (candidates.length > 0) {
          const picked = candidates[secureRandomInt(candidates.length)];
          return this.executeSteal(s, picked).ok;
        }
      }
      s.nextBotTickAt = null;
      return false;
    }

    if (s.phase !== 'bidding' || !s.activeLot) return false;
    const lot = s.activeLot;
    const minBid =
      lot.highestBidderId === null
        ? lot.openingBid
        : lot.currentBid + s.config.bidIncrement;

    const bots = shuffleSecure(
      s.managers.filter((m) => {
        if (!m.isBot) return false;
        if (m.id === lot.highestBidderId) return false;
        if (m.transferBanLots > 0) return false;
        if (m.passedLotNumber === lot.lotNumber) return false;
        return evaluateSlotFit(m.squad, s.config.formation, lot.card).canFit;
      }),
    );

    for (const bot of bots) {
      const maxAllowed = computeMaxBid(
        bot.budget,
        bot.squad,
        s.config.formation,
        s.config.minReservePerSlot,
      );
      if (minBid > maxAllowed) {
        bot.passedLotNumber = lot.lotNumber;
        continue;
      }

      const fit = evaluateSlotFit(bot.squad, s.config.formation, lot.card);
      const perceivedBase = lot.isMystery
        ? (s.config.startingBudget / 11) * 0.92
        : lot.card.baseValue;
      const personality =
        fit.fitType === 'exact'
          ? 1.15
          : fit.fitType === 'natural'
            ? 1.06
            : fit.fitType === 'secondary'
              ? 0.85
              : 0.5;
      // Only bid OOP late if very few lots remain or budget is roomy
      const openSlots = countOpenSlots(bot.squad, s.config.formation);
      if (fit.fitType === 'out_of_pos' && s.deck.length > openSlots * 2 && !lot.isMystery) {
        bot.passedLotNumber = lot.lotNumber;
        continue;
      }
      const variance = 0.86 + secureRandomFloat() * 0.28;
      const botCeiling = Math.min(maxAllowed, Math.round(perceivedBase * personality * variance));

      if (minBid <= botCeiling) {
        const jump =
          minBid + s.config.bidIncrement * 2 <= botCeiling && secureRandomFloat() < 0.2
            ? s.config.bidIncrement
            : 0;
        const bidAmount = Math.min(botCeiling, minBid + jump);
        const res = this.placeBid(s, bot, bidAmount);
        if (res.ok) return true;
      } else {
        bot.passedLotNumber = lot.lotNumber;
      }
    }

    // Fast-close unwanted lots if no eligible manager (human or bot) can/wants to bid
    const anyoneStillActive = s.managers.some((m) => {
      if (m.id === lot.highestBidderId) return false;
      if (m.transferBanLots > 0) return false;
      if (m.passedLotNumber === lot.lotNumber) return false;
      if (!evaluateSlotFit(m.squad, s.config.formation, lot.card).canFit) return false;
      const max = computeMaxBid(m.budget, m.squad, s.config.formation, s.config.minReservePerSlot);
      return minBid <= max;
    });
    if (!anyoneStillActive && s.phaseEndsAt && s.phaseEndsAt - Date.now() > 1800) {
      s.phaseEndsAt = Date.now() + 1800;
      s.nextBotTickAt = null;
    } else {
      s.nextBotTickAt = Date.now() + 2400;
    }
    return false;
  }

  private async scheduleNextAlarm(s: StoredRoomState): Promise<void> {
    if (s.phase === 'lobby' || s.phase === 'paused' || s.phase === 'finished') {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const candidates: number[] = [];
    if (s.phaseEndsAt) candidates.push(s.phaseEndsAt);
    if (s.nextBotTickAt && (s.phase === 'bidding' || s.phase === 'steal')) {
      candidates.push(s.nextBotTickAt);
    }
    if (candidates.length === 0) return;
    const nextAt = Math.max(Date.now() + 250, Math.min(...candidates));
    await this.ctx.storage.setAlarm(nextAt);
  }

  async alarm(): Promise<void> {
    const s = this.getState();
    if (!s || s.phase === 'lobby' || s.phase === 'paused' || s.phase === 'finished') {
      return;
    }
    const now = Date.now();
    if (s.phaseEndsAt && now >= s.phaseEndsAt - 100) {
      this.handlePhaseExpired(s);
    } else if (s.nextBotTickAt && now >= s.nextBotTickAt - 100) {
      this.runBotTurn(s);
    }
    this.saveState(s);
    await this.scheduleNextAlarm(s);
    this.broadcastState();
  }
}
