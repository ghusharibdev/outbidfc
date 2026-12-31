/**
 * Fetches real official EA FC player ratings, 6 face stats, transparent cutout portraits,
 * official shield URLs, club badges, and nation flags from EA's public ratings endpoint
 * (`https://drop-api.ea.com/rating/ea-sports-fc`) and rebuilds `src/data/json/fc27.json`
 * and `src/data/json/fc-mobile.json`.
 *
 * Preserves existing verified Wikimedia Icon portraits and attaches crisp flagcdn flags.
 * Run manually via `npm run fetch:ea-cards`.
 */
import { readFile, writeFile } from 'node:fs/promises';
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
  'joško gvardiol',
  'josko gvardiol',
  'eduardo camavinga',
  'nico williams',
  'bradley barcola',
  'pau cubarsí',
  'kobbie mainoo',
  'endrick',
  'arda güler',
  'joão neves',
  'joao neves',
  'alejandro balde',
  'nuno mendes',
  'xavi simons',
  'phil foden',
  'aurélien tchouaméni',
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
  'warren zaïre-emery',
  'alexis mac allister',
  'enzo fernández',
  'moisés caicedo',
  'jeremie frimpong',
  'alessandro bastoni',
  'jurriën timber',
  'gabriel',
  'alexander isak',
  'viktor gyökeres',
  'benjamin šeško',
  'savinho',
  'rafael leão',
  'khvicha kvaratskhelia',
  'julian alvarez',
  'julián alvarez',
  'rodrygo',
  'vitinha',
  'fede valverde',
  'federico valverde',
  'declan rice',
  'martin ødegaard',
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
  'Petr Cech': { pac: 88, sho: 88, pas: 74, dri: 89, def: 52, phy: 89 },
};

const GK_ICON_STATS_FCM = {
  'Lev Yashin': { pac: 122, sho: 118, pas: 109, dri: 124, def: 96, phy: 121 },
  'Gianluigi Buffon': { pac: 121, sho: 119, pas: 108, dri: 122, def: 94, phy: 120 },
  'Peter Schmeichel': { pac: 119, sho: 117, pas: 107, dri: 121, def: 92, phy: 119 },
  'Iker Casillas': { pac: 120, sho: 115, pas: 108, dri: 122, def: 95, phy: 117 },
  'Edwin van der Sar': { pac: 118, sho: 119, pas: 112, dri: 120, def: 90, phy: 119 },
};

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.round(n)));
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
  // Keep very long Iberian/Brazilian full names concise for card display
  if (raw === 'Vinícius José Paixão de Oliveira Júnior') return 'Vinícius Jr.';
  if (raw === 'Lamine Yamal Nasraoui Ebana') return 'Lamine Yamal';
  if (raw === 'Pedro González López') return 'Pedri';
  if (raw === 'Raphael Dias Belloli') return 'Raphinha';
  if (raw === 'Rodrigo Hernández Cascante') return 'Rodri';
  if (raw === 'Vítor Machado Ferreira') return 'Vitinha';
  if (raw === 'Alisson Ramses Becker') return 'Alisson';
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

