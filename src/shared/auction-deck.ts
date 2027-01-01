import {
  FORMATION_SLOTS,
  countOpenSlots,
  countOpenSlotsByGroup,
  evaluateSlotFit,
} from './formations';
import type {
  FormationKey,
  ManagerState,
  PlayerCard,
  PositionGroup,
  RoomConfig,
} from './types';

export interface StoredDeckItem {
  card: PlayerCard;
  isDiscounted: boolean;
  openingBidOverride?: number;
}

export function normalizePlayerName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function isWinterCard(card: PlayerCard): boolean {
  return card.rarity === 'winter' || card.program.toLowerCase().includes('winter');
}

export function sumOpenSlotsByGroup(
  managers: ManagerState[],
  formation: FormationKey,
): Record<PositionGroup, number> {
  const totals: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const m of managers) {
    const c = countOpenSlotsByGroup(m.squad, formation);
    totals.GK += c.GK;
    totals.DEF += c.DEF;
    totals.MID += c.MID;
    totals.ATT += c.ATT;
  }
  return totals;
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function pickFromGroupDiverse(
  cards: PlayerCard[],
  limit: number,
  rng: () => number,
): PlayerCard[] {
  if (limit <= 0 || cards.length === 0) return [];
  const shuffled = shuffleWithRng(cards, rng);
  const winter = shuffled.filter(isWinterCard);
  const others = shuffled.filter((c) => !isWinterCard(c));

  const targetList =
    winter.length > 0
      ? (() => {
          const desiredWinter = Math.min(winter.length, Math.max(1, Math.ceil(limit * 0.52)));
          const base = [...winter.slice(0, desiredWinter)];
          base.push(...others.slice(0, Math.max(0, limit - base.length)));
          if (base.length < limit) {
            base.push(...winter.slice(desiredWinter, desiredWinter + (limit - base.length)));
          }
          return base;
        })()
      : shuffled;

  // Prefer distinct specific roles first (LB, RB, CB, CDM, CM, CAM, LM, RM, LW, RW, ST)
  const picked: PlayerCard[] = [];
  const pickedIds = new Set<string>();
  const roleSeen = new Set<string>();

  for (const c of targetList) {
    if (picked.length >= limit) break;
    const role = c.position.toUpperCase();
    if (!roleSeen.has(role)) {
      picked.push(c);
      pickedIds.add(c.id);
      roleSeen.add(role);
    }
  }
  for (const c of targetList) {
    if (picked.length >= limit) break;
    if (!pickedIds.has(c.id)) {
      picked.push(c);
      pickedIds.add(c.id);
    }
  }
  for (const c of shuffled) {
    if (picked.length >= limit) break;
    if (!pickedIds.has(c.id)) {
      picked.push(c);
      pickedIds.add(c.id);
    }
  }
  return picked;
}

/**
 * Builds a real-world sports auction deck:
 * - Strict player-name deduplication (zero duplicate cards in Main Round)
 * - Formation- & manager-aware quotas (realistic GK count + balanced DEF/MID/ATT roles)
 * - Winter Wonders weighting (~52% share inside featured FC Mobile pool)
 * - Set 1 Marquee Opening Set (top OVR headline stars spanning ATT/MID/DEF, never GK)
 * - Anti-streak interleaving (no 2 GKs within 4 lots, no 3+ same posGroup, avoid back-to-back exact roles)
 */
