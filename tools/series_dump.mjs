// tools/series_dump.mjs - one line per series title: id | name | section | original_language (TMDb) | tmdb | published
// Reads the guard seed (no Firestore) and the live static index. TMDb is used only to read original_language.
import fs from 'node:fs';
const TK = process.env.TMDB_KEY || '';
const BASE = `https://${process.env.SITE || 'filmko-main'}.web.app/cat/`;
const seedFile = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } };
const seed = {};
for (const e of [...seedFile('tools/cat_seed.json'), ...seedFile('tools/cat_seed_auto.json')]) seed[e.id] = e;
let idx = { titles: [] };
try { idx = await (await fetch(BASE + 'index.json?x=' + Date.now())).json(); } catch {}
const pub = new Set((idx.titles || []).map((t) => t.id));
const lang = async (tmdb, name) => {
  if (!TK) return '';
  try {
    if (tmdb) {
      const d = await (await fetch(`https://api.themoviedb.org/3/tv/${tmdb}?api_key=${TK}`)).json();
      if (d.original_language) return d.original_language;
    }
    if (name) {
      const s = await (await fetch(`https://api.themoviedb.org/3/search/tv?api_key=${TK}&query=${encodeURIComponent(name)}`)).json();
      const h = (s.results || [])[0];
      if (h) return h.original_language + (tmdb ? '' : '(s)');
    }
  } catch {}
  return '';
};
const rows = Object.values(seed).filter((e) => e.type === 'series');
rows.sort((a, b) => String(a.section).localeCompare(String(b.section)) || String(a.name).localeCompare(String(b.name)));
console.log('SERIES_DUMP count=' + rows.length);
for (const e of rows) {
  const lg = await lang(Number(e.tmdb) || 0, e.name);
  console.log([e.id, e.name, e.section, lg || '?', e.tmdb || 0, pub.has(e.id) ? 'PUB' : '-'].join(' | '));
}
console.log('SERIES_DUMP_END');
