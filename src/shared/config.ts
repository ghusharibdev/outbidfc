import type {
  AwardEntry,
  CardRarity,
  ChaosEventConfig,
  ChaosEventType,
  ManagerState,
  ManagerSummary,
  PlayerCard,
  PositionGroup,
  RoomConfig,
  SimMatch,
} from './types';
import { getSlotFitScore, positionToGroup } from './formations';

export const DEFAULT_CHAOS_CONFIG: ChaosEventConfig = {
  enabled: true,
  frequency: 'medium',
  types: {
    transferBan: true,
    budgetCut: true,
    budgetHike: true,
    taxAudit: true,
    doubleValue: true,
    flashBlitz: true,
  },
};

export const CHAOS_EVENT_LABELS: Record<
  ChaosEventType,
  { name: string; short: string; effect: string; tone: 'bad' | 'good' | 'wild' }
> = {
  transferBan: {
    name: 'Transfer Ban',
    short: 'Ban',
    effect: 'Random manager frozen for 2 lots',
    tone: 'bad',
  },
  budgetCut: {
    name: 'Budget Cut',
    short: '-15%',
    effect: 'Random manager loses 15% cash',
    tone: 'bad',
  },
  budgetHike: {
    name: 'Sponsor Cash',
    short: '+20%',
    effect: 'Random manager gets +$25M–$40M boost',
    tone: 'good',
  },
  taxAudit: {
    name: 'Luxury Tax',
    short: 'Tax',
    effect: 'Top spender pays a quick tax penalty',
    tone: 'bad',
  },
  doubleValue: {
    name: 'Double Value Lot',
    short: '2× Pts',
    effect: 'Next card counts double in match sim',
    tone: 'wild',
  },
  flashBlitz: {
    name: 'Flash Blitz',
    short: 'Blitz',
    effect: 'Everyone gets +$15M stimulus bonus',
    tone: 'good',
  },
};

export const MANAGER_COLORS = [
  '#10B981', // emerald
  '#38BDF8', // sky
  '#F59E0B', // amber
  '#F43F5E', // rose
  '#A78BFA', // violet
  '#FB923C', // orange
  '#2DD4BF', // teal
  '#E879F9', // fuchsia
];

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  mode: 'fc-mobile',
  poolId: 'fcm-weekly-meta',
  poolName: 'Season 27 Weekly Meta',
  formation: '4-3-3',
  startingBudget: 250,
  bidTimerSec: 12,
  bidIncrement: 5,
  minReservePerSlot: 5,
  totalLots: 36,
  mysteryEnabled: true,
  mysteryChance: 0.25,
  stealTokens: 1,
  priceDropEnabled: true,
  priceDropPercent: 25,
  botCount: 2,
  chaos: DEFAULT_CHAOS_CONFIG,
};

export function createChaosPreset(mode: 'fc-mobile' | 'fc-27'): Partial<RoomConfig> {
  if (mode === 'fc-mobile') {
    return {
      mode: 'fc-mobile',
      poolId: 'fcm-weekly-meta',
      formation: '4-3-3',
      startingBudget: 250,
      bidTimerSec: 10,
      bidIncrement: 5,
      minReservePerSlot: 5,
      totalLots: 36,
      mysteryEnabled: true,
      mysteryChance: 0.3,
      stealTokens: 2,
      priceDropEnabled: true,
      priceDropPercent: 25,
      chaos: {
        enabled: true,
        frequency: 'high',
        types: {
          transferBan: true,
          budgetCut: true,
          budgetHike: true,
          taxAudit: true,
          doubleValue: true,
          flashBlitz: true,
        },
      },
    };
  }
  return {
    mode: 'fc-27',
    poolId: 'fc27-world-cup',
    formation: '4-3-3',
    startingBudget: 200,
    bidTimerSec: 10,
    bidIncrement: 5,
    minReservePerSlot: 4,
    totalLots: 36,
    mysteryEnabled: true,
    mysteryChance: 0.3,
    stealTokens: 2,
    priceDropEnabled: true,
    priceDropPercent: 25,
    chaos: {
      enabled: true,
      frequency: 'high',
      types: {
        transferBan: true,
        budgetCut: true,
        budgetHike: true,
        taxAudit: true,
        doubleValue: true,
        flashBlitz: true,
      },
    },
  };
}

export function sanitizeRarity(input: string | undefined, ovr: number): CardRarity {
  const v = (input ?? '').trim().toLowerCase();
  if (v === 'icon' || v === 'legend') return 'icon';
  if (v === 'hero') return 'hero';
  if (v === 'toty') return 'toty';
  if (v === 'winter' || v === 'winter wonders') return 'winter';
  if (v === 'ucl') return 'ucl';
  if (v === 'promo' || v === 'event') return 'promo';
  if (v === 'gold' || v === 'base') return 'gold';
  return ovr >= 118 ? 'toty' : ovr >= 110 ? 'promo' : 'gold';
}

