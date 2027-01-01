/**
 * OutbidFC Weekly Data Sync Pipeline
 * Runs every Thursday at 01:30 UTC (06:30 AM PKT) via GitHub Actions or manually: `npm run sync:pools`.
 *
 * Strictly fetches open, publicly permitted JSON feeds listed in scripts/sources.json.
 * Never attempts to bypass bot protections, captchas, or restricted endpoints.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

const VALID_GROUPS = new Set(['GK', 'DEF', 'MID', 'ATT']);
const VALID_RARITIES = new Set(['gold', 'promo', 'winter', 'toty', 'ucl', 'hero', 'icon']);

function toPosGroup(pos) {
  const p = String(pos || 'ST').trim().toUpperCase();
  if (p === 'GK') return 'GK';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB', 'DEF'].includes(p)) return 'DEF';
  if (['CM', 'CDM', 'CAM', 'LM', 'RM', 'MID'].includes(p)) return 'MID';
  return 'ATT';
}

function validateCard(card) {
  if (!card || typeof card.id !== 'string' || typeof card.name !== 'string') return false;
  if (!card.name.trim() || !VALID_GROUPS.has(card.posGroup)) return false;
  if (!VALID_RARITIES.has(card.rarity)) return false;
  if (typeof card.ovr !== 'number' || card.ovr < 40 || card.ovr > 130) return false;
  if (typeof card.baseValue !== 'number' || card.baseValue < 3 || card.baseValue > 200) return false;
  return true;
}

function validatePoolFile(fileJson, fileName) {
  if (!fileJson?.meta || !Array.isArray(fileJson?.pools) || fileJson.pools.length === 0) {
    throw new Error(`${fileName}: missing meta or pools array`);
  }
  const seenIds = new Set();
  for (const pool of fileJson.pools) {
    if (!pool.id || !Array.isArray(pool.players) || pool.players.length < 16) {
      throw new Error(`${fileName}: pool "${pool?.id}" has fewer than 16 players`);
    }
    const counts = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
    for (const card of pool.players) {
      if (!validateCard(card)) {
        throw new Error(`${fileName}: invalid card in pool "${pool.id}": ${JSON.stringify(card)}`);
      }
      if (seenIds.has(card.id)) {
        throw new Error(`${fileName}: duplicate card id "${card.id}"`);
      }
      seenIds.add(card.id);
      counts[card.posGroup] += 1;
    }
    for (const g of ['GK', 'DEF', 'MID', 'ATT']) {
      if (counts[g] < 3) {
        throw new Error(`${fileName}: pool "${pool.id}" needs at least 3 ${g} players (found ${counts[g]})`);
      }
    }
  }
}

async function fetchOpenFeed(source) {
  if (!source.enabled) return [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(source.url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'OutbidFC-DataSync/1.0' },
    });
    if (!res.ok) {
      console.log(`[sync] Skipping "${source.name}" (HTTP ${res.status})`);
      return [];
    }
    const data = await res.json();
    const list = Array.isArray(data) ? data : Array.isArray(data?.cards) ? data.cards : Array.isArray(data?.players) ? data.players : [];
    const normalized = [];
    for (const raw of list.slice(0, source.maxAdd || 16)) {
      const name = String(raw?.name ?? raw?.player_name ?? '').trim();
      const ovr = Math.round(Number(raw?.ovr ?? raw?.rating ?? 0));
      if (!name || ovr < 95 || ovr > 130) continue;
      const position = String(raw?.position ?? raw?.pos ?? 'ST').trim().toUpperCase().slice(0, 4);
      const posGroup = toPosGroup(position);
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24);
      normalized.push({
        id: `feed-${slug}-${ovr}`,
        name: name.slice(0, 40),
        position,
        posGroup,
        ovr,
        nation: String(raw?.nation ?? raw?.country ?? 'World').trim().slice(0, 24),
        club: String(raw?.club ?? raw?.team ?? 'FC Mobile').trim().slice(0, 28),
        program: String(raw?.program ?? raw?.event ?? 'Community Sync').trim().slice(0, 28),
        rarity: ovr >= 118 ? 'toty' : 'promo',
        baseValue: Math.max(12, Math.min(55, Math.round((ovr - 98) * 1.65))),
        stats: {
          pac: Math.max(70, Math.min(126, ovr - 2)),
          sho: Math.max(60, Math.min(125, posGroup === 'ATT' ? ovr - 1 : ovr - 14)),
          pas: Math.max(70, Math.min(124, posGroup === 'MID' ? ovr : ovr - 8)),
          dri: Math.max(70, Math.min(126, ovr - 3)),
          def: Math.max(55, Math.min(125, posGroup === 'DEF' ? ovr : ovr - 26)),
          phy: Math.max(65, Math.min(123, ovr - 7)),
        },
      });
    }
    console.log(`[sync] Parsed ${normalized.length} candidate cards from "${source.name}"`);
    return normalized;
  } catch (err) {
    console.log(`[sync] Optional source "${source.name}" unavailable: ${err.message}`);
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  const sourcesRaw = await readFile(resolve(__dirname, 'sources.json'), 'utf8');
  const sources = JSON.parse(sourcesRaw);

  const fcmPath = resolve(rootDir, 'src/data/json/fc-mobile.json');
  const fc27Path = resolve(rootDir, 'src/data/json/fc27.json');

  const fcmJson = JSON.parse(await readFile(fcmPath, 'utf8'));
  const fc27Json = JSON.parse(await readFile(fc27Path, 'utf8'));

  let added = 0;
  for (const source of sources.fcMobile || []) {
    const candidates = await fetchOpenFeed(source);
    const targetPool = fcmJson.pools.find((p) => p.id === source.targetPoolId);
    if (!targetPool || candidates.length === 0) continue;
    const existingKeys = new Set(
      fcmJson.pools.flatMap((p) => p.players.map((pl) => `${pl.name.toLowerCase()}:${pl.ovr}`))
    );
    const existingIds = new Set(fcmJson.pools.flatMap((p) => p.players.map((pl) => pl.id)));
    for (const c of candidates) {
      const key = `${c.name.toLowerCase()}:${c.ovr}`;
      if (existingKeys.has(key) || existingIds.has(c.id)) continue;
      if (validateCard(c)) {
        const matchWithImage = fcmJson.pools
          .flatMap((p) => p.players)
          .find((pl) => pl.name.toLowerCase() === c.name.toLowerCase() && pl.imageUrl);
        if (matchWithImage?.imageUrl) c.imageUrl = matchWithImage.imageUrl;
        if (matchWithImage?.nationCode) c.nationCode = matchWithImage.nationCode;
        targetPool.players.push(c);
        existingKeys.add(key);
        existingIds.add(c.id);
        added += 1;
      }
    }
  }

  validatePoolFile(fcmJson, 'fc-mobile.json');
  validatePoolFile(fc27Json, 'fc27.json');

  if (added > 0) {
    const today = new Date().toISOString().slice(0, 10);
    fcmJson.meta.updatedAt = new Date().toISOString();
    for (const pool of fcmJson.pools) {
      if (pool.id === 'fcm-weekly-meta') pool.updatedAt = today;
    }
    await writeFile(fcmPath, JSON.stringify(fcmJson, null, 2) + '\n', 'utf8');
    console.log(`[sync] Added ${added} new cards and updated fc-mobile.json`);
  } else {
    console.log('[sync] All pools valid. No new cards added.');
  }
}

main().catch((err) => {
  console.error('[sync] Validation FAILED:', err.message);
  process.exit(1);
});
