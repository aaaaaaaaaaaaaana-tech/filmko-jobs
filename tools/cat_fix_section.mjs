// tools/cat_fix_section.mjs - correct the section of specific titles in the static index.
// The map lives in tools/cat_sections_fix.json ({ "<titleId>": "<ar_movie|fo_movie|ar_series|fo_series>" }).
// Only the listed ids are touched, and only their sealed section field: every other entry must stay byte-identical,
// otherwise nothing is written. No Firestore read, no delete.
import fs from 'node:fs';
import { sealEnc, sealDec } from './fs.mjs';

const KEY = process.env.SEAL_KEY;
if (!KEY) { console.error('SEAL_KEY missing'); process.exit(1); }
const MAPF = process.argv[2] || 'tools/cat_sections_fix.json';
const OK = ['ar_movie', 'fo_movie', 'ar_series', 'fo_series'];
let map = {};
try { map = JSON.parse(fs.readFileSync(MAPF, 'utf8')); } catch { console.log('no ' + MAPF + ': nothing to do'); process.exit(0); }
const p = 'work/cat/index.json';
if (!fs.existsSync(p)) { console.log('cat_fix_section: no build in this run (work/cat/index.json missing) - nothing to patch'); process.exit(0); }
const idx = JSON.parse(fs.readFileSync(p, 'utf8'));
const before = JSON.stringify(idx.titles);
const out = [];
let fixed = 0, missing = 0;
for (const t of idx.titles || []) {
  const want = map[t.id];
  if (!want || !OK.includes(want)) { out.push(t); continue; }
  let m = {};
  try { m = sealDec(KEY, t.id, t.d?._c || ''); } catch { console.log('section fix: cannot decode', t.id, '- left as is'); out.push(t); continue; }
  const have = String(m.section || '');
  if (have === want) { out.push(t); continue; }
  m.section = want;
  m.type = want.endsWith('series') ? 'series' : 'movie';
  delete m.published;
  out.push({ ...t, d: { ...t.d, _c: sealEnc(KEY, t.id, m) } });
  fixed++;
  console.log('section fixed', t.id, have || '(none)', '->', want, '|', m.name || '');
}
for (const id of Object.keys(map)) if (!out.some((t) => t.id === id)) { missing++; console.log('section fix: id not in the index', id); }
if (!fixed) { console.log(`cat_fix_section: fixed 0, missing ${missing}, index unchanged`); process.exit(0); }
// verify: every untouched entry must be identical, and the count must not change
const untouchedBefore = JSON.parse(before).filter((t) => !map[t.id]).map((t) => JSON.stringify(t));
const untouchedAfter = out.filter((t) => !map[t.id]).map((t) => JSON.stringify(t));
if (JSON.stringify(untouchedBefore) !== JSON.stringify(untouchedAfter)) { console.error('VERIFY FAIL: an entry outside the map changed, nothing written'); process.exit(2); }
if (out.length !== JSON.parse(before).length) { console.error('VERIFY FAIL: title count changed, nothing written'); process.exit(2); }
idx.titles = out;
idx.at = Date.now();
fs.writeFileSync(p, JSON.stringify(idx));
console.log(`cat_fix_section: fixed ${fixed}, missing ${missing}, index rewritten (${out.length} titles)`);
