import { fcMobileData, fcMobilePools } from './fc-mobile-pools';
import { fc27Data, fc27Pools } from './fc27-pools';
import type { GameMode, PoolDataset, PoolSummary, PositionGroup, PublicModeMeta } from '../shared/types';

export function getAllPools(): PoolDataset[] {
  return [...fcMobilePools, ...fc27Pools];
}

export function getPoolsByMode(mode: GameMode): PoolDataset[] {
  return mode === 'fc-mobile' ? fcMobilePools : fc27Pools;
}

export function getPoolById(poolId: string): PoolDataset | null {
  return getAllPools().find((p) => p.id === poolId) ?? null;
}

export function getModeMeta(mode: GameMode) {
  return mode === 'fc-mobile' ? fcMobileData.meta : fc27Data.meta;
}

export function getPublicModeMeta(mode: GameMode): PublicModeMeta {
  const meta = getModeMeta(mode);
  return { mode: meta.mode, season: meta.season };
}

export function summarizePool(pool: PoolDataset): PoolSummary {
  const counts: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const p of pool.players) {
    counts[p.posGroup] += 1;
  }
  return {
    id: pool.id,
    mode: pool.mode,
    name: pool.name,
    shortName: pool.shortName,
    description: pool.description,
    badge: pool.badge,
    defaultBudget: pool.defaultBudget,
    defaultReserve: pool.defaultReserve,
    defaultIncrement: pool.defaultIncrement,
    ovrRange: pool.ovrRange,
    playerCount: pool.players.length,
    counts,
  };
}

export function getPoolSummaries(mode?: GameMode): PoolSummary[] {
  const list = mode ? getPoolsByMode(mode) : getAllPools();
  return list.map(summarizePool);
}
