/**
 * Quick Thursday 6 AM PKT CSV importer for FC Mobile promo drops.
 * Usage: node scripts/import-csv.mjs ./new-drops.csv fcm-weekly-meta
 * CSV columns: name,position,ovr,program,club,nation,baseValue
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

function toPosGroup(pos) {
  const p = String(pos || 'ST').trim().toUpperCase();
  if (p === 'GK') return 'GK';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(p)) return 'DEF';
  if (['CM', 'CDM', 'CAM', 'LM', 'RM'].includes(p)) return 'MID';
  return 'ATT';
}

function toRarity(program, ovr) {
  const s = String(program || '').toLowerCase();
  if (s.includes('icon')) return 'icon';
  if (s.includes('hero')) return 'hero';
  if (s.includes('toty')) return 'toty';
  if (s.includes('ucl')) return 'ucl';
  return ovr >= 115 ? 'promo' : 'gold';
}

async function main() {
  const [, , csvArg, poolArg = 'fcm-weekly-meta'] = process.argv;
  if (!csvArg) {
    console.log('Usage: node scripts/import-csv.mjs <path-to-csv> [pool-id]');
    process.exit(1);
  }
  const csvText = await readFile(resolve(process.cwd(), csvArg), 'utf8');
  const targetPath = resolve(rootDir, 'src/data/json/fc-mobile.json');
  const json = JSON.parse(await readFile(targetPath, 'utf8'));
  const pool = json.pools.find((p) => p.id === poolArg);
  if (!pool) throw new Error(`Pool "${poolArg}" not found in fc-mobile.json`);

  const existingIds = new Set(json.pools.flatMap((p) => p.players.map((pl) => pl.id)));
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let imported = 0;

  for (const [idx, line] of lines.entries()) {
    if (idx === 0 && /^name\s*,/i.test(line)) continue;
    const [name, position, ovrStr, program, club, nation, valStr] = line.split(',').map((s) => (s || '').trim());
    if (!name) continue;
    const ovr = Math.max(40, Math.min(130, Math.round(Number(ovrStr) || 118)));
    const baseValue = Math.max(4, Math.min(180, Math.round(Number(valStr) || 28)));
    const pos = (position || 'ST').toUpperCase().slice(0, 4);
    const posGroup = toPosGroup(pos);
    const id = `drop-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}-${ovr}`;
    if (existingIds.has(id)) continue;
    existingIds.add(id);
    pool.players.push({
      id,
      name,
      position: pos,
      posGroup,
      ovr,
      nation: nation || 'World',
      club: club || 'Promo',
      program: program || 'Thursday Drop',
      rarity: toRarity(program, ovr),
      baseValue,
      stats: {
        pac: Math.min(128, ovr - 2),
        sho: Math.min(125, posGroup === 'ATT' ? ovr : ovr - 12),
        pas: Math.min(125, posGroup === 'MID' ? ovr + 1 : ovr - 8),
        dri: Math.min(127, ovr - 1),
        def: Math.min(125, posGroup === 'DEF' ? ovr + 1 : ovr - 28),
        phy: Math.min(123, ovr - 6),
      },
    });
    imported += 1;
  }

  const today = new Date().toISOString().slice(0, 10);
  json.meta.updatedAt = new Date().toISOString();
  pool.updatedAt = today;
  await writeFile(targetPath, JSON.stringify(json, null, 2) + '\n', 'utf8');
  console.log(`Imported ${imported} card(s) into "${pool.id}".`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
