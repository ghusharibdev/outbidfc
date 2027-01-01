/**
 * Downloads the latest transparent player cutouts (priority: FC 27 -> FC 26 -> EA FC25 -> existing verified fallback)
 * and converts them to crisp, edge-cached 180x180 WebP files in `public/portraits/{slug}.webp`.
 * Rewrites `card.imageUrl` in `src/data/json/fc-mobile.json` and `src/data/json/fc27.json` to `/portraits/{slug}.webp`.
 *
 * Usage:
 *   node scripts/sync-portraits.mjs          # only fetch missing or external portraits
 *   node scripts/sync-portraits.mjs --force  # re-fetch & regenerate all portraits
 */
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const portraitsDir = resolve(rootDir, 'public/portraits');
const force = process.argv.includes('--force');

// Verified Futbin/EA player IDs ONLY (visually confirmed against real faces — never guess unverified IDs!)
// Unlisted legends fall back cleanly to their verified Wikimedia portrait saved locally as WebP.
const VERIFIED_EXTRA_EA_IDS = {
  'joao pedro': 252042,
  'marek hamsik': 171877,
  'gareth bale': 173731,
  'eusebio': 242519,
  'franz beckenbauer': 168473,
  'lev yashin': 238380,
  'petr cech': 48940,
  'iker casillas': 5479,
  'paolo maldini': 1109,
  'javier zanetti': 1041,
  'alessandro nesta': 1088,
  'carles puyol': 13038,
  'ruud gullit': 214100,
  'zinedine zidane': 1397,
  'diego maradona': 190042,
  'xavi hernandez': 10535,
  'andrea pirlo': 7763,
  'kaka': 138449,
  'ronaldo nazario': 37576,
  'pele': 237067,
  'johan cruyff': 190045,
  'ronaldinho': 28130,
  'thierry henry': 1625,
  'george best': 190046,
  'marco van basten': 192181,
  'dennis bergkamp': 240,
  'pepe': 120533,
  'jamie vardy': 208830,
};

