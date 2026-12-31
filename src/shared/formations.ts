import type {
  AcquiredPlayer,
  DealRating,
  FormationKey,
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

export function findOpenSlot(
  squad: AcquiredPlayer[],
  formation: FormationKey,
  posGroup: PositionGroup,
  allowFlex = false,
): FormationSlot | null {
  const slots = getSlotsForFormation(formation);
  const taken = new Set(squad.map((p) => p.slotIndex));
  const exact = slots.find((s) => s.posGroup === posGroup && !taken.has(s.index));
  if (exact) return exact;
  if (!allowFlex) return null;
  if (posGroup === 'GK') return null;
  return slots.find((s) => s.posGroup !== 'GK' && !taken.has(s.index)) ?? null;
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
