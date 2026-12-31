/**
 * OutbidFC Player Portrait Fetcher
 * Fetches real athlete portrait / transparent cutout URLs for every player in
 * src/data/json/fc-mobile.json and src/data/json/fc27.json using:
 *   1. TheSportsDB public search API (strCutout -> strRender -> strThumb)
 *   2. Wikipedia REST summary thumbnail fallback for legends / missing entries
 *
 * Run: node scripts/fetch-portraits.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

// Override ambiguous / accented search names so accuracy stays near 100%
const SEARCH_ALIASES = {
  'Ronaldo Nazario': 'Ronaldo',
  'Pele': 'Pelé',
  'Xavi Hernandez': 'Xavi',
  'Gabriel Magalhaes': 'Gabriel Magalhães',
  'Martin Odegaard': 'Martin Ødegaard',
  'Eusebio': 'Eusébio',
  'Lothar Matthaus': 'Lothar Matthäus',
  'Gerd Muller': 'Gerd Müller',
  'Kaka': 'Kaká',
  'Ruben Dias': 'Rúben Dias',
  'Antonio Rudiger': 'Antonio Rüdiger',
  'Theo Hernandez': 'Theo Hernández',
  'Joao Neves': 'João Neves',
  'Desire Doue': 'Désiré Doué',
  'Estevao': 'Estêvão Willian',
  'Viktor Gyokeres': 'Viktor Gyökeres',
  'Benjamin Sesko': 'Benjamin Šeško',
  'Vinicius Jr': 'Vinícius Júnior',
  'Ousmane Dembele': 'Ousmane Dembélé',
  'Julian Alvarez': 'Julián Álvarez',
  'Moises Caicedo': 'Moisés Caicedo',
  'Arda Guler': 'Arda Güler',
  'Nicolo Barella': 'Nicolò Barella',
  'Unai Simon': 'Unai Simón',
  'Emiliano Martinez': 'Emiliano Martínez',
  'Lautaro Martinez': 'Lautaro Martínez',
  'Josko Gvardiol': 'Joško Gvardiol',
  'Warren Zaire-Emery': 'Warren Zaïre-Emery',
  'Kylian Mbappe': 'Kylian Mbappé',
  'Luka Modric': 'Luka Modrić',
  'Pau Cubarsi': 'Pau Cubarsí',
  'Ferenc Puskas': 'Ferenc Puskás',
  'Roberto Carlos': 'Roberto Carlos',
  'Ronaldo': 'Ronaldo',
};

const WIKI_ALIASES = {
  'Ronaldo Nazario': 'Ronaldo_(Brazilian_footballer)',
  'Pele': 'Pelé',
  'Xavi Hernandez': 'Xavi',
  'Rodri': 'Rodri_(footballer)',
  'Pedri': 'Pedri',
  'Vitinha': 'Vitinha_(footballer,_born_2000)',
  'Raphinha': 'Raphinha',
  'Cafu': 'Cafu',
  'Zico': 'Zico',
  'Kaka': 'Kaká',
  'Gavi': 'Gavi_(footballer)',
  'Endrick': 'Endrick_(footballer)',
  'Estevao': 'Estêvão_Willian',
  'Jairzinho': 'Jairzinho',
  'Eusebio': 'Eusébio',
  'Ronaldinho': 'Ronaldinho',
  'Marquinhos': 'Marquinhos',
  'Nuno Mendes': 'Nuno_Mendes_(footballer,_born_2002)',
  'Carlos Alberto': 'Carlos_Alberto_Torres',
};

const NATION_CODES = {
  Argentina: 'AR',
  Belgium: 'BE',
  Brazil: 'BR',
  Canada: 'CA',
  Croatia: 'HR',
  Denmark: 'DK',
  Ecuador: 'EC',
  Egypt: 'EG',
  England: 'GB-ENG',
  France: 'FR',
  Georgia: 'GE',
  Germany: 'DE',
  Hungary: 'HU',
  Italy: 'IT',
  Morocco: 'MA',
  'N. Ireland': 'GB-NIR',
  Netherlands: 'NL',
  Norway: 'NO',
  Poland: 'PL',
  Portugal: 'PT',
  Slovenia: 'SI',
  Spain: 'ES',
  Sweden: 'SE',
  Switzerland: 'CH',
  Turkey: 'TR',
  USSR: 'RU',
  Uruguay: 'UY',
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OutbidFC-PortraitSync/1.0 (https://outbidfc.app)',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromSportsDb(playerName) {
  const query = SEARCH_ALIASES[playerName] || playerName;
  const data = await fetchJson(
    `https://www.thesportsdb.com/api/v1/json/3/searchplayers.php?p=${encodeURIComponent(query)}`,
  );
  const list = data?.player;
  if (!Array.isArray(list) || list.length === 0) return null;

  const soccerPlayers = list.filter((p) => String(p?.strSport || '').toLowerCase() === 'soccer');
  const pool = soccerPlayers.length > 0 ? soccerPlayers : list;

  // Prefer exact/close name match and cutout PNG
  const targetLower = query.toLowerCase();
  const scored = pool
    .map((p) => {
      const pName = String(p?.strPlayer || '').toLowerCase();
      let score = 0;
      if (pName === targetLower) score += 100;
      else if (pName.includes(targetLower) || targetLower.includes(pName)) score += 60;
      if (playerName === 'Ronaldo Nazario' && pName.includes('cristiano')) score -= 200;
      if (playerName === 'Ronaldo Nazario' && String(p?.strNationality || '').toLowerCase().includes('brazil')) score += 100;
      if (p?.strCutout) score += 40;
      else if (p?.strRender) score += 30;
      else if (p?.strThumb) score += 15;
      return { p, score };
    })
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  if (!best || best.score < 20) return null;
  return best.p.strCutout || best.p.strRender || best.p.strThumb || null;
}

async function fetchFromWikipedia(playerName) {
  const title = WIKI_ALIASES[playerName] || (SEARCH_ALIASES[playerName] || playerName).replace(/\s+/g, '_');
  const data = await fetchJson(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
  );
  const thumb = data?.thumbnail?.source;
  if (typeof thumb === 'string' && /^https?:\/\//i.test(thumb)) {
    // Request slightly higher-res thumbnail when standard Wikimedia URL
    return thumb.replace(/\/\d+px-/, '/420px-');
  }
  return null;
}

async function resolvePortrait(name) {
  const tsdb = await fetchFromSportsDb(name);
  if (tsdb) return { url: tsdb, source: 'thesportsdb' };
  const wiki = await fetchFromWikipedia(name);
  if (wiki) return { url: wiki, source: 'wikipedia' };
  return null;
}

async function main() {
  const fcmPath = resolve(rootDir, 'src/data/json/fc-mobile.json');
  const fc27Path = resolve(rootDir, 'src/data/json/fc27.json');
  const fcmJson = JSON.parse(await readFile(fcmPath, 'utf8'));
  const fc27Json = JSON.parse(await readFile(fc27Path, 'utf8'));

  const uniqueNames = new Set();
  for (const doc of [fcmJson, fc27Json]) {
    for (const pool of doc.pools) {
      for (const p of pool.players) uniqueNames.add(p.name);
    }
  }

  console.log(`[portraits] Fetching portraits for ${uniqueNames.size} unique players...`);
  const cache = new Map();
  let tsdbHits = 0;
  let wikiHits = 0;
  let misses = [];

  const names = [...uniqueNames];
  const BATCH = 4;
  for (let i = 0; i < names.length; i += BATCH) {
    const slice = names.slice(i, i + BATCH);
    const results = await Promise.all(slice.map((n) => resolvePortrait(n)));
    for (let j = 0; j < slice.length; j += 1) {
      const name = slice[j];
      const res = results[j];
      if (res) {
        cache.set(name, res.url);
        if (res.source === 'thesportsdb') tsdbHits += 1;
        else wikiHits += 1;
      } else {
        misses.push(name);
      }
    }
    await sleep(180);
  }

  // Apply to both pool files
  for (const doc of [fcmJson, fc27Json]) {
    for (const pool of doc.pools) {
      for (const p of pool.players) {
        const img = cache.get(p.name);
        if (img) p.imageUrl = img;
        const code = NATION_CODES[p.nation];
        if (code) p.nationCode = code;
      }
    }
  }

  await writeFile(fcmPath, JSON.stringify(fcmJson, null, 2) + '\n', 'utf8');
  await writeFile(fc27Path, JSON.stringify(fc27Json, null, 2) + '\n', 'utf8');

  console.log(`[portraits] Done! Total matched: ${cache.size}/${uniqueNames.size} (TheSportsDB: ${tsdbHits}, Wikipedia: ${wikiHits})`);
  if (misses.length > 0) {
    console.log(`[portraits] Missing (${misses.length}): ${misses.join(', ')}`);
  }
}

main().catch((err) => {
  console.error('[portraits] Failed:', err);
  process.exit(1);
});
