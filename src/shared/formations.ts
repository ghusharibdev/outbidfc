import type {
  AcquiredPlayer,
  DealRating,
  FormationKey,
  PlayerCard,
  PositionGroup,
} from './types';

export interface FormationSlot {
  index: number;
  label: string;
  posGroup: PositionGroup;
  x: number;
  y: number;
}

export const FORMATION_SLOTS: Record<FormationKey, FormationSlot[]> = {
  '4-3-3': [
    { index: 0, label: 'GK', posGroup: 'GK', x: 50, y: 124 },
    { index: 1, label: 'LB', posGroup: 'DEF', x: 16, y: 98 },
    { index: 2, label: 'LCB', posGroup: 'DEF', x: 38, y: 103 },
    { index: 3, label: 'RCB', posGroup: 'DEF', x: 62, y: 103 },
    { index: 4, label: 'RB', posGroup: 'DEF', x: 84, y: 98 },
    { index: 5, label: 'LCM', posGroup: 'MID', x: 26, y: 66 },
    { index: 6, label: 'CDM', posGroup: 'MID', x: 50, y: 76 },
    { index: 7, label: 'RCM', posGroup: 'MID', x: 74, y: 66 },
    { index: 8, label: 'LW', posGroup: 'ATT', x: 19, y: 31 },
    { index: 9, label: 'ST', posGroup: 'ATT', x: 50, y: 20 },
    { index: 10, label: 'RW', posGroup: 'ATT', x: 81, y: 31 },
  ],
  '4-4-2': [
    { index: 0, label: 'GK', posGroup: 'GK', x: 50, y: 124 },
    { index: 1, label: 'LB', posGroup: 'DEF', x: 16, y: 98 },
    { index: 2, label: 'LCB', posGroup: 'DEF', x: 38, y: 103 },
    { index: 3, label: 'RCB', posGroup: 'DEF', x: 62, y: 103 },
    { index: 4, label: 'RB', posGroup: 'DEF', x: 84, y: 98 },
    { index: 5, label: 'LM', posGroup: 'MID', x: 16, y: 62 },
    { index: 6, label: 'LCM', posGroup: 'MID', x: 39, y: 67 },
    { index: 7, label: 'RCM', posGroup: 'MID', x: 61, y: 67 },
    { index: 8, label: 'RM', posGroup: 'MID', x: 84, y: 62 },
    { index: 9, label: 'LS', posGroup: 'ATT', x: 35, y: 24 },
    { index: 10, label: 'RS', posGroup: 'ATT', x: 65, y: 24 },
  ],
  '4-2-3-1': [
    { index: 0, label: 'GK', posGroup: 'GK', x: 50, y: 124 },
    { index: 1, label: 'LB', posGroup: 'DEF', x: 16, y: 99 },
    { index: 2, label: 'LCB', posGroup: 'DEF', x: 38, y: 104 },
    { index: 3, label: 'RCB', posGroup: 'DEF', x: 62, y: 104 },
    { index: 4, label: 'RB', posGroup: 'DEF', x: 84, y: 99 },
    { index: 5, label: 'LDM', posGroup: 'MID', x: 36, y: 76 },
    { index: 6, label: 'RDM', posGroup: 'MID', x: 64, y: 76 },
    { index: 7, label: 'LAM', posGroup: 'MID', x: 20, y: 46 },
    { index: 8, label: 'CAM', posGroup: 'MID', x: 50, y: 48 },
    { index: 9, label: 'RAM', posGroup: 'MID', x: 80, y: 46 },
    { index: 10, label: 'ST', posGroup: 'ATT', x: 50, y: 20 },
  ],
  '3-5-2': [
    { index: 0, label: 'GK', posGroup: 'GK', x: 50, y: 124 },
    { index: 1, label: 'LCB', posGroup: 'DEF', x: 26, y: 101 },
    { index: 2, label: 'CB', posGroup: 'DEF', x: 50, y: 105 },
    { index: 3, label: 'RCB', posGroup: 'DEF', x: 74, y: 101 },
    { index: 4, label: 'LWB', posGroup: 'MID', x: 14, y: 66 },
    { index: 5, label: 'LDM', posGroup: 'MID', x: 36, y: 73 },
    { index: 6, label: 'CAM', posGroup: 'MID', x: 50, y: 50 },
    { index: 7, label: 'RDM', posGroup: 'MID', x: 64, y: 73 },
    { index: 8, label: 'RWB', posGroup: 'MID', x: 86, y: 66 },
    { index: 9, label: 'LS', posGroup: 'ATT', x: 35, y: 23 },
    { index: 10, label: 'RS', posGroup: 'ATT', x: 65, y: 23 },
  ],
};