export function buildSmartDeck(
  rawSource: PlayerCard[],
  config: Pick<RoomConfig, 'formation' | 'totalLots'>,
  managerCount = 2,
  rng: () => number = Math.random,
): StoredDeckItem[] {
  // 1. Strict deduplication by normalized player name (prefer Winter Wonders if duplicate exists)
  const dedupMap = new Map<string, PlayerCard>();
  for (const card of shuffleWithRng(rawSource, rng)) {
    const key = normalizePlayerName(card.name);
    const existing = dedupMap.get(key);
    if (!existing || (isWinterCard(card) && !isWinterCard(existing))) {
      dedupMap.set(key, card);
    }
  }
  const sourcePlayers = [...dedupMap.values()];

  const byGroup: Record<PositionGroup, PlayerCard[]> = {
    GK: sourcePlayers.filter((p) => p.posGroup === 'GK'),
    DEF: sourcePlayers.filter((p) => p.posGroup === 'DEF'),
    MID: sourcePlayers.filter((p) => p.posGroup === 'MID'),
    ATT: sourcePlayers.filter((p) => p.posGroup === 'ATT'),
  };

  // 2. Manager- & formation-aware quotas
  const formSlots = FORMATION_SLOTS[config.formation] ?? FORMATION_SLOTS['4-3-3'];
  const formCounts: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const sl of formSlots) formCounts[sl.posGroup] += 1;

  const neededGk = Math.min(
    byGroup.GK.length,
    Math.max(managerCount + 1, Math.ceil(managerCount * 1.45)),
  );
  const desiredTotal = Math.min(
    sourcePlayers.length,
    Math.max(Math.ceil(managerCount * 11 * 1.45), config.totalLots),
  );
  const outfieldTarget = Math.max(0, desiredTotal - neededGk);
  const totalOutfieldSlots = formCounts.DEF + formCounts.MID + formCounts.ATT;

  const targetDef = Math.min(
    byGroup.DEF.length,
    Math.round((outfieldTarget * formCounts.DEF) / totalOutfieldSlots),
  );
  const targetMid = Math.min(
    byGroup.MID.length,
    Math.round((outfieldTarget * formCounts.MID) / totalOutfieldSlots),
  );
  const targetAtt = Math.min(
    byGroup.ATT.length,
    Math.max(0, outfieldTarget - targetDef - targetMid),
  );

  const selected: PlayerCard[] = [
    ...pickFromGroupDiverse(byGroup.GK, neededGk, rng),
    ...pickFromGroupDiverse(byGroup.DEF, targetDef, rng),
    ...pickFromGroupDiverse(byGroup.MID, targetMid, rng),
    ...pickFromGroupDiverse(byGroup.ATT, targetAtt, rng),
  ];

  const usedKeys = new Set(selected.map((c) => normalizePlayerName(c.name)));
  if (selected.length < desiredTotal) {
    const leftoverOutfield = shuffleWithRng(
      sourcePlayers.filter(
        (p) => p.posGroup !== 'GK' && !usedKeys.has(normalizePlayerName(p.name)),
      ),
      rng,
    );
    selected.push(...leftoverOutfield.slice(0, desiredTotal - selected.length));
  }

  // 3. Set 1 — Marquee Opening Set (high-OVR headline stars spanning ATT/MID/DEF, never GK)
  const marqueeCount = Math.min(6, Math.floor(selected.length / 5));
  const marqueeCandidates = [...selected]
    .filter((c) => c.posGroup !== 'GK')
    .sort((a, b) => b.ovr - a.ovr || rng() - 0.5);

  const ordered: PlayerCard[] = [];
  const remaining = [...selected];
  const takeCard = (card: PlayerCard) => {
    ordered.push(card);
    const idx = remaining.indexOf(card);
    if (idx >= 0) remaining.splice(idx, 1);
  };

  const marqueeRoles = new Set<string>();
  const marqueeGroupCounts: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const grp of ['ATT', 'MID', 'DEF'] as const) {
    if (ordered.length >= marqueeCount) break;
    const pick = marqueeCandidates.find(
      (c) =>
        remaining.includes(c) &&
        c.posGroup === grp &&
        !marqueeRoles.has(c.position.toUpperCase()),
    );
    if (pick) {
      takeCard(pick);
      marqueeRoles.add(pick.position.toUpperCase());
      marqueeGroupCounts[pick.posGroup] += 1;
    }
  }
  for (const c of marqueeCandidates) {
    if (ordered.length >= marqueeCount) break;
    if (!remaining.includes(c)) continue;
    const prev = ordered[ordered.length - 1];
    if (prev && prev.position.toUpperCase() === c.position.toUpperCase()) continue;
    if (marqueeGroupCounts[c.posGroup] >= 2) continue;
    takeCard(c);
    marqueeRoles.add(c.position.toUpperCase());
    marqueeGroupCounts[c.posGroup] += 1;
  }

  // 4. Remaining Main Round — Balanced Waves + Anti-Streak Interleaving
  let lastGkIdx = -10;
  while (remaining.length > 0) {
    const prev1 = ordered[ordered.length - 1];
    const prev2 = ordered[ordered.length - 2];
    const needGkGap = ordered.length - lastGkIdx < 4;

    let pool = remaining.filter((c) => {
      if (c.posGroup === 'GK' && needGkGap) return false;
      if (prev1 && prev2 && prev1.posGroup === prev2.posGroup && c.posGroup === prev1.posGroup) {
        return false;
      }
      return true;
    });
    if (pool.length === 0) {
      pool = remaining.filter((c) => !(c.posGroup === 'GK' && ordered.length - lastGkIdx < 2));
    }
    if (pool.length === 0) pool = remaining;

    // Prefer not repeating the exact same role back-to-back (e.g., LB right after LB)
    if (prev1) {
      const diffRole = pool.filter(
        (c) => c.position.toUpperCase() !== prev1.position.toUpperCase(),
      );
      if (diffRole.length > 0) pool = diffRole;
    }

    // Alternate Winter Wonders & classic/Icon cards naturally when both exist
    if (prev1) {
      const prevWinter = isWinterCard(prev1);
      const altEvent = pool.filter((c) => isWinterCard(c) !== prevWinter);
      if (altEvent.length > 0 && rng() < 0.72) pool = altEvent;
    }

    const chosen = pool[Math.floor(rng() * pool.length)];
    takeCard(chosen);
    if (chosen.posGroup === 'GK') lastGkIdx = ordered.length - 1;
  }

  return ordered.map((card) => ({
    card,
    isDiscounted: false,
  }));
}