export function inferStats(ovr: number, posGroup: PositionGroup) {
  const base = Math.max(55, Math.min(99, ovr > 99 ? ovr - 20 : ovr));
  const bump = (d: number) => Math.max(45, Math.min(124, base + d));
  if (posGroup === 'GK') {
    return {
      pac: bump(-18),
      sho: bump(-28),
      pas: bump(-8),
      dri: bump(-14),
      def: bump(-32),
      phy: bump(-2),
    };
  }
  if (posGroup === 'DEF') {
    return {
      pac: bump(-4),
      sho: bump(-22),
      pas: bump(-8),
      dri: bump(-10),
      def: bump(4),
      phy: bump(3),
    };
  }
  if (posGroup === 'MID') {
    return {
      pac: bump(-2),
      sho: bump(-6),
      pas: bump(4),
      dri: bump(2),
      def: bump(-4),
      phy: bump(-3),
    };
  }
  return {
    pac: bump(4),
    sho: bump(3),
    pas: bump(-5),
    dri: bump(4),
    def: bump(-30),
    phy: bump(-6),
  };
}

export function parseCustomPlayers(raw: string): {
  players: PlayerCard[];
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { players: [], error: 'Paste CSV rows or a JSON array of players.' };
  }

  // JSON array support
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.players)
          ? parsed.players
          : null;
      if (!list) {
        return { players: [], error: 'JSON must be an array or { "players": [...] }.' };
      }
      const players: PlayerCard[] = [];
      for (let i = 0; i < Math.min(list.length, 120); i += 1) {
        const row = list[i] as Record<string, unknown>;
        const name = String(row.name ?? '').trim();
        if (!name) continue;
        const position = String(row.position ?? row.pos ?? 'ST').trim().toUpperCase();
        const posGroup = positionToGroup(position);
        const ovr = Math.max(40, Math.min(130, Math.round(Number(row.ovr ?? 85) || 85)));
        const baseValue = Math.max(
          4,
          Math.min(180, Math.round(Number(row.baseValue ?? row.price ?? row.value ?? 25) || 25)),
        );
        const rarity = sanitizeRarity(String(row.rarity ?? ''), ovr);
        players.push({
          id: String(row.id ?? `custom-${i + 1}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
          name: name.slice(0, 40),
          position: position.slice(0, 4),
          posGroup,
          ovr,
          nation: String(row.nation ?? 'INT').trim().slice(0, 24),
          club: String(row.club ?? 'Custom XI').trim().slice(0, 28),
          program: String(row.program ?? 'Custom Pool').trim().slice(0, 28),
          rarity,
          baseValue,
          imageUrl:
            typeof row.imageUrl === 'string' && /^https?:\/\//i.test(row.imageUrl.trim())
              ? row.imageUrl.trim()
              : undefined,
          stats: inferStats(ovr, posGroup),
        });
      }
      if (players.length < 4) {
        return { players: [], error: 'Provide at least 4 valid players in your JSON.' };
      }
      return { players };
    } catch {
      return { players: [], error: 'Invalid JSON syntax. Check commas and quotes.' };
    }
  }

  // CSV support: name,position,ovr,program,club,nation,baseValue
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { players: [], error: 'No player rows found.' };
  }
  const players: PlayerCard[] = [];
  for (let i = 0; i < Math.min(lines.length, 120); i += 1) {
    const line = lines[i];
    if (i === 0 && /^name\s*,/i.test(line)) continue;
    const cols = line.split(',').map((c) => c.trim());
    const name = cols[0];
    if (!name) continue;
    const position = (cols[1] || 'ST').toUpperCase().slice(0, 4);
    const posGroup = positionToGroup(position);
    const ovr = Math.max(40, Math.min(130, Math.round(Number(cols[2]) || 88)));
    const program = (cols[3] || 'Custom Drop').slice(0, 28);
    const club = (cols[4] || 'Custom XI').slice(0, 28);
    const nation = (cols[5] || 'World').slice(0, 24);
    const baseValue = Math.max(4, Math.min(180, Math.round(Number(cols[6]) || 28)));
    const rawImg = (cols[7] || '').trim();
    const imageUrl = /^https?:\/\//i.test(rawImg) ? rawImg : undefined;
    const rarity = sanitizeRarity(program, ovr);
    players.push({
      id: `csv-${i + 1}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: name.slice(0, 40),
      position,
      posGroup,
      ovr,
      nation,
      club,
      program,
      rarity,
      baseValue,
      imageUrl,
      stats: inferStats(ovr, posGroup),
    });
  }
  if (players.length < 4) {
    return {
      players: [],
      error: 'Add at least 4 valid rows: Name,Pos,OVR,Program,Club,Nation,Price',
    };
  }
  return { players };
}

function seededHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function simulateAuctionSummary(
  roomCode: string,
  managers: ManagerState[],
): {
  championId: string;
  championName: string;
  standings: ManagerSummary[];
  matches: SimMatch[];
  bestBargain: AwardEntry | null;
  biggestOverpay: AwardEntry | null;
  completedAt: number;
} {
  let bestBargain: AwardEntry | null = null;
  let biggestOverpay: AwardEntry | null = null;

  const baseSummaries: ManagerSummary[] = managers.map((m) => {
    const squadCount = m.squad.length;
    const totalOvr = m.squad.reduce((acc, s) => acc + s.card.ovr, 0);
    const avgOvr = squadCount > 0 ? Math.round((totalOvr / squadCount) * 10) / 10 : 0;
    const totalValue = m.squad.reduce((acc, s) => acc + s.card.baseValue, 0);
    const totalSpent = m.squad.reduce((acc, s) => acc + s.paid, 0);
    const valueEfficiency =
      totalSpent > 0 ? Math.round((totalValue / totalSpent) * 100) : 100;

    for (const s of m.squad) {
      const diff = s.card.baseValue - s.paid; // positive = bargain, negative = overpay
      const entry: AwardEntry = {
        managerId: m.id,
        managerName: m.name,
        playerName: s.card.name,
        position: s.card.position,
        ovr: s.card.ovr,
        paid: s.paid,
        baseValue: s.card.baseValue,
        diff,
      };
      if (!bestBargain || entry.diff > bestBargain.diff) bestBargain = entry;
      if (!biggestOverpay || entry.diff < biggestOverpay.diff) biggestOverpay = entry;
    }

    return {
      managerId: m.id,
      name: m.name,
      color: m.color,
      isBot: m.isBot,
      squadCount,
      avgOvr,
      totalValue,
      totalSpent,
      budgetLeft: m.budget,
      valueEfficiency,
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      goalsFor: 0,
      goalsAgainst: 0,
    };
  });

  const summaryById = new Map(baseSummaries.map((s) => [s.managerId, s]));
  const matches: SimMatch[] = [];

  for (let i = 0; i < managers.length; i += 1) {
    for (let j = i + 1; j < managers.length; j += 1) {
      const a = managers[i];
      const b = managers[j];
      const sa = summaryById.get(a.id)!;
      const sb = summaryById.get(b.id)!;
      const seed = seededHash(`${roomCode}:${a.id}:${b.id}`);
      const chemOf = (m: ManagerState) => {
        if (m.squad.length === 0) return 0;
        const avgFit =
          m.squad.reduce((sum, p) => sum + Math.max(0, getSlotFitScore(p.card.position, p.slotLabel)), 0) /
          m.squad.length;
        return (avgFit - 70) / 30; // ~ +1.0 for perfect natural XI, negative for OOP-heavy XI
      };
      const powerA =
        sa.avgOvr * 0.7 +
        sa.squadCount * 3.8 +
        sa.valueEfficiency * 0.08 +
        chemOf(a) * 1.4 +
        a.squad.filter((p) => p.isDoubleValue).length * 1.8;
      const powerB =
        sb.avgOvr * 0.7 +
        sb.squadCount * 3.8 +
        sb.valueEfficiency * 0.08 +
        chemOf(b) * 1.4 +
        b.squad.filter((p) => p.isDoubleValue).length * 1.8;
      const edge = Math.max(-2.2, Math.min(2.2, (powerA - powerB) / 5));

      const rawA = Math.round(Math.max(0, 1.4 + edge + ((seed % 5) - 2) * 0.45));
      const rawB = Math.round(Math.max(0, 1.4 - edge + (((seed >>> 4) % 5) - 2) * 0.45));
      let homeGoals = Math.max(0, Math.min(6, rawA));
      let awayGoals = Math.max(0, Math.min(6, rawB));
      if (homeGoals === awayGoals && powerA !== powerB && seed % 2 === 0) {
        if (powerA > powerB) homeGoals += 1;
        else awayGoals += 1;
      }

      sa.goalsFor += homeGoals;
      sa.goalsAgainst += awayGoals;
      sb.goalsFor += awayGoals;
      sb.goalsAgainst += homeGoals;

      let winnerId = '';
      if (homeGoals > awayGoals) {
        sa.wins += 1;
        sa.points += 3;
        sb.losses += 1;
        winnerId = a.id;
      } else if (awayGoals > homeGoals) {
        sb.wins += 1;
        sb.points += 3;
        sa.losses += 1;
        winnerId = b.id;
      } else {
        sa.draws += 1;
        sb.draws += 1;
        sa.points += 1;
        sb.points += 1;
        winnerId = powerA >= powerB ? a.id : b.id;
      }

      matches.push({
        round: 'League',
        homeId: a.id,
        homeName: a.name,
        awayId: b.id,
        awayName: b.name,
        homeGoals,
        awayGoals,
        winnerId,
      });
    }
  }

  const standings = [...baseSummaries].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdDiff = b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst);
    if (gdDiff !== 0) return gdDiff;
    if (b.avgOvr !== a.avgOvr) return b.avgOvr - a.avgOvr;
    return b.valueEfficiency - a.valueEfficiency;
  });

  const champion = standings[0];
  return {
    championId: champion?.managerId ?? '',
    championName: champion?.name ?? 'TBD',
    standings,
    matches,
    bestBargain,
    biggestOverpay,
    completedAt: Date.now(),
  };
}