export const FORMATION_LIST: FormationKey[] = ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2'];

export function getSlotsForFormation(formation: FormationKey): FormationSlot[] {
  return FORMATION_SLOTS[formation] ?? FORMATION_SLOTS['4-3-3'];
}

const DISALLOWED_FIT = -1_000_000;

/**
 * Exact tactical fit score for assigning a player with `cardPosition` to a slot `slotLabel`.
 * GK ↔ outfield is strictly forbidden.
 */
export function getSlotFitScore(cardPosition: string, slotLabel: string): number {
  const pos = cardPosition.trim().toUpperCase();
  const slot = slotLabel.trim().toUpperCase();

  const posIsGk = pos === 'GK';
  const slotIsGk = slot === 'GK';
  if (posIsGk && slotIsGk) return 100;
  if (posIsGk || slotIsGk) return DISALLOWED_FIT;

  const isCbSlot = slot === 'CB' || slot === 'LCB' || slot === 'RCB';
  const isLbSlot = slot === 'LB';
  const isRbSlot = slot === 'RB';
  const isLwbSlot = slot === 'LWB';
  const isRwbSlot = slot === 'RWB';
  const isDmSlot = slot === 'CDM' || slot === 'LDM' || slot === 'RDM';
  const isCmSlot = slot === 'CM' || slot === 'LCM' || slot === 'RCM';
  const isCamSlot = slot === 'CAM';
  const isLamSlot = slot === 'LAM';
  const isRamSlot = slot === 'RAM';
  const isLmSlot = slot === 'LM';
  const isRmSlot = slot === 'RM';
  const isLwSlot = slot === 'LW';
  const isRwSlot = slot === 'RW';
  const isStSlot = slot === 'ST' || slot === 'LS' || slot === 'RS';

  // Exact natural matches (100)
  if (pos === 'CB' && isCbSlot) return 100;
  if (pos === 'LB' && isLbSlot) return 100;
  if (pos === 'RB' && isRbSlot) return 100;
  if (pos === 'LWB' && isLwbSlot) return 100;
  if (pos === 'RWB' && isRwbSlot) return 100;
  if (pos === 'CDM' && isDmSlot) return 100;
  if (pos === 'CM' && isCmSlot) return 100;
  if (pos === 'CAM' && (isCamSlot || isLamSlot || isRamSlot)) return 100;
  if (pos === 'LM' && isLmSlot) return 100;
  if (pos === 'RM' && isRmSlot) return 100;
  if (pos === 'LW' && isLwSlot) return 100;
  if (pos === 'RW' && isRwSlot) return 100;
  if ((pos === 'ST' || pos === 'CF') && isStSlot) return 100;

  // Natural adjacent / same-side roles (76–92)
  if (pos === 'LB' && isLwbSlot) return 92;
  if (pos === 'LWB' && isLbSlot) return 92;
  if (pos === 'RB' && isRwbSlot) return 92;
  if (pos === 'RWB' && isRbSlot) return 92;

  if (pos === 'LW' && isLmSlot) return 90;
  if (pos === 'LM' && isLwSlot) return 88;
  if (pos === 'LW' && isLamSlot) return 88;
  if (pos === 'LM' && isLamSlot) return 86;
  if (pos === 'LM' && isLwbSlot) return 80;

  if (pos === 'RW' && isRmSlot) return 90;
  if (pos === 'RM' && isRwSlot) return 88;
  if (pos === 'RW' && isRamSlot) return 88;
  if (pos === 'RM' && isRamSlot) return 86;
  if (pos === 'RM' && isRwbSlot) return 80;

  if (pos === 'CAM' && isCmSlot) return 86;
  if (pos === 'CAM' && isStSlot) return 78;
  if (pos === 'CDM' && isCmSlot) return 86;
  if (pos === 'CM' && isDmSlot) return 86;
  if (pos === 'CM' && (isCamSlot || isLamSlot || isRamSlot)) return 85;
  if (pos === 'CF' && isCamSlot) return 86;

  if (pos === 'LB' && isLmSlot) return 76;
  if (pos === 'RB' && isRmSlot) return 76;
  if (pos === 'LWB' && isLmSlot) return 82;
  if (pos === 'RWB' && isRmSlot) return 82;

  // Same group secondary / opposite flank (48–68)
  if (pos === 'CB' && (isLbSlot || isRbSlot)) return 58;
  if (pos === 'CB' && (isLwbSlot || isRwbSlot)) return 50;
  if ((pos === 'LB' || pos === 'RB' || pos === 'LWB' || pos === 'RWB') && isCbSlot) return 56;
  if ((pos === 'LB' && isRbSlot) || (pos === 'RB' && isLbSlot)) return 52;
  if ((pos === 'LWB' && isRwbSlot) || (pos === 'RWB' && isLwbSlot)) return 52;
  if ((pos === 'LB' && isRwbSlot) || (pos === 'RB' && isLwbSlot)) return 48;
  if ((pos === 'LWB' && isRbSlot) || (pos === 'RWB' && isLbSlot)) return 48;

  if ((pos === 'LW' && isRwSlot) || (pos === 'RW' && isLwSlot)) return 64;
  if ((pos === 'LM' && isRmSlot) || (pos === 'RM' && isLmSlot)) return 62;
  if ((pos === 'LW' && isRmSlot) || (pos === 'RW' && isLmSlot)) return 52;
  if ((pos === 'LW' && isRamSlot) || (pos === 'RW' && isLamSlot)) return 54;
  if ((pos === 'LM' && isRwSlot) || (pos === 'RM' && isLwSlot)) return 52;
  if ((pos === 'LM' && isRamSlot) || (pos === 'RM' && isLamSlot)) return 54;
  if ((pos === 'LW' || pos === 'RW') && isStSlot) return 66;
  if ((pos === 'LW' || pos === 'RW') && isCamSlot) return 62;
  if ((pos === 'ST' || pos === 'CF') && (isLwSlot || isRwSlot)) return 66;
  if ((pos === 'ST' || pos === 'CF') && (isLamSlot || isRamSlot)) return 60;
  if ((pos === 'ST' || pos === 'CF') && (isLmSlot || isRmSlot)) return 50;
  if ((pos === 'ST' || pos === 'CF') && isCamSlot) return 58;
  if ((pos === 'LM' || pos === 'RM') && isCmSlot) return 60;
  if ((pos === 'LM' || pos === 'RM') && isStSlot) return 52;
  if ((pos === 'LM' || pos === 'RM') && isCamSlot) return 58;
  if ((pos === 'CM' || pos === 'CDM' || pos === 'CAM') && (isLmSlot || isRmSlot)) return 58;
  if ((pos === 'CM' || pos === 'CDM') && (isLwbSlot || isRwbSlot)) return 54;
  if (pos === 'CDM' && isCamSlot) return 56;
  if (pos === 'CDM' && (isLamSlot || isRamSlot)) return 52;
  if (pos === 'CAM' && isDmSlot) return 58;
  if (pos === 'CAM' && (isLwSlot || isRwSlot)) return 64;
  if (pos === 'CM' && (isLwSlot || isRwSlot)) return 52;
  if (pos === 'CF' && (isLamSlot || isRamSlot)) return 68;
  if (pos === 'LW' && isLwbSlot) return 54;
  if (pos === 'RW' && isRwbSlot) return 54;

  // Out-of-position flex (outfield cross-group)
  const pGrp = positionToGroup(pos);
  const sGrp = positionToGroup(slot);
  if ((pGrp === 'DEF' && sGrp === 'MID') || (pGrp === 'MID' && sGrp === 'DEF')) return 25;
  if ((pGrp === 'MID' && sGrp === 'ATT') || (pGrp === 'ATT' && sGrp === 'MID')) return 28;
  if ((pGrp === 'DEF' && sGrp === 'ATT') || (pGrp === 'ATT' && sGrp === 'DEF')) return 10;

  return 20;
}