function normName(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyPlayer(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function extractEaIdFromUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const m = url.match(/player-portraits\/p(\d+)\.png/i) || url.match(/player-shields\/[a-z]+\/(\d+)\.png/i);
  return m ? Number(m[1]) : null;
}

const PY_CONVERT = `
import sys, io, math
from PIL import Image, ImageOps, ImageFilter
out_path = sys.argv[1]
raw = sys.stdin.buffer.read()
im = Image.open(io.BytesIO(raw))
size = 180
if im.mode in ('RGBA', 'LA', 'P'):
    im = im.convert('RGBA')
    im.thumbnail((size, size), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.paste(im, ((size - im.width) // 2, size - im.height), im)
    canvas.save(out_path, format='WEBP', quality=84, method=6)
else:
    # Photo fallback (e.g. Wikimedia legend portrait) -> feathered transparent bust crop
    im = im.convert('RGB')
    canvas = ImageOps.fit(im, (size, size), method=Image.Resampling.LANCZOS, centering=(0.5, 0.2)).convert('RGBA')
    mask = Image.new('L', (size, size), 0)
    px = mask.load()
    cx, cy = size * 0.5, size * 0.44
    rx, ry = size * 0.46, size * 0.48
    for y in range(size):
        for x in range(size):
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            dist = math.sqrt(dx * dx + dy * dy)
            if dist <= 0.72:
                a = 255
            elif dist >= 1.0:
                a = 0
            else:
                a = int(255 * (1.0 - (dist - 0.72) / 0.28))
            if y > size * 0.78:
                a = int(a * max(0.0, 1.0 - (y - size * 0.78) / (size * 0.22)))
            px[x, y] = a
    canvas.putalpha(mask.filter(ImageFilter.GaussianBlur(radius=2.5)))
    canvas.save(out_path, format='WEBP', quality=82, method=6)
`;

function convertToWebp(buffer, outPath) {
  execFileSync('python3', ['-c', PY_CONVERT, outPath], {
    input: buffer,
    timeout: 15000,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
}

async function fetchImageBytes(url, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; OutbidFC-PortraitSync/1.0; +https://outbidfc.app)',
        Accept: 'image/png,image/webp,image/jpeg,image/*;q=0.8',
      },
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.startsWith('image/')) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 800) return null;
    return Buffer.from(arr);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPlayerWebp(entry) {
  const outPath = resolve(portraitsDir, `${entry.slug}.webp`);
  if (!force && existsSync(outPath)) {
    const st = await stat(outPath);
    if (st.size > 1000) {
      return { slug: entry.slug, source: 'cached', ok: true };
    }
  }

  const candidates = [];
  if (entry.eaId) {
    candidates.push({
      src: 'futbin-fc27',
      url: `https://cdn.futbin.com/content/fifa27/img/players/${entry.eaId}.png`,
    });
    candidates.push({
      src: 'futbin-fc26',
      url: `https://cdn.futbin.com/content/fifa26/img/players/${entry.eaId}.png`,
    });
    candidates.push({
      src: 'ea-fc25',
      url: `https://ratings-images-prod.pulse.ea.com/FC25/full/player-portraits/p${entry.eaId}.png?padding=0.7`,
    });
  }
  for (const fb of entry.fallbacks) {
    if (fb && /^https?:\/\//i.test(fb)) {
      candidates.push({ src: 'fallback-url', url: fb });
    }
  }

  for (const c of candidates) {
    const bytes = await fetchImageBytes(c.url);
    if (!bytes) continue;
    try {
      convertToWebp(bytes, outPath);
      const st = await stat(outPath);
      if (st.size > 800) {
        return { slug: entry.slug, source: c.src, bytes: st.size, ok: true };
      }
    } catch {
      // Try next candidate if image decode failed
    }
  }
  return { slug: entry.slug, source: 'miss', ok: false };
}

async function main() {
  await mkdir(portraitsDir, { recursive: true });
  const fcmPath = resolve(rootDir, 'src/data/json/fc-mobile.json');
  const fc27Path = resolve(rootDir, 'src/data/json/fc27.json');

  const fcmDoc = JSON.parse(await readFile(fcmPath, 'utf8'));
  const fc27Doc = JSON.parse(await readFile(fc27Path, 'utf8'));

  const bySlug = new Map();
  for (const doc of [fcmDoc, fc27Doc]) {
    for (const pool of doc.pools) {
      for (const p of pool.players) {
        const slug = slugifyPlayer(p.name);
        if (!bySlug.has(slug)) {
          bySlug.set(slug, {
            name: p.name,
            slug,
            eaId: null,
            fallbacks: [],
          });
        }
        const entry = bySlug.get(slug);
        const idFromCard =
          Number.isInteger(p.eaId) && p.eaId > 0
            ? p.eaId
            : extractEaIdFromUrl(p.imageUrl) || extractEaIdFromUrl(p.shieldUrl) || VERIFIED_EXTRA_EA_IDS[normName(p.name)] || null;
        if (idFromCard && !entry.eaId) entry.eaId = idFromCard;
        if (p.imageUrl && /^https?:\/\//i.test(p.imageUrl) && !entry.fallbacks.includes(p.imageUrl)) {
          entry.fallbacks.push(p.imageUrl);
        }
      }
    }
  }

  const entries = [...bySlug.values()];
  console.log(`[portraits] Syncing ${entries.length} unique players into public/portraits/*.webp (force=${force})...`);

  const stats = {};
  const misses = [];
  const okSlugs = new Set();
  const CONCURRENCY = 6;

  for (let i = 0; i < entries.length; i += CONCURRENCY) {
    const batch = entries.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map((e) => fetchPlayerWebp(e)));
    for (let j = 0; j < batch.length; j += 1) {
      const r = results[j];
      stats[r.source] = (stats[r.source] || 0) + 1;
      if (r.ok) okSlugs.add(r.slug);
      else misses.push(`${batch[j].name} (${batch[j].slug})`);
    }
  }

  // Rewrite imageUrl to self-hosted /portraits/{slug}.webp and drop transient eaId field if present
  for (const doc of [fcmDoc, fc27Doc]) {
    for (const pool of doc.pools) {
      for (const p of pool.players) {
        const slug = slugifyPlayer(p.name);
        if (okSlugs.has(slug)) {
          p.imageUrl = `/portraits/${slug}.webp`;
        }
        delete p.eaId;
      }
    }
  }

  await writeFile(fcmPath, JSON.stringify(fcmDoc, null, 2) + '\n', 'utf8');
  await writeFile(fc27Path, JSON.stringify(fc27Doc, null, 2) + '\n', 'utf8');

  console.log('[portraits] Summary:', stats);
  if (misses.length > 0) {
    console.warn(`[portraits] Missing (${misses.length}):`, misses.join(', '));
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error('[portraits] FAILED:', err);
    process.exit(1);
  });
}
