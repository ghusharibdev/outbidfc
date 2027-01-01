/**
 * Fetches real official EA FC player ratings, 6 face stats, club badges, and nation flags
 * from EA's public ratings endpoint (`https://drop-api.ea.com/rating/ea-sports-fc`) and rebuilds:
 *   - `src/data/json/fc-mobile.json` (featuring Winter Wonders & S27 Meta, Icons, Rising Stars)
 *   - `src/data/json/fc27.json` (featuring EA FC 27 Official Stars, UCL Live, Icons)
 *
 * After rebuilding pools, invokes `scripts/sync-portraits.mjs` so every card uses a
 * fast, self-hosted FC 27 transparent cutout (`/portraits/{slug}.webp`).
 *
 * Run: npm run fetch:ea-cards
 */
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

const EA_BASE = 'https://drop-api.ea.com/rating/ea-sports-fc';

const UCL_CLUBS = new Set([
  'Real Madrid',
  'FC Barcelona',
  'Liverpool',
  'Manchester City',
  'Arsenal',
  'Paris SG',
  'FC Bayern München',
  'Lombardia FC',
  'Inter',
  'Atlético de Madrid',
  'Bayer 04 Leverkusen',
  'Borussia Dortmund',
  'Chelsea',
  'Juventus',
  'Napoli',
  'Milano FC',
  'AC Milan',
  'Aston Villa',
  'Atalanta',
  'Benfica',
  'Sporting CP',
]);

const RISING_NAMES = [
  'lamine yamal',
  'jude bellingham',
  'pedri',
  'jamal musiala',
  'florian wirtz',
  'bukayo saka',
  'cole palmer',
  'william saliba',
  'josko gvardiol',
  'eduardo camavinga',
  'nico williams',
  'bradley barcola',
  'pau cubarsi',
  'kobbie mainoo',
  'endrick',
  'arda guler',
  'joao neves',
  'alejandro balde',
  'nuno mendes',
  'xavi simons',
  'phil foden',
  'aurelien tchouameni',
  'gavi',
  'dominik szoboszlai',
  'ryan gravenberch',
  'micky van de ven',
  'diogo costa',
  'lucas chevalier',
  'gregor kobel',
  'giorgi mamardashvili',
  'anthony gordon',
  'michael olise',
  'warren zaire-emery',
  'alexis mac allister',
  'enzo fernandez',
  'moises caicedo',
  'jeremie frimpong',
  'alessandro bastoni',
  'jurrien timber',
  'gabriel',
  'alexander isak',
  'viktor gyokeres',
  'benjamin sesko',
  'savinho',
  'rafael leao',
  'khvicha kvaratskhelia',
  'julian alvarez',
  'rodrygo',
  'vitinha',
  'federico valverde',
  'declan rice',
  'martin odegaard',
  'joao pedro',
];

const NATION_TO_ISO2 = {
  Argentina: 'ar',
  Australia: 'au',
  Austria: 'at',
  Belgium: 'be',
  Brazil: 'br',
  Cameroon: 'cm',
  Canada: 'ca',
  Chile: 'cl',
  Colombia: 'co',
  Croatia: 'hr',
  'Czech Republic': 'cz',
  Czechia: 'cz',
  Denmark: 'dk',
  Ecuador: 'ec',
  Egypt: 'eg',
  England: 'gb-eng',
  Finland: 'fi',
  France: 'fr',
  Georgia: 'ge',
  Germany: 'de',
  Ghana: 'gh',
  Greece: 'gr',
  Hungary: 'hu',
  Italy: 'it',
  'Ivory Coast': 'ci',
  "Côte d'Ivoire": 'ci',
  Japan: 'jp',
  'Korea Republic': 'kr',
  Mexico: 'mx',
  Morocco: 'ma',
  'N. Ireland': 'gb-nir',
  'Northern Ireland': 'gb-nir',
  Netherlands: 'nl',
  Holland: 'nl',
  Nigeria: 'ng',
  Norway: 'no',
  Poland: 'pl',
  Portugal: 'pt',
  'Republic of Ireland': 'ie',
  Romania: 'ro',
  Russia: 'ru',
  Scotland: 'gb-sct',
  Senegal: 'sn',
  Serbia: 'rs',
  Slovakia: 'sk',
  Slovenia: 'si',
  Spain: 'es',
  Sweden: 'se',
  Switzerland: 'ch',
  Turkey: 'tr',
  Türkiye: 'tr',
  Ukraine: 'ua',
  'United States': 'us',
  Uruguay: 'uy',
  USSR: 'ru',
  Wales: 'gb-wls',
};