export function isOutOfPosition(cardPosition: string, slotLabel: string): boolean {
  return getSlotFitScore(cardPosition, slotLabel) < 45;
}

/**
 * Globally optimal maximum-weight bipartite matching between squad players (<= 11)
 * and formation slots (11) using bitmask DP over slots (2^11 = 2048).
 * Guarantees GK only sits at GK and outfield players take their best tactical positions.
 */
export function optimizeSquadPlacement(
  squad: AcquiredPlayer[],
  formation: FormationKey,
): AcquiredPlayer[] {
  if (squad.length === 0) return [];
  const slots = getSlotsForFormation(formation);
  const n = slots.length;

  // Deterministic priority: GK first, then higher OVR, then earlier lotNumber
  const ordered = [...squad].sort((a, b) => {
    const aGk = a.card.posGroup === 'GK' ? 1 : 0;
    const bGk = b.card.posGroup === 'GK' ? 1 : 0;
    if (aGk !== bGk) return bGk - aGk;
    if (b.card.ovr !== a.card.ovr) return b.card.ovr - a.card.ovr;
    return a.lotNumber - b.lotNumber;
  });

  const k = Math.min(ordered.length, n);
  const totalMasks = 1 << n;
  const NEG = -1e15;

  // Scale integer score by 100 so tiny tie-breakers prefer higher-OVR stars in exact/central slots
  const dp = new Float64Array(totalMasks);
  dp.fill(NEG);
  dp[0] = 0;

  // Track chosen slot for reconstruction: parentSlot[playerIdx * totalMasks + mask]
  const choice = new Int8Array(k * totalMasks);
  choice.fill(-1);

  // Iterate masks grouped by popcount to process players 0..k-1 cleanly
  const masksByPop: number[][] = Array.from({ length: k + 1 }, () => []);
  for (let m = 0; m < totalMasks; m += 1) {
    let pop = 0;
    let x = m;
    while (x) {
      x &= x - 1;
      pop += 1;
    }
    if (pop <= k) masksByPop[pop].push(m);
  }

  for (let i = 0; i < k; i += 1) {
    const player = ordered[i];
    const rowOffset = i * totalMasks;
    const weightBoost = (k - i) * 0.01; // Higher-priority players win exact ties

    // Precompute fit scores for this player across all 11 slots
    const scores = slots.map((s) => {
      const base = getSlotFitScore(player.card.position, s.label);
      if (base <= DISALLOWED_FIT / 2) return DISALLOWED_FIT;
      // Tiny central-slot preference for primary striker/CB/CM ties
      const tie = (s.label === 'ST' || s.label === 'CB' || s.label === 'CAM' ? 0.005 : 0) + weightBoost;
      return base + tie;
    });

    for (const mask of masksByPop[i]) {
      const cur = dp[mask];
      if (cur <= NEG / 2) continue;
      for (let sIdx = 0; sIdx < n; sIdx += 1) {
        if (mask & (1 << sIdx)) continue;
        const sc = scores[sIdx];
        if (sc <= DISALLOWED_FIT / 2) continue;
        const nextMask = mask | (1 << sIdx);
        const val = cur + sc;
        if (val > dp[nextMask]) {
          dp[nextMask] = val;
          choice[rowOffset + nextMask] = sIdx;
        }
      }
    }
  }

  // Pick best mask with popcount k
  let bestMask = -1;
  let bestScore = NEG;
  for (const m of masksByPop[k]) {
    if (dp[m] > bestScore) {
      bestScore = dp[m];
      bestMask = m;
    }
  }

  if (bestMask === -1) {
    // Fallback: keep existing valid assignments safely
    return squad;
  }

  const assignedByLot = new Map<string, FormationSlot>();
  let currMask = bestMask;
  for (let i = k - 1; i >= 0; i -= 1) {
    const sIdx = choice[i * totalMasks + currMask];
    if (sIdx < 0) break;
    const p = ordered[i];
    assignedByLot.set(`${p.lotNumber}:${p.card.id}`, slots[sIdx]);
    currMask ^= 1 << sIdx;
  }

  return squad.map((p) => {
    const slot = assignedByLot.get(`${p.lotNumber}:${p.card.id}`);
    if (!slot) return p;
    return {
      ...p,
      slotIndex: slot.index,
      slotLabel: slot.label,
    };
  });
}

