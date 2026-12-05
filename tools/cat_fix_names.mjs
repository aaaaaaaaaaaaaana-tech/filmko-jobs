// tools/cat_fix_names.mjs - repair placeholder catalog entries (name = the work's own id) using the guard's seed
// (tools/cat_seed_auto.json / tools/cat_seed.json) and TMDb. No Firestore read: the seed is written when the guard
// claims a title, and TMDb answers the poster/year.
// Only entries whose decoded name is empty or equal to the id are touched, and every other entry stays byte-identical.
import fs from 'node:fs';
import { sealEnc, sealDec } from './fs.mjs';

const KEY = process.env.SEAL_KEY;
if (!KEY) { console.error('SEAL_KEY missing'); process.exit(1); }
const TK = process.env.TMDB_KEY || '';
const BASE = `https://${process.env.SITE || 'filmko-main'}.web.app/cat/`;
const get = async (n) => { try { const r = await fetch(BASE + n + '?x=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } }); if (r.ok) return await r.json(); } catch {} return null; };
const seedFile = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } };
const seed = Object.fromEntries([...seedFile('tools/cat_seed.json'), ...seedFile('tools/cat_seed_auto.json')].map((t) => [t.id, t]));

async function tmdbFill(name, isSeries) {
  if (!TK || !name) return {};
  try {
    const u = `https://api.themoviedb.org/3/search/${isSeries ? 'tv' : 'movie'}?api_key=${TK}&language=ar&query=${encodeURIComponent(name)}`;
    const d = await (await fetch(u)).json();
    const hit = (d.results || [])[0];
    if (!hit) return {};
    const year = String((hit.first_air_date || hit.release_date || '')).slice(0, 4);
    return { tmdb: hit.id, poster: hit.poster_path ? 'https://image.tmdb.org/t/p/w500' + hit.poster_path : '', year, story: hit.overview || '' };
  } catch { return {}; }
}

// read the index this same run just built (catalog_add.mjs wrote it); only fall back to the live one.
// Reading live here overwrote the fresh index and dropped the work added in this very cycle.
let idx = null;
try { idx = JSON.parse(fs.readFileSync('work/cat/index.json', 'utf8')); console.log('index source: this run build'); } catch { idx = await get('index.json'); console.log('index source: live'); }
if (!idx || !Array.isArray(idx.titles)) { console.log('index.json unreadable: nothing to fix'); process.exit(0); }
const out = [];
const dropped = [];
let fixed = 0, looked = 0;
for (const t of idx.titles) {
  const c = t?.d?._c;
  if (!c) { out.push(t); continue; }
  let m = {};
  try { m = sealDec(KEY, t.id, c); } catch { out.push(t); continue; }
  const nm = String(m.name || '').trim();
  if (nm && nm !== t.id) { out.push(t); continue; }   // already has a real name
  looked++;
  const s = seed[t.id] || {};
  const isSeries = s.type === 'series' || /episodes/.test(String(m.type || '')) || false;
  const name = String(s.name || '').trim();
  const fill = await tmdbFill(name, isSeries);
  const next = {
    ...m,
    name: name || nm,
    type: s.type || (isSeries ? 'series' : 'movie'),
    section: s.section || (isSeries ? 'ar_series' : 'ar_movie'),
    year: String(s.year || fill.year || m.year || ''),
    poster: String(s.poster || fill.poster || m.poster || ''),
    story: String(s.story || fill.story || m.story || ''),
    tmdb: Number(s.tmdb || fill.tmdb || m.tmdb || 0),
  };
  // مفيش اسم معروف: العنوان ده هيفتح للمستخدم باسمه الخام (ak...) = عطل ظاهر.
  // بنشيله من الفهرس النهاردة، وأول ما الاسم يتضاف في الـseed بيرجع تلقائيًا في أول تشغيل بعده.
  if (!name) { console.log('no seed for', t.id, '- hidden from index until it has a real name'); dropped.push(t.id); continue; }
  delete next.published;
  out.push({ ...t, d: { ...t.d, _c: sealEnc(KEY, t.id, next) } });
  fixed++;
  console.log('fixed', t.id, '->', next.name, '|', next.type, '|', next.section, '|', next.year, '| poster', next.poster ? 'yes' : 'no');
}
if (!fixed && !dropped.length) { console.log(`cat_fix_names: looked ${looked}, nothing to fix`); process.exit(0); }
const res = { ...idx, titles: out, at: Date.now() };
if (dropped.length) res.slides = (idx.slides || []).filter((s) => !dropped.includes(s));
fs.mkdirSync('work/cat', { recursive: true });
fs.writeFileSync('work/cat/index.json', JSON.stringify(res));
if (dropped.length) {
  fs.writeFileSync('work/cat/hidden_no_name.json', JSON.stringify({ hidden: dropped, at: Date.now() }));
  console.log('cat_fix_names: hidden_no_name', dropped.length, dropped.join(','));
}
console.log(`cat_fix_names: looked ${looked}, fixed ${fixed}, hidden ${dropped.length}, index rewritten (${out.length} titles)`);
