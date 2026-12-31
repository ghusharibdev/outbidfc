import fcMobileJson from './json/fc-mobile.json';
import type { PoolFileJson } from '../shared/types';

export const fcMobileData = fcMobileJson as PoolFileJson;
export const fcMobilePools = fcMobileData.pools;