export interface SlotFitResult {
  canFit: boolean;
  fitType: 'exact' | 'natural' | 'secondary' | 'out_of_pos' | 'full';
  targetSlotLabel: string | null;
  score: number;
}

/**
 * Evaluates how well a candidate card fits into a manager's squad using the optimal solver.
 */
export function evaluateSlotFit(
  squad: AcquiredPlayer[],
  formation: FormationKey,
  card: Pick<PlayerCard, 'position' | 'posGroup'>,
): SlotFitResult {
  const slots = getSlotsForFormation(formation);
  if (squad.length >= slots.length) {
    return { canFit: false, fitType: 'full', targetSlotLabel: null, score: 0 };
  }
  const hasGk = squad.some((p) => p.card.posGroup === 'GK');
  if (card.posGroup === 'GK' && hasGk) {
    return { canFit: false, fitType: 'full', targetSlotLabel: null, score: 0 };
  }
  // If squad has 10 outfielders and no GK yet, non-GK cannot take the GK slot
  const outfieldCount = squad.filter((p) => p.card.posGroup !== 'GK').length;
  if (card.posGroup !== 'GK' && outfieldCount >= slots.length - 1) {
    return { canFit: false, fitType: 'full', targetSlotLabel: null, score: 0 };
  }

  const probeId = '__probe_card__';
  const probeLot = 99999;
  const virtual: AcquiredPlayer = {
    slotIndex: -1,
    slotLabel: '',
    card: {
      id: probeId,
      name: '__Probe__',
      position: card.position,
      posGroup: card.posGroup,
      ovr: 50,
      nation: '',
      club: '',
      program: '',
      rarity: 'gold',
      baseValue: 1,
      stats: { pac: 50, sho: 50, pas: 50, dri: 50, def: 50, phy: 50 },
    },
    paid: 0,
    deal: 'FAIR',
    stolen: false,
    lotNumber: probeLot,
  };

  const beforeOop = squad.filter((p) => isOutOfPosition(p.card.position, p.slotLabel)).length;
  const solved = optimizeSquadPlacement([...squad, virtual], formation);
  const placed = solved.find((p) => p.lotNumber === probeLot && p.card.id === probeId);
  if (!placed || placed.slotIndex < 0) {
    return { canFit: false, fitType: 'full', targetSlotLabel: null, score: 0 };
  }

  const afterOop = solved
    .filter((p) => !(p.lotNumber === probeLot && p.card.id === probeId))
    .filter((p) => isOutOfPosition(p.card.position, p.slotLabel)).length;

  const score = getSlotFitScore(card.position, placed.slotLabel);
  if (score <= DISALLOWED_FIT / 2) {
    return { canFit: false, fitType: 'full', targetSlotLabel: null, score: 0 };
  }

  const displacedToOop = afterOop > beforeOop;
  let fitType: SlotFitResult['fitType'];
  if (displacedToOop || score < 45) fitType = 'out_of_pos';
  else if (score >= 98) fitType = 'exact';
  else if (score >= 76) fitType = 'natural';
  else fitType = 'secondary';

  return {
    canFit: true,
    fitType,
    targetSlotLabel: placed.slotLabel,
    score,
  };
}