async function fetchEaTop300() {
  const all = [];
  for (const offset of [0, 100, 200]) {
    const url = `${EA_BASE}?limit=100&offset=${offset}&locale=en&gender=0`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'OutbidFC-DataFetch/1.0' },
    });
    if (!res.ok) {
      throw new Error(`EA drop-api HTTP ${res.status} at offset ${offset}`);
    }
    const json = await res.json();
    if (!Array.isArray(json?.items) || json.items.length === 0) {
      throw new Error(`EA drop-api returned empty items at offset ${offset}`);
    }
    all.push(...json.items);
  }
  // Deduplicate by EA player id
  const seen = new Set();
  return all.filter((p) => {
    if (!p?.id || !p?.overallRating || !p?.position?.shortLabel || !p?.avatarUrl) return false;
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}

function pickBalanced(candidates, quotas, usedIds = new Set()) {
  const picked = [];
  const remaining = { ...quotas };
  for (const p of candidates) {
    if (usedIds.has(p.id)) continue;
    const g = posGroupOf(p.position.shortLabel);
    if ((remaining[g] ?? 0) > 0) {
      picked.push(p);
      usedIds.add(p.id);
      remaining[g] -= 1;
    }
  }
  const missing = Object.entries(remaining).filter(([, n]) => n > 0);
  if (missing.length > 0) {
    console.warn('[fetch-ea] Warning: short on quotas', missing);
  }
  return picked;
}

function eaItemToCard(item, opts) {
  const position = String(item.position.shortLabel).toUpperCase();
  const posGroup = posGroupOf(position);
  const rawStats = extractStats(item, posGroup);
  const ovrDelta = opts.ovrOverride !== undefined ? opts.ovrOverride - item.overallRating : (opts.boost || 0);
  const ovr = opts.ovrOverride !== undefined ? opts.ovrOverride : clamp(item.overallRating + (opts.boost || 0), 40, 126);
  const stats = scaleStats(
    rawStats,
    ovrDelta,
    opts.statMin ?? 40,
    opts.statMax ?? 96,
  );
  const nation = item.nationality?.label || 'World';
  const club = shortenClub(item.team?.label);
  const nationCode = NATION_TO_ISO2[nation]?.toUpperCase();
  const card = {
    id: opts.id,
    name: cleanDisplayName(item),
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
    ...(opts.includeShield && item.shieldUrl ? { shieldUrl: item.shieldUrl } : {}),
    ...(item.team?.imageUrl ? { clubBadgeUrl: item.team.imageUrl } : {}),
    ...(item.nationality?.imageUrl
      ? { nationFlagUrl: item.nationality.imageUrl }
      : nationCode
        ? { nationFlagUrl: flagcdnForNation(nation, nationCode) }
        : {}),
    stats,
  };
  return card;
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

function assignFcmPromo(index, ovr) {
  if (ovr >= 122) return { program: 'TOTY', rarity: 'toty' };
  if (index % 3 === 0) return { program: 'UCL Live', rarity: 'ucl' };
  if (index % 3 === 1) return { program: 'Winter Wonders', rarity: 'promo' };
  return { program: "Ballon d'Or", rarity: 'toty' };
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

  console.log('[fetch-ea] Fetching top 300 real EA FC players...');
  const eaPlayers = await fetchEaTop300();
  console.log(`[fetch-ea] Received ${eaPlayers.length} unique real EA FC players.`);

  // --- FC 27 POOL 1: Official Stars (48 cards with real EA shieldUrl!) ---
  const fc27OsRaw = pickBalanced(eaPlayers, { GK: 6, DEF: 14, MID: 14, ATT: 14 });
  const osMin = Math.min(...fc27OsRaw.map((p) => p.overallRating));
  const osMax = Math.max(...fc27OsRaw.map((p) => p.overallRating));
  const fc27OsCards = fc27OsRaw.map((p, idx) =>
    eaItemToCard(p, {
      id: `fc27-os-${String(idx + 1).padStart(2, '0')}`,
      program: 'EA FC',
      rarity: 'gold',
      boost: 0,
      includeShield: true,
      statMin: 40,
      statMax: 95,
      baseValue: calcBaseValue(p.overallRating, osMin, osMax, 13, 38),
    }),
  );

  // --- FC 27 POOL 2: UCL Champions Live (44 cards, +2 live boost, real cutouts/badges/flags) ---
  const uclEligible = eaPlayers.filter((p) => UCL_CLUBS.has(p.team?.label || ''));
  // Prioritize players slightly different or top UCL squad depth
  const fc27UclRaw = pickBalanced(
    uclEligible.sort((a, b) => b.overallRating - a.overallRating),
    { GK: 6, DEF: 13, MID: 13, ATT: 12 },
  );
  const uclMin = Math.min(...fc27UclRaw.map((p) => Math.min(96, p.overallRating + 2)));
  const uclMax = Math.max(...fc27UclRaw.map((p) => Math.min(96, p.overallRating + 2)));
  const fc27UclCards = fc27UclRaw.map((p, idx) => {
    const boosted = Math.min(96, p.overallRating + 2);
    return eaItemToCard(p, {
      id: `fc27-ucl-${String(idx + 1).padStart(2, '0')}`,
      program: 'UCL Live',
      rarity: 'ucl',
      boost: 2,
      includeShield: false,
      statMin: 40,
      statMax: 96,
      baseValue: calcBaseValue(boosted, uclMin, uclMax, 16, 42),
    });
  });

  // --- FC 27 POOL 3: Icons & Legends (36 cards, real GK stats + flagcdn flags) ---
  const fc27IconCards = existingFc27Icons.map((ic, idx) =>
    enrichIconCard(ic, 'fc27-ic', idx, GK_ICON_STATS_FC27),
  );

  // --- FC MOBILE POOL 1: Season 27 Weekly Meta (48 cards = 36 top real EA players scaled 116-124 + 12 headline Icons) ---
  const headlineIconNames = new Set([
    'Paolo Maldini',
    'Ruud Gullit',
    'Lev Yashin',
    'Gianluigi Buffon',
    'Ronaldo',
    'Pele',
    'Zinedine Zidane',
    'Johan Cruyff',
    'Cafu',
    'Roberto Carlos',
    'Lothar Matthaus',
    'Thierry Henry',
  ]);
  const fcmMetaIcons = existingFcmIcons
    .filter((ic) => headlineIconNames.has(ic.name))
    .slice(0, 12);

  const iconCounts = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const ic of fcmMetaIcons) iconCounts[ic.posGroup] += 1;

  const eaQuotasForMeta = {
    GK: Math.max(0, 6 - iconCounts.GK),
    DEF: Math.max(0, 14 - iconCounts.DEF),
    MID: Math.max(0, 14 - iconCounts.MID),
    ATT: Math.max(0, 14 - iconCounts.ATT),
  };
  const fcmMetaEaRaw = pickBalanced(eaPlayers, eaQuotasForMeta);
  const fcmMetaEaCards = fcmMetaEaRaw.map((p, idx) => {
    const scaledOvr = clamp(p.overallRating + 32, 116, 123);
    const { program, rarity } = assignFcmPromo(idx, scaledOvr);
    return eaItemToCard(p, {
      id: `fcm-w-${String(idx + 1).padStart(2, '0')}`,
      program,
      rarity,
      ovrOverride: scaledOvr,
      includeShield: false,
      statMin: 55,
      statMax: 126,
      baseValue: calcBaseValue(scaledOvr, 116, 124, 22, 46),
    });
  });
  const fcmMetaIconCards = fcmMetaIcons.map((ic, idx) =>
    enrichIconCard(ic, 'fcm-w', fcmMetaEaCards.length + idx, GK_ICON_STATS_FCM),
  );
  const fcmWeeklyMetaCards = [...fcmMetaEaCards, ...fcmMetaIconCards];

  // --- FC MOBILE POOL 2: Icons & Legends (36 cards) ---
  const fcmIconCards = existingFcmIcons.map((ic, idx) =>
    enrichIconCard(ic, 'fcm-ic', idx, GK_ICON_STATS_FCM),
  );

  // --- FC MOBILE POOL 3: Rising Stars & Gems (44 young/rising real EA players scaled 108-116) ---
  const risingSet = new Set(RISING_NAMES);
  const risingPriority = eaPlayers.filter((p) => {
    const dn = cleanDisplayName(p).toLowerCase();
    const fn = `${p.firstName || ''} ${p.lastName || ''}`.toLowerCase();
    return risingSet.has(dn) || risingSet.has(fn) || birthYear(p) >= 2001;
  });
  // Sort by real overall rating desc, preferring named rising stars first
  risingPriority.sort((a, b) => {
    const aYoung = birthYear(a) >= 2001 ? 1 : 0;
    const bYoung = birthYear(b) >= 2001 ? 1 : 0;
    if (b.overallRating !== a.overallRating) return b.overallRating - a.overallRating;
    return bYoung - aYoung;
  });
  const risingFallback = [...risingPriority, ...eaPlayers.filter((p) => p.overallRating <= 87)];
  const fcmRisingRaw = pickBalanced(risingFallback, { GK: 6, DEF: 13, MID: 13, ATT: 12 });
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
      includeShield: false,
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
        name: 'EA FC Official Stars',
        shortName: 'Official Stars',
        description:
          'Real EA FC player ratings, official shields, club crests, and face stats balanced for $200M auctions.',
        badge: 'Official Ratings',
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
          'Top Champions League club stars with +2 live form boosts, transparent cutouts, and real club crests.',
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
        name: 'Season 27 Weekly Meta',
        shortName: 'Weekly Meta',
        description:
          'High-OVR promo stars, TOTY, UCL Live, Winter Wonders, and headline Icons balanced for 4-manager auctions.',
        badge: 'Season 27',
        defaultBudget: 260,
        defaultReserve: 5,
        defaultIncrement: 5,
        ovrRange: calcOvrRange(fcmWeeklyMetaCards),
        updatedAt: today,
        players: fcmWeeklyMetaCards,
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
          'Real young superstars and breakout gems scaled to 108–116 OVR for fast $180M auctions.',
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
    for (const p of pool.players) counts[p.posGroup] += 1;
    console.log(
      `[fetch-ea] ${pool.id}: ${pool.players.length} cards (${pool.ovrRange}) | GK:${counts.GK} DEF:${counts.DEF} MID:${counts.MID} ATT:${counts.ATT}`,
    );
  }
}

main().catch((err) => {
  console.error('[fetch-ea] FAILED:', err);
  process.exit(1);
});