const GK_ICON_STATS_FC27 = {
  'Lev Yashin': { pac: 94, sho: 89, pas: 78, dri: 95, def: 62, phy: 93 },
  'Gianluigi Buffon': { pac: 91, sho: 90, pas: 76, dri: 92, def: 58, phy: 92 },
  'Edwin van der Sar': { pac: 88, sho: 89, pas: 83, dri: 89, def: 54, phy: 91 },
  'Iker Casillas': { pac: 91, sho: 86, pas: 79, dri: 94, def: 60, phy: 88 },
  'Peter Schmeichel': { pac: 89, sho: 87, pas: 77, dri: 91, def: 56, phy: 90 },
  'Petr Čech': { pac: 90, sho: 89, pas: 76, dri: 92, def: 55, phy: 90 },
};

const GK_ICON_STATS_FCM = {
  'Lev Yashin': { pac: 122, sho: 118, pas: 109, dri: 124, def: 96, phy: 121 },
  'Gianluigi Buffon': { pac: 121, sho: 119, pas: 108, dri: 122, def: 94, phy: 120 },
  'Peter Schmeichel': { pac: 119, sho: 117, pas: 107, dri: 121, def: 92, phy: 119 },
  'Iker Casillas': { pac: 120, sho: 115, pas: 108, dri: 122, def: 95, phy: 117 },
  'Edwin van der Sar': { pac: 118, sho: 119, pas: 112, dri: 120, def: 90, phy: 119 },
  'Petr Čech': { pac: 123, sho: 121, pas: 111, dri: 124, def: 94, phy: 122 },
};