export function findOpenSlot(
  squad: AcquiredPlayer[],
  formation: FormationKey,
  posGroup: PositionGroup,
  allowFlex = false,
  cardPosition?: string,
): FormationSlot | null {
  const slots = getSlotsForFormation(formation);
  const taken = new Set(squad.map((p) => p.slotIndex));
  const open = slots.filter((s) => !taken.has(s.index));
  if (open.length === 0) return null;

  if (posGroup === 'GK') {
    return open.find((s) => s.posGroup === 'GK') ?? null;
  }

  const exactGroupOpen = open.filter((s) => s.posGroup === posGroup);
  if (cardPosition) {
    const pickBest = (candidates: FormationSlot[]) => {
      let best: FormationSlot | null = null;
      let bestScore = DISALLOWED_FIT;
      for (const s of candidates) {
        const sc = getSlotFitScore(cardPosition, s.label);
        if (sc > bestScore) {
          bestScore = sc;
          best = s;
        }
      }
      return bestScore > DISALLOWED_FIT / 2 ? best : null;
    };

    if (exactGroupOpen.length > 0) {
      const best = pickBest(exactGroupOpen);
      if (best) return best;
    }
    if (!allowFlex) return null;
    return pickBest(open.filter((s) => s.posGroup !== 'GK'));
  }

  if (exactGroupOpen.length > 0) return exactGroupOpen[0];
  if (!allowFlex) return null;
  return open.find((s) => s.posGroup !== 'GK') ?? null;
}

