// tools/rd_fill.mjs - write the full production date (`rd`, yyyy-MM-dd) onto every title doc WITHOUT reading Firestore.
// Why: the app sorts home rows by Title.releaseKey() = the `rd` field (Models.kt), falling back to YYYY-01-01 when it is
// missing, which is why rows were ordered by publish time. Firestore reads are quota-blocked (429) but writes are not,
// and Seal.open() lets plain fields override the sealed _c, so a plain `rd` reaches the app immediately.
// Source of truth for the title list: the live static catalog /cat/index.json (public, no Firestore read).
// Env: FIREBASE_SA, SEAL_KEY, TMDB_KEY. Prints counts only.
import { fsToken, fsClient, sealDec, sv } from './fs.mjs';
const KEY = process.env.SEAL_KEY, TK = process.env.TMDB_KEY;
const BASE = process.env.SITE_BASE || 'https://filmko-main.web.app';
if (!KEY) { console.log('no SEAL_KEY'); process.exit(1); }
if (!TK) { console.log('no TMDB_KEY'); process.exit(1); }
const idx = await (await fetch(`${BASE}/cat/index.json?x=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } })).json();
const titles = (idx.titles || []).filter((t) => t && t.id && t.d && t.d._c);
console.log('titles in static catalog:', titles.length);
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const db = fsClient(token, project);
const tm = async (path) => {
  const u = new URL('https://api.themoviedb.org/3' + path);
  u.searchParams.set('api_key', TK);
  try { const r = await fetch(u); return r.ok ? await r.json() : {}; } catch { return {}; }
};
let done = 0, noTmdb = 0, noDate = 0, failed = 0, already = 0;
for (const t of titles) {
  let c; try { c = sealDec(KEY, t.id, t.d._c); } catch { failed++; continue; }
  if (String(c.rd || '').length >= 10) { already++; continue; }
  const tid = Number(c.tmdb) || 0;
  if (!tid) { noTmdb++; continue; }
  const tv = String(c.type || '') === 'series' || String(c.section || '').endsWith('_series');
  const d = await tm(`/${tv ? 'tv' : 'movie'}/${tid}`);
  const rd = String((tv ? d.first_air_date : d.release_date) || '').slice(0, 10);
  if (rd.length < 10) { noDate++; continue; }
  try {
    await db.patchDoc(`titles/${t.id}`, { rd: sv(rd) }, ['rd']);
    done++;
  } catch (e) { failed++; console.log('write fail', t.id, String(e).slice(0, 60)); }
}
console.log(`rd written: ${done}, already had rd: ${already}, no tmdb id: ${noTmdb}, tmdb had no date: ${noDate}, failed: ${failed}`);
if (failed && !done) process.exit(1);