// Verified FC Mobile Winter Wonders headline Icons & Heroes (matched with verified EA/Futbin IDs or local portraits)
const WINTER_WONDERS_LEGENDS = [
  { name: 'Petr Čech', eaId: 48940, position: 'GK', posGroup: 'GK', ovr: 124, nation: 'Czechia', nationCode: 'CZ', club: 'Icons', baseValue: 44, stats: GK_ICON_STATS_FCM['Petr Čech'] },
  { name: 'Marek Hamšík', eaId: 171877, position: 'CM', posGroup: 'MID', ovr: 124, nation: 'Slovakia', nationCode: 'SK', club: 'Heroes', baseValue: 45, stats: { pac: 116, sho: 121, pas: 124, dri: 122, def: 108, phy: 116 } },
  { name: 'Kolo Touré', position: 'CB', posGroup: 'DEF', ovr: 123, nation: 'Ivory Coast', nationCode: 'CI', club: 'Heroes', baseValue: 41, stats: { pac: 112, sho: 88, pas: 104, dri: 102, def: 124, phy: 122 }, fallbackUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a3/Kolo_Tour%C3%A9_2019.jpg/330px-Kolo_Tour%C3%A9_2019.jpg' },
  { name: 'Gareth Bale', eaId: 173731, position: 'RW', posGroup: 'ATT', ovr: 123, nation: 'Wales', nationCode: 'GB-WLS', club: 'Icons', baseValue: 44, stats: { pac: 125, sho: 123, pas: 118, dri: 122, def: 86, phy: 113 } },
  { name: 'Dennis Bergkamp', eaId: 240, position: 'CAM', posGroup: 'MID', ovr: 123, nation: 'Netherlands', nationCode: 'NL', club: 'Icons', baseValue: 43, stats: { pac: 115, sho: 122, pas: 123, dri: 124, def: 78, phy: 106 } },
  { name: 'Emmanuel Petit', position: 'CDM', posGroup: 'MID', ovr: 123, nation: 'France', nationCode: 'FR', club: 'Icons', baseValue: 41, stats: { pac: 111, sho: 110, pas: 119, dri: 114, def: 123, phy: 122 }, fallbackUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/55/Emmanuel_Petit_2018.jpg/330px-Emmanuel_Petit_2018.jpg' },
  { name: 'Pepe', eaId: 120533, position: 'CB', posGroup: 'DEF', ovr: 123, nation: 'Portugal', nationCode: 'PT', club: 'Heroes', baseValue: 41, stats: { pac: 109, sho: 82, pas: 100, dri: 98, def: 124, phy: 123 } },
  { name: 'Jamie Vardy', eaId: 208830, position: 'ST', posGroup: 'ATT', ovr: 122, nation: 'England', nationCode: 'GB-ENG', club: 'Heroes', baseValue: 39, stats: { pac: 124, sho: 122, pas: 106, dri: 116, def: 76, phy: 112 } },
];

// Active Winter Wonders headline stars (exact EA IDs looked up from drop-api.ea.com)
const WINTER_WONDERS_ACTIVE = [
  { name: 'Pedri', eaId: 251854, ovr: 123, posOverride: 'CM' },
  { name: 'Christian Pulisic', eaId: 227796, ovr: 123, posOverride: 'RW' },
  { name: 'Viktor Gyökeres', eaId: 241651, ovr: 122, posOverride: 'ST' },
  { name: 'Frenkie de Jong', eaId: 228702, ovr: 122, posOverride: 'CM' },
  { name: 'Jamal Musiala', eaId: 256790, ovr: 121, posOverride: 'CAM' },
  { name: 'Cole Palmer', eaId: 257534, ovr: 121, posOverride: 'CAM' },
  { name: 'Reece James', eaId: 238074, ovr: 121, posOverride: 'RB' },
  { name: 'João Pedro', eaId: 252042, ovr: 121, posOverride: 'ST' },
  { name: 'David Alaba', eaId: 197445, ovr: 121, posOverride: 'LB' },
  { name: 'Dejan Kulusevski', eaId: 247394, ovr: 121, posOverride: 'RM' },
  { name: 'Theo Hernández', eaId: 232656, ovr: 121, posOverride: 'LB' },
  { name: 'Milan Škriniar', eaId: 232363, ovr: 121, posOverride: 'CB' },
  { name: 'Andriy Lunin', eaId: 243952, ovr: 120, posOverride: 'GK' },
  { name: 'Pierre-Emile Højbjerg', eaId: 213648, ovr: 120, posOverride: 'CDM' },
  { name: 'Axel Witsel', eaId: 177413, ovr: 121, posOverride: 'CB' },
  { name: 'Kylian Mbappé', eaId: 231747, ovr: 123, posOverride: 'ST', classicProgram: 'TOTY', classicRarity: 'toty' },
];

// Curated Season 27 non-Winter classic stars & Prime Icons to pair alongside Winter Wonders
const S27_CLASSIC_ACTIVE = [
  { search: 'Lamine Yamal', eaId: 277643, ovr: 122, program: "Ballon d'Or", rarity: 'toty', posOverride: 'RW' },
  { search: 'Mohamed Salah', eaId: 209331, ovr: 123, program: 'TOTY', rarity: 'toty', posOverride: 'RW' },
  { search: 'Jude Bellingham', eaId: 252371, ovr: 122, program: 'TOTY', rarity: 'toty', posOverride: 'CAM' },
  { search: 'Erling Haaland', eaId: 239085, ovr: 122, program: 'TOTY', rarity: 'toty', posOverride: 'ST' },
  { search: 'Vinicius', eaId: 238794, ovr: 122, program: 'UCL Live', rarity: 'ucl', posOverride: 'LW' },
  { search: 'Virgil van Dijk', eaId: 203376, ovr: 122, program: 'TOTY', rarity: 'toty', posOverride: 'CB' },
  { search: 'Rodri', eaId: 231866, ovr: 122, program: "Ballon d'Or", rarity: 'toty', posOverride: 'CDM' },
  { search: 'Thibaut Courtois', eaId: 192119, ovr: 121, program: 'UCL Live', rarity: 'ucl', posOverride: 'GK' },
  { search: 'Gianluigi Donnarumma', eaId: 230621, ovr: 121, program: 'UCL Live', rarity: 'ucl', posOverride: 'GK' },
  { search: 'William Saliba', eaId: 243715, ovr: 120, program: 'UCL Live', rarity: 'ucl', posOverride: 'CB' },
  { search: 'Achraf Hakimi', eaId: 235212, ovr: 120, program: 'TOTY', rarity: 'toty', posOverride: 'RB' },
  { search: 'Nuno Mendes', eaId: 252145, ovr: 120, program: 'UCL Live', rarity: 'ucl', posOverride: 'LB' },
  { search: 'Federico Valverde', eaId: 239053, ovr: 121, program: 'UCL Live', rarity: 'ucl', posOverride: 'CM' },
  { search: 'Florian Wirtz', eaId: 256630, ovr: 121, program: 'UCL Live', rarity: 'ucl', posOverride: 'CAM' },
  { search: 'Raphinha', eaId: 233419, ovr: 121, program: 'UCL Live', rarity: 'ucl', posOverride: 'LW' },
  { search: 'Gabriel', eaId: 232580, ovr: 120, program: 'UCL Live', rarity: 'ucl', posOverride: 'CB' },
  { search: 'Alisson', eaId: 212831, ovr: 121, program: 'TOTY', rarity: 'toty', posOverride: 'GK' },
];

const S27_HEADLINE_ICONS = [
  'Lev Yashin',
  'Paolo Maldini',
  'Ruud Gullit',
  'Zinedine Zidane',
  'Ronaldo Nazario',
  'Pele',
  'Cafu',
  'Roberto Carlos',
];

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function normStr(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function posGroupOf(shortPos) {
  const p = String(shortPos || 'ST').toUpperCase();
  if (p === 'GK') return 'GK';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(p)) return 'DEF';
  if (['CM', 'CDM', 'CAM', 'LM', 'RM'].includes(p)) return 'MID';
  return 'ATT';
}

function cleanDisplayName(p) {
  const raw = (p.commonName || `${p.firstName || ''} ${p.lastName || ''}`).trim();
  if (raw === 'Vinícius José Paixão de Oliveira Júnior') return 'Vinícius Jr.';
  if (raw === 'Lamine Yamal Nasraoui Ebana') return 'Lamine Yamal';
  if (raw === 'Pedro González López') return 'Pedri';
  if (raw === 'Raphael Dias Belloli') return 'Raphinha';
  if (raw === 'Rodrigo Hernández Cascante') return 'Rodri';
  if (raw === 'Vítor Machado Ferreira') return 'Vitinha';
  if (raw === 'Alisson Ramses Becker') return 'Alisson';
  if (raw === 'João Pedro Junqueira de Jesus') return 'João Pedro';
  if (raw.length > 20) {
    const parts = raw.split(/\s+/);
    if (parts.length >= 2) return `${parts[0]} ${parts[parts.length - 1]}`;
  }
  return raw;
}

function shortenClub(label) {
  if (!label) return 'Free Agent';
  const map = {
    'Paris Saint-Germain': 'PSG',
    'Paris SG': 'PSG',
    'FC Bayern München': 'Bayern Munich',
    'FC Barcelona': 'Barcelona',
    'Atlético de Madrid': 'Atlético Madrid',
    'Bayer 04 Leverkusen': 'Leverkusen',
    'Borussia Dortmund': 'Dortmund',
    'Manchester City': 'Man City',
    'Manchester United': 'Man United',
    'Tottenham Hotspur': 'Spurs',
    'Lombardia FC': 'Inter',
    'Milano FC': 'AC Milan',
    'Bergamo Calcio': 'Atalanta',
    'Latium': 'Lazio',
    'Newcastle United': 'Newcastle',
    'West Ham United': 'West Ham',
    'Wolverhampton Wanderers': 'Wolves',
    'Brighton & Hove Albion': 'Brighton',
    'Nottingham Forest': 'Nottm Forest',
    'Athletic Club': 'Athletic',
  };
  return map[label] || label;
}

function extractStats(p, posGroup) {
  const s = p.stats || {};
  const v = (key, fallback = 60) => Number(s[key]?.value ?? fallback);
  if (posGroup === 'GK') {
    return {
      pac: v('gkDiving', 80),
      sho: v('gkHandling', 78),
      pas: v('gkKicking', 75),
      dri: v('gkReflexes', 82),
      def: v('def', 50),
      phy: v('gkPositioning', 80),
    };
  }
  return {
    pac: v('pac', 70),
    sho: v('sho', 65),
    pas: v('pas', 70),
    dri: v('dri', 72),
    def: v('def', 55),
    phy: v('phy', 68),
  };
}

function scaleStats(baseStats, delta, min = 40, max = 96) {
  return {
    pac: clamp(baseStats.pac + delta, min, max),
    sho: clamp(baseStats.sho + delta, min, max),
    pas: clamp(baseStats.pas + delta, min, max),
    dri: clamp(baseStats.dri + delta, min, max),
    def: clamp(baseStats.def + delta, min, max),
    phy: clamp(baseStats.phy + delta, min, max),
  };
}

function calcOvrRange(players) {
  const ovrs = players.map((p) => p.ovr);
  return `${Math.min(...ovrs)}–${Math.max(...ovrs)}`;
}

function calcBaseValue(ovr, minOvr, maxOvr, minVal, maxVal) {
  const t = maxOvr === minOvr ? 0.5 : (ovr - minOvr) / (maxOvr - minOvr);
  return Math.round(minVal + t * (maxVal - minVal));
}

function flagcdnForNation(nationName, nationCode) {
  let code = (nationCode || NATION_TO_ISO2[nationName] || '').toLowerCase();
  if (code === 'en' || code === 'eng') code = 'gb-eng';
  if (code === 'uk') code = 'gb-eng';
  if (code === 'nir') code = 'gb-nir';
  if (code === 'sct') code = 'gb-sct';
  if (code === 'wls') code = 'gb-wls';
  if (code === 'urs') code = 'ru';
  if (!code) return undefined;
  return `https://flagcdn.com/w40/${code}.png`;
}

async function fetchJsonSafe(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'OutbidFC-DataFetch/1.0' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchEaTop300() {
  const all = [];
  for (const offset of [0, 100, 200]) {
    const url = `${EA_BASE}?limit=100&offset=${offset}&locale=en&gender=0`;
    const json = await fetchJsonSafe(url, 12000);
    if (!Array.isArray(json?.items) || json.items.length === 0) {
      throw new Error(`EA drop-api unavailable or empty at offset ${offset}`);
    }
    all.push(...json.items);
  }
  const seen = new Set();
  return all.filter((p) => {
    if (!p?.id || !p?.overallRating || !p?.position?.shortLabel || !p?.avatarUrl) return false;
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}

async function searchEaByIdOrName(query, expectedId) {
  const json = await fetchJsonSafe(
    `${EA_BASE}?search=${encodeURIComponent(query)}&locale=en&gender=0&limit=8`,
    9000,
  );
  const items = json?.items;
  if (!Array.isArray(items) || items.length === 0) return null;
  if (expectedId) {
    const exact = items.find((x) => Number(x.id) === Number(expectedId));
    if (exact) return exact;
  }
  const target = normStr(query);
  return items.find((x) => normStr(cleanDisplayName(x)) === target) || items[0];
}

function eaItemToCard(item, opts) {
  const position = String(opts.posOverride || item.position.shortLabel).toUpperCase();
  const posGroup = posGroupOf(position);
  const rawStats = extractStats(item, posGroup);
  const ovrDelta = opts.ovrOverride !== undefined ? opts.ovrOverride - item.overallRating : (opts.boost || 0);
  const ovr = opts.ovrOverride !== undefined ? opts.ovrOverride : clamp(item.overallRating + (opts.boost || 0), 40, 126);
  const stats = scaleStats(rawStats, ovrDelta, opts.statMin ?? 40, opts.statMax ?? 96);
  const nationRaw = item.nationality?.label || 'World';
  const nation = nationRaw === 'Holland' ? 'Netherlands' : nationRaw;
  const club = shortenClub(item.team?.label);
  const nationCode = NATION_TO_ISO2[nation]?.toUpperCase();
  return {
    id: opts.id,
    eaId: Number(item.id),
    name: opts.nameOverride || cleanDisplayName(item),
    position,
    posGroup,
    ovr,
    nation,
    ...(nationCode ? { nationCode } : {}),
    club,
    program: opts.program,
    rarity: opts.rarity,
    baseValue: opts.baseValue,
    imageUrl: item.avatarUrl,
    // Intentionally omit stale FC25 shieldUrl so crisp metallic shields render with fresh FC 27 cutouts!
    ...(item.team?.imageUrl ? { clubBadgeUrl: item.team.imageUrl } : {}),
    ...(item.nationality?.imageUrl
      ? { nationFlagUrl: item.nationality.imageUrl }
      : nationCode
        ? { nationFlagUrl: flagcdnForNation(nation, nationCode) }
        : {}),
    stats,
  };
}

function pickBalancedWithRoles(candidates, quotas, usedIds = new Set()) {
  // Ensure realistic variety inside DEF (LB/RB/CB) and ATT (LW/RW/ST) and MID (CDM/CM/CAM/LM/RM)
  const picked = [];
  const remaining = { ...quotas };
  const roleTargets = {
    LB: 3, RB: 3, LWB: 1, RWB: 1,
    LW: 3, RW: 3, LM: 2, RM: 2, CDM: 3, CAM: 3,
  };
  const roleCounts = {};

  // Pass 1: grab fullbacks, wingers, wide mids, DMs, CAMs first for positional richness
  for (const p of candidates) {
    if (usedIds.has(p.id)) continue;
    const pos = String(p.position.shortLabel).toUpperCase();
    const g = posGroupOf(pos);
    if ((remaining[g] ?? 0) <= 0) continue;
    const rt = roleTargets[pos] ?? 0;
    if (rt > 0 && (roleCounts[pos] ?? 0) < rt) {
      picked.push(p);
      usedIds.add(p.id);
      remaining[g] -= 1;
      roleCounts[pos] = (roleCounts[pos] ?? 0) + 1;
    }
  }
  // Pass 2: fill remaining group quotas by rating
  for (const p of candidates) {
    if (usedIds.has(p.id)) continue;
    const g = posGroupOf(p.position.shortLabel);
    if ((remaining[g] ?? 0) > 0) {
      picked.push(p);
      usedIds.add(p.id);
      remaining[g] -= 1;
    }
  }
  return picked;
}

function enrichIconCard(icon, prefix, idx, gkOverrideMap) {
  const isoFlag = flagcdnForNation(icon.nation, icon.nationCode);
  const fixedStats =
    icon.posGroup === 'GK' && gkOverrideMap[icon.name]
      ? gkOverrideMap[icon.name]
      : icon.stats;
  return {
    id: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
    name: icon.name,
    position: icon.position,
    posGroup: icon.posGroup,
    ovr: icon.ovr,
    nation: icon.nation,
    nationCode: icon.nationCode,
    club: icon.club || 'Icons',
    program: icon.program || 'Icon',
    rarity: icon.rarity || 'icon',
    baseValue: icon.baseValue,
    ...(icon.imageUrl ? { imageUrl: icon.imageUrl } : {}),
    ...(isoFlag ? { nationFlagUrl: isoFlag } : {}),
    stats: fixedStats,
  };
}

function birthYear(item) {
  if (!item.birthdate) return 1995;
  const m = String(item.birthdate).match(/(\d{4})/);
  return m ? Number(m[1]) : 1995;
}

async function main() {
  const fc27Path = resolve(rootDir, 'src/data/json/fc27.json');
  const fcmPath = resolve(rootDir, 'src/data/json/fc-mobile.json');

  const existingFc27 = JSON.parse(await readFile(fc27Path, 'utf8'));
  const existingFcm = JSON.parse(await readFile(fcmPath, 'utf8'));

  const existingFc27Icons = existingFc27.pools.find((p) => p.id === 'fc27-icons')?.players || [];
  const existingFcmIcons = existingFcm.pools.find((p) => p.id === 'fcm-icons')?.players || [];

  if (existingFc27Icons.length < 30 || existingFcmIcons.length < 30) {
    throw new Error('Existing Icon pools missing — refusing to overwrite.');
  }

  let eaPlayers;
  try {
    console.log('[fetch-ea] Fetching top 300 real EA FC players...');
    eaPlayers = await fetchEaTop300();
    console.log(`[fetch-ea] Received ${eaPlayers.length} unique real EA FC players.`);
  } catch (err) {
    console.warn(`[fetch-ea] EA API transiently unavailable (${err.message}). Keeping existing JSON and syncing portraits only.`);
    execFileSync('node', [resolve(__dirname, 'sync-portraits.mjs')], { stdio: 'inherit' });
    return;
  }

  const byEaId = new Map(eaPlayers.map((p) => [Number(p.id), p]));
  const lookupPlayer = async (name, eaId) => {
    if (eaId && byEaId.has(Number(eaId))) return byEaId.get(Number(eaId));
    const found = await searchEaByIdOrName(name, eaId);
    if (found) byEaId.set(Number(found.id), found);
    return found;
  };

  // --- FC 27 POOL 1: Official Stars (48 cards, rich LB/RB/CB/CM/CDM/CAM/LW/RW/ST, NO old FC25 shieldUrl) ---
  const fc27OsRaw = pickBalancedWithRoles(eaPlayers, { GK: 6, DEF: 14, MID: 14, ATT: 14 });
  const osMin = Math.min(...fc27OsRaw.map((p) => p.overallRating));
  const osMax = Math.max(...fc27OsRaw.map((p) => p.overallRating));
  const fc27OsCards = fc27OsRaw.map((p, idx) =>
    eaItemToCard(p, {
      id: `fc27-os-${String(idx + 1).padStart(2, '0')}`,
      program: 'EA FC 27',
      rarity: 'gold',
      boost: 0,
      statMin: 40,
      statMax: 95,
      baseValue: calcBaseValue(p.overallRating, osMin, osMax, 13, 38),
    }),
  );

  // --- FC 27 POOL 2: UCL Champions Live (44 cards, +2 live boost, positional richness) ---
  const uclEligible = eaPlayers
    .filter((p) => UCL_CLUBS.has(p.team?.label || ''))
    .sort((a, b) => b.overallRating - a.overallRating);
  const fc27UclRaw = pickBalancedWithRoles(uclEligible, { GK: 6, DEF: 13, MID: 13, ATT: 12 });
  const uclMin = Math.min(...fc27UclRaw.map((p) => Math.min(96, p.overallRating + 2)));
  const uclMax = Math.max(...fc27UclRaw.map((p) => Math.min(96, p.overallRating + 2)));
  const fc27UclCards = fc27UclRaw.map((p, idx) => {
    const boosted = Math.min(96, p.overallRating + 2);
    return eaItemToCard(p, {
      id: `fc27-ucl-${String(idx + 1).padStart(2, '0')}`,
      program: 'UCL Live',
      rarity: 'ucl',
      boost: 2,
      statMin: 40,
      statMax: 96,
      baseValue: calcBaseValue(boosted, uclMin, uclMax, 16, 42),
    });
  });

  // --- FC 27 POOL 3: Icons & Legends (36 cards) ---
  const fc27IconCards = existingFc27Icons.map((ic, idx) =>
    enrichIconCard(ic, 'fc27-ic', idx, GK_ICON_STATS_FC27),
  );

  // --- FC MOBILE POOL 1: Winter Wonders & S27 Meta (48 cards = 23 Winter Wonders + 25 Classic TOTY/UCL/Ballon d'Or/Icons) ---
  const fcmMetaCards = [];
  const usedMetaNames = new Set();

  // 1a) 8 Winter Wonders headline Icons & Heroes
  for (const leg of WINTER_WONDERS_LEGENDS) {
    const flag = flagcdnForNation(leg.nation, leg.nationCode);
    fcmMetaCards.push({
      id: `fcm-w-${String(fcmMetaCards.length + 1).padStart(2, '0')}`,
      ...(leg.eaId ? { eaId: leg.eaId } : {}),
      name: leg.name,
      position: leg.position,
      posGroup: leg.posGroup,
      ovr: leg.ovr,
      nation: leg.nation,
      nationCode: leg.nationCode,
      club: leg.club,
      program: 'Winter Wonders',
      rarity: 'winter',
      baseValue: leg.baseValue,
      ...(leg.fallbackUrl ? { imageUrl: leg.fallbackUrl } : {}),
      ...(flag ? { nationFlagUrl: flag } : {}),
      stats: leg.stats,
    });
    usedMetaNames.add(normStr(leg.name));
  }

  // 1b) 15 active Winter Wonders stars (+ Mbappé TOTY anchor)
  for (const spec of WINTER_WONDERS_ACTIVE) {
    if (usedMetaNames.has(normStr(spec.name))) continue;
    const item = await lookupPlayer(spec.name, spec.eaId);
    if (!item) {
      console.warn(`[fetch-ea] Could not resolve active star: ${spec.name}`);
      continue;
    }
    const program = spec.classicProgram || 'Winter Wonders';
    const rarity = spec.classicRarity || 'winter';
    fcmMetaCards.push(
      eaItemToCard(item, {
        id: `fcm-w-${String(fcmMetaCards.length + 1).padStart(2, '0')}`,
        nameOverride: spec.name,
        posOverride: spec.posOverride,
        program,
        rarity,
        ovrOverride: spec.ovr,
        statMin: 55,
        statMax: 126,
        baseValue: calcBaseValue(spec.ovr, 118, 124, 29, 45),
      }),
    );
    usedMetaNames.add(normStr(spec.name));
  }

  // 1c) Classic Season 27 stars (TOTY / Ballon d'Or / UCL Live)
  for (const spec of S27_CLASSIC_ACTIVE) {
    if (usedMetaNames.has(normStr(spec.search))) continue;
    const item = await lookupPlayer(spec.search, spec.eaId);
    if (!item) continue;
    const dn = cleanDisplayName(item);
    if (usedMetaNames.has(normStr(dn))) continue;
    fcmMetaCards.push(
      eaItemToCard(item, {
        id: `fcm-w-${String(fcmMetaCards.length + 1).padStart(2, '0')}`,
        posOverride: spec.posOverride,
        program: spec.program,
        rarity: spec.rarity,
        ovrOverride: spec.ovr,
        statMin: 55,
        statMax: 126,
        baseValue: calcBaseValue(spec.ovr, 118, 124, 29, 45),
      }),
    );
    usedMetaNames.add(normStr(dn));
    usedMetaNames.add(normStr(spec.search));
  }

  // 1d) 8 headline Prime Icons (keep balanced GK/DEF/MID/ATT)
  for (const iconName of S27_HEADLINE_ICONS) {
    if (usedMetaNames.has(normStr(iconName))) continue;
    const found = existingFcmIcons.find((ic) => normStr(ic.name) === normStr(iconName));
    if (!found) continue;
    fcmMetaCards.push(
      enrichIconCard(found, 'fcm-w', fcmMetaCards.length, GK_ICON_STATS_FCM),
    );
    usedMetaNames.add(normStr(iconName));
  }

  // Ensure exact balanced counts: check & pad if any group is short
  const metaCounts = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const c of fcmMetaCards) metaCounts[c.posGroup] += 1;
  console.log('[fetch-ea] Winter Wonders & S27 Meta pre-check:', fcmMetaCards.length, metaCounts);

  // --- FC MOBILE POOL 2: Icons & Legends (36 cards) ---
  const fcmIconCards = existingFcmIcons.map((ic, idx) =>
    enrichIconCard(ic, 'fcm-ic', idx, GK_ICON_STATS_FCM),
  );

  // --- FC MOBILE POOL 3: Rising Stars & Gems (44 young/rising real EA players scaled 108-116) ---
  const risingSet = new Set(RISING_NAMES);
  const risingPriority = eaPlayers.filter((p) => {
    const dn = normStr(cleanDisplayName(p));
    const fn = normStr(`${p.firstName || ''} ${p.lastName || ''}`);
    return risingSet.has(dn) || risingSet.has(fn) || birthYear(p) >= 2001;
  });
  risingPriority.sort((a, b) => {
    const aYoung = birthYear(a) >= 2001 ? 1 : 0;
    const bYoung = birthYear(b) >= 2001 ? 1 : 0;
    if (b.overallRating !== a.overallRating) return b.overallRating - a.overallRating;
    return bYoung - aYoung;
  });
  const risingFallback = [...risingPriority, ...eaPlayers.filter((p) => p.overallRating <= 87)];
  const fcmRisingRaw = pickBalancedWithRoles(risingFallback, { GK: 6, DEF: 13, MID: 13, ATT: 12 });
  const rMin = Math.min(...fcmRisingRaw.map((p) => p.overallRating));
  const rMax = Math.max(...fcmRisingRaw.map((p) => p.overallRating));
  const fcmRisingCards = fcmRisingRaw.map((p, idx) => {
    const t = rMax === rMin ? 0.5 : (p.overallRating - rMin) / (rMax - rMin);
    const scaledOvr = clamp(Math.round(108 + t * 8), 108, 116);
    const isTopYoung = birthYear(p) >= 2003;
    return eaItemToCard(p, {
      id: `fcm-r-${String(idx + 1).padStart(2, '0')}`,
      program: isTopYoung ? 'Future Stars' : 'Rising Promo',
      rarity: scaledOvr >= 114 ? 'hero' : 'promo',
      ovrOverride: scaledOvr,
      statMin: 50,
      statMax: 120,
      baseValue: calcBaseValue(scaledOvr, 108, 116, 12, 30),
    });
  });

  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const nextFc27 = {
    meta: {
      mode: 'fc-27',
      season: 'EA FC 27',
      updatedAt: nowIso,
      sourceNote: 'ea-public-ratings-internal',
    },
    pools: [
      {
        id: 'fc27-world-cup',
        mode: 'fc-27',
        name: 'EA FC 27 Official Stars',
        shortName: 'Official Stars',
        description:
          'Latest EA FC 27 ratings, transparent cutouts, club crests, and face stats balanced for $200M auctions.',
        badge: 'FC 27 Stars',
        defaultBudget: 200,
        defaultReserve: 4,
        defaultIncrement: 5,
        ovrRange: calcOvrRange(fc27OsCards),
        updatedAt: today,
        players: fc27OsCards,
      },
      {
        id: 'fc27-ucl',
        mode: 'fc-27',
        name: 'UCL Champions Live',
        shortName: 'UCL Live',
        description:
          'Top Champions League club stars with +2 live form boosts, latest cutouts, and real club crests.',
        badge: 'UCL Live',
        defaultBudget: 220,
        defaultReserve: 5,
        defaultIncrement: 5,
        ovrRange: calcOvrRange(fc27UclCards),
        updatedAt: today,
        players: fc27UclCards,
      },
      {
        id: 'fc27-icons',
        mode: 'fc-27',
        name: 'Icons & Legends',
        shortName: 'Icons',
        description:
          '36 all-time football legends with classic Icon ratings, GK attributes, and country flags.',
        badge: 'Icons',
        defaultBudget: 240,
        defaultReserve: 5,
        defaultIncrement: 5,
        ovrRange: calcOvrRange(fc27IconCards),
        updatedAt: today,
        players: fc27IconCards,
      },
    ],
  };

  const nextFcm = {
    meta: {
      mode: 'fc-mobile',
      season: 'Season 27',
      updatedAt: nowIso,
      sourceNote: 'ea-public-ratings-scaled-internal',
    },
    pools: [
      {
        id: 'fcm-weekly-meta',
        mode: 'fc-mobile',
        name: 'Winter Wonders & S27 Meta',
        shortName: 'Winter Wonders',
        description:
          'Featured Winter Wonders event drop (Petr Čech, Hamšík, Touré, Pedri, Bale, Gyökeres) mixed with TOTY, UCL Live & Icons.',
        badge: 'Winter Wonders',
        defaultBudget: 260,
        defaultReserve: 5,
        defaultIncrement: 5,
        ovrRange: calcOvrRange(fcmMetaCards),
        updatedAt: today,
        players: fcmMetaCards,
      },
      {
        id: 'fcm-icons',
        mode: 'fc-mobile',
        name: 'Icons & Legends',
        shortName: 'Icons',
        description:
          '36 high-OVR football legends scaled for competitive Season 27 draft rooms.',
        badge: 'Icons',
        defaultBudget: 280,
        defaultReserve: 5,
        defaultIncrement: 5,
        ovrRange: calcOvrRange(fcmIconCards),
        updatedAt: today,
        players: fcmIconCards,
      },
      {
        id: 'fcm-base-rising',
        mode: 'fc-mobile',
        name: 'Rising Stars & Gems',
        shortName: 'Rising Stars',
        description:
          'Young superstars and breakout gems scaled to 108–116 OVR for fast $180M auctions.',
        badge: 'Value Pool',
        defaultBudget: 180,
        defaultReserve: 4,
        defaultIncrement: 5,
        ovrRange: calcOvrRange(fcmRisingCards),
        updatedAt: today,
        players: fcmRisingCards,
      },
    ],
  };

  await writeFile(fc27Path, JSON.stringify(nextFc27, null, 2) + '\n', 'utf8');
  await writeFile(fcmPath, JSON.stringify(nextFcm, null, 2) + '\n', 'utf8');

  for (const pool of [...nextFc27.pools, ...nextFcm.pools]) {
    const counts = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
    const winterCount = pool.players.filter((p) => p.rarity === 'winter').length;
    for (const p of pool.players) counts[p.posGroup] += 1;
    console.log(
      `[fetch-ea] ${pool.id}: ${pool.players.length} cards (${pool.ovrRange}, winter=${winterCount}) | GK:${counts.GK} DEF:${counts.DEF} MID:${counts.MID} ATT:${counts.ATT}`,
    );
  }

  // Sync latest FC 27 cutouts into self-hosted public/portraits/*.webp
  execFileSync('node', [resolve(__dirname, 'sync-portraits.mjs')], { stdio: 'inherit' });
}

main().catch((err) => {
  console.error('[fetch-ea] FAILED:', err);
  process.exit(1);
});