/**
 * Swap two outfield squad slots (rejects GK slot 0).
 */
export function swapSquadSlots(
  squad: AcquiredPlayer[],
  formation: FormationKey,
  fromSlot: number,
  toSlot: number,
): { ok: true; squad: AcquiredPlayer[] } | { ok: false; error: string } {
  const slots = getSlotsForFormation(formation);
  const slotA = slots.find((s) => s.index === fromSlot);
  const slotB = slots.find((s) => s.index === toSlot);
  if (!slotA || !slotB) {
    return { ok: false, error: 'Invalid slot selection.' };
  }
  if (fromSlot === toSlot) {
    return { ok: true, squad };
  }
  if (slotA.posGroup === 'GK' || slotB.posGroup === 'GK') {
    return { ok: false, error: 'Goalkeeper cannot swap with an outfield slot.' };
  }
  const hasA = squad.some((p) => p.slotIndex === fromSlot);
  const hasB = squad.some((p) => p.slotIndex === toSlot);
  if (!hasA && !hasB) {
    return { ok: false, error: 'Select at least one filled slot to swap.' };
  }
  const next = squad.map((p) => {
    if (p.slotIndex === fromSlot) {
      return { ...p, slotIndex: slotB.index, slotLabel: slotB.label };
    }
    if (p.slotIndex === toSlot) {
      return { ...p, slotIndex: slotA.index, slotLabel: slotA.label };
    }
    return p;
  });
  return { ok: true, squad: next };
}

export function countOpenSlots(
  squad: AcquiredPlayer[],
  formation: FormationKey,
): number {
  return Math.max(0, getSlotsForFormation(formation).length - squad.length);
}

export function countOpenSlotsByGroup(
  squad: AcquiredPlayer[],
  formation: FormationKey,
): Record<PositionGroup, number> {
  const slots = getSlotsForFormation(formation);
  const taken = new Set(squad.map((p) => p.slotIndex));
  const counts: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const s of slots) {
    if (!taken.has(s.index)) counts[s.posGroup] += 1;
  }
  return counts;
}

export function computeMaxBid(
  budget: number,
  squad: AcquiredPlayer[],
  formation: FormationKey,
  minReservePerSlot: number,
): number {
  const open = countOpenSlots(squad, formation);
  if (open <= 0) return 0;
  const reserved = Math.max(0, open - 1) * minReservePerSlot;
  return Math.max(0, budget - reserved);
}

export function getDealRating(paid: number, baseValue: number): DealRating {
  if (baseValue <= 0) return 'FAIR';
  const ratio = paid / baseValue;
  if (ratio <= 0.78) return 'STEAL';
  if (ratio <= 0.94) return 'GREAT';
  if (ratio <= 1.12) return 'FAIR';
  if (ratio <= 1.32) return 'OVERPAY';
  return 'MASSIVE_OVERPAY';
}

export function getDealLabel(rating: DealRating): string {
  switch (rating) {
    case 'STEAL':
      return 'Bargain Steal';
    case 'GREAT':
      return 'Great Value';
    case 'FAIR':
      return 'Fair Price';
    case 'OVERPAY':
      return 'Overpay';
    case 'MASSIVE_OVERPAY':
      return 'Huge Overpay';
  }
}

export function formatMoney(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(amount))}M`;
}

export function positionToGroup(position: string): PositionGroup {
  const p = position.trim().toUpperCase();
  if (p === 'GK') return 'GK';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB', 'DEF', 'SW'].includes(p)) return 'DEF';
  if (['CM', 'CDM', 'CAM', 'LM', 'RM', 'MID', 'DM', 'AM'].includes(p)) return 'MID';
  return 'ATT';
}