/**
 * Live demand pruning across ALL positions (GK, DEF, MID, ATT) + role-affinity pick:
 * - Immediately purges GK whenever every manager already has a GK.
 * - Immediately purges any FULL outfield group (DEF/MID/ATT) when enough cards remain
 *   across the still-needed groups to fill all open outfield slots.
 * - Checks the front window (~6 cards) to prefer an exact/natural fit while keeping
 *   the curated Marquee/wave ordering intact.
 */
export function pickNextDemandedLot(
  deck: StoredDeckItem[],
  managers: ManagerState[],
  formation: FormationKey,
): { deck: StoredDeckItem[]; nextItem: StoredDeckItem | null } {
  let nextDeck = [...deck];
  const openByGroup = sumOpenSlotsByGroup(managers, formation);

  // 1. Hard-purge GKs as soon as every manager has a GK
  if (openByGroup.GK === 0) {
    nextDeck = nextDeck.filter((item) => item.card.posGroup !== 'GK');
  }

  // 2. Purge FULL outfield groups when remaining needed-group cards comfortably cover open outfield slots
  const totalOpenOutfield = openByGroup.DEF + openByGroup.MID + openByGroup.ATT;
  const neededOutfieldSupply = nextDeck.filter(
    (item) => item.card.posGroup !== 'GK' && openByGroup[item.card.posGroup] > 0,
  ).length;

  if (totalOpenOutfield > 0 && neededOutfieldSupply >= totalOpenOutfield) {
    nextDeck = nextDeck.filter((item) => {
      if (item.card.posGroup === 'GK') return openByGroup.GK > 0;
      return openByGroup[item.card.posGroup] > 0;
    });
  }

  if (nextDeck.length === 0) {
    return { deck: nextDeck, nextItem: null };
  }

  const eligibleManagers = managers.filter((m) => countOpenSlots(m.squad, formation) > 0);
  const windowSize = Math.min(nextDeck.length, 6);

  // 3. Look within front window: prefer earliest EXACT fit first, then earliest NATURAL fit (preserves Marquee / wave flow)
  let pickIdx = -1;
  let naturalIdx = -1;
  for (let i = 0; i < windowSize; i += 1) {
    const item = nextDeck[i];
    if (openByGroup[item.card.posGroup] <= 0) continue;
    let hasExact = false;
    let hasNatural = false;
    for (const m of eligibleManagers) {
      const fit = evaluateSlotFit(m.squad, formation, item.card);
      if (!fit.canFit) continue;
      if (fit.fitType === 'exact') {
        hasExact = true;
        break;
      }
      if (fit.fitType === 'natural') {
        hasNatural = true;
      }
    }
    if (hasExact) {
      pickIdx = i;
      break;
    }
    if (hasNatural && naturalIdx < 0) {
      naturalIdx = i;
    }
  }
  if (pickIdx < 0 && naturalIdx >= 0) {
    pickIdx = naturalIdx;
  }

  // 4. Wider search for any exact/natural/secondary fit across needed groups
  if (pickIdx < 0) {
    pickIdx = nextDeck.findIndex((item) => {
      if (openByGroup[item.card.posGroup] <= 0) return false;
      return eligibleManagers.some((m) => {
        const fit = evaluateSlotFit(m.squad, formation, item.card);
        return fit.canFit && fit.fitType !== 'out_of_pos';
      });
    });
  }

  // 5. Fallback to any card in a still-open position group
  if (pickIdx < 0) {
    pickIdx = nextDeck.findIndex((item) => openByGroup[item.card.posGroup] > 0);
  }

  // 6. Final fallback: any non-GK card so managers can finish 11/11 via flex
  if (pickIdx < 0) {
    pickIdx = nextDeck.findIndex((item) => item.card.posGroup !== 'GK');
  }

  if (pickIdx < 0) {
    return { deck: nextDeck, nextItem: null };
  }

  const [nextItem] = nextDeck.splice(pickIdx, 1);
  return { deck: nextDeck, nextItem: nextItem ?? null };
}

/**
 * Filters the Accelerated Round unsold pool to only positions managers still need
 * (purging GKs when filled, preferring needed groups, allowing non-GK flex only if needed).
 */
export function buildAcceleratedDeck(
  unsoldPool: StoredDeckItem[],
  managers: ManagerState[],
  formation: FormationKey,
): StoredDeckItem[] {
  const openByGroup = sumOpenSlotsByGroup(managers, formation);
  const seen = new Set<string>();
  const deduped = unsoldPool.filter((item) => {
    const k = normalizePlayerName(item.card.name);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const nonFullGk = deduped.filter(
    (item) => item.card.posGroup !== 'GK' || openByGroup.GK > 0,
  );
  const neededOnly = nonFullGk.filter((item) => openByGroup[item.card.posGroup] > 0);
  const totalOpen = openByGroup.GK + openByGroup.DEF + openByGroup.MID + openByGroup.ATT;
  if (neededOnly.length >= totalOpen) return neededOnly;

  // Keep needed first, then leftover non-GK outfield for flex slots
  const neededIds = new Set(neededOnly.map((x) => x.card.id));
  const flexExtras = nonFullGk.filter(
    (item) => item.card.posGroup !== 'GK' && !neededIds.has(item.card.id),
  );
  return [...neededOnly, ...flexExtras];
}
