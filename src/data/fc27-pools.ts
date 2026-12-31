import fc27Json from './json/fc27.json';
import type { PoolFileJson } from '../shared/types';

export const fc27Data = fc27Json as PoolFileJson;
export const fc27Pools = fc27Data.pools;
