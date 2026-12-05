// tools/catalog_add.mjs <addDir> - additive static-catalog update with NO Firestore access at all.
// Input: catadd-<id>.json files written by publish_ext (play/dl fields, mirrors, raw key) + tools/cat_seed.json (title/episode content).
// It only ADDS: new title entries, new episode entries, new k/ files. Every existing entry/file is kept byte-identical.
// Writes only changed files under work/cat/. Aborts (writes nothing) if any old entry would change.
import fs from 'node:fs';
import { sealEnc, sealDec } from './fs.mjs';
const DIR = process.argv[2] || 'catadd', SITE = process.env.SITE || 'filmko-main', BASE = `https://${SITE}.web.app/cat/`, KEY = process.env.SEAL_KEY;
const get = async (n) => { try { const r = await fetch(BASE + n + '?x=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } }); if (r.ok) return await r.json(); } catch {} return null; };
const put = (n, o) => { const p = 'work/cat/' + n; fs.mkdirSync(p.slice(0, p.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); };
const plainOf = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : null]));
const adds = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /^catadd-.*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(`${DIR}/${f}`, 'utf8'))) : [];
if (!adds.length && !process.env.REORDER) { console.log('no catadd files: nothing to do'); process.exit(0); }
if (!KEY) { console.error('SEAL_KEY missing'); process.exit(1); }
const seedFile = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } };
// cat_seed.json = 60 عنوان قديم، cat_seed_auto.json = كل عمل بيحجزه الحارس (اسم/سنة/بوستر/tmdb من TMDb) فلا حاجة لقراءة Firestore
const seed = Object.fromEntries([...seedFile('tools/cat_seed.json'), ...seedFile('tools/cat_seed_auto.json')].map((t) => [t.id, t]));
const idx = await get('index.json'); if (!idx || !Array.isArray(idx.titles)) { console.error('live index.json unreadable: abort, nothing written'); process.exit(1); }
const before = JSON.stringify(idx.titles);
const oldIds = new Set(idx.titles.map((t) => t.id));
const newTitles = [], epFiles = {}; let nk = 0, ne = 0;
adds.sort((a, b) => a.ts - b.ts);
for (const a of adds) {
  const f = plainOf(a.fields), tid = a.title, isEp = /^titles\/[^/]+\/episodes\/[^/]+$/.test(a.doc), createdAt = a.ts * 1000 + 864000000;
  const oldk = await get(`k/${a.id}.json`);
  if (!(oldk && oldk.vm && oldk.vk)) { put(`k/${a.id}.json`, { vm: a.vm, vk: { k: a.k, at: a.ts * 1000 } }); nk++; }
  // ممنوع النشر يقف بسبب غياب البذرة (أمر عادل 4:21): لو مفيش بذرة ولا tseed،
  // نضيف العمل بمعرّفه كاسم مؤقت لحد ما الاسم الحقيقي يرجع من Firestore ويُصحح.
  // no seed: infer the kind from the doc path so a series is never filed as a movie
  const s = seed[tid] || a.tseed || { id: tid, type: (isEp ? 'series' : 'movie'), section: (isEp ? 'ar_series' : 'ar_movie'), name: tid, poster: '', year: '', story: '' };
  if (isEp) {
    const epId = a.doc.split('/').pop();
    const ef = epFiles[tid] || (epFiles[tid] = (await get(`e/${tid}.json`)) || { eps: [] });
    if (!ef.eps.some((e) => e.id === epId)) {
      const m = /^s(\d+)e(\d+)$/.exec(epId), se = s && (s.episodes || []).find((e) => e.id === epId);
      const plain = se ? { season: se.season, number: se.number, name: se.name || '', thumb: se.thumb || '', quality: se.quality || '1080p', createdAt: se.createdAt, duration: se.duration || 0 }
        : { season: Number(m[1]), number: Number(m[2]), name: '', thumb: '', quality: f.quality || '1080p', createdAt: a.ts * 1000, duration: 0 };
      const d = { _c: sealEnc(KEY, epId, plain), createdAt: plain.createdAt };
      for (const [k, v] of Object.entries(f)) if (/^(play|dl)\d+$/.test(k) || k === 'quality') d[k] = v;
      ef.eps.push({ id: epId, d }); ne++;
    }
    if (!oldIds.has(tid) && !newTitles.some((t) => t.id === tid)) {
      if (!s) { console.log('no seed for series', tid, ': episode file/k written, title entry skipped'); continue; }
      const { id, episodes, published, main, ...rest } = s; for (const k of Object.keys(rest)) if (/^(play|dl)\d+$/.test(k)) delete rest[k];
      newTitles.push({ id: tid, d: { _c: sealEnc(KEY, tid, rest), createdAt, poster: s.poster || '', published: true } });
    }
  } else if (!oldIds.has(tid) && !newTitles.some((t) => t.id === tid)) {
    if (!s || f.published !== true) { console.log('movie', tid, 'not added (no seed or not published)'); continue; }
    const { id, episodes, published, main, ...rest } = s; for (const k of Object.keys(rest)) if (/^(play|dl)\d+$/.test(k)) delete rest[k];
    const d = { _c: sealEnc(KEY, tid, rest), createdAt, poster: s.poster || '', published: true };
    for (const [k, v] of Object.entries(f)) if (/^(play|dl)\d+$/.test(k) || k === 'quality' || k === 'main') d[k] = v;
    if (s.qn) d.qn = s.qn;
    newTitles.push({ id: tid, d });
  }
}
const out = { ...idx, titles: [...idx.titles, ...newTitles] };
// order: newest PRODUCTION date first (release date, then year), createdAt only as the tiebreak (Adel 02:49). The date lives inside the sealed _c, so decrypt it here with SEAL_KEY.
const prodKey = (t) => { try { const c = sealDec(KEY, t.id, t.d._c); const rd = String(c.rd || c.releaseDate || c.release_date || c.date || ''); const y = Number(c.year) || 0; return [rd.slice(0, 10) || (y ? y + '-00-00' : ''), y]; } catch { return ['', 0]; } };
const pk = new Map(out.titles.map((t) => [t.id, prodKey(t)]));
out.titles.sort((x, y) => { const a = pk.get(x.id), b = pk.get(y.id); return (b[0] > a[0] ? 1 : b[0] < a[0] ? -1 : 0) || (y.d.createdAt || 0) - (x.d.createdAt || 0); }); out.at = Date.now();
out.slides = [...out.titles].sort((x, y) => (y.d.createdAt || 0) - (x.d.createdAt || 0)).slice(0, 12).map((t) => t.id);   // top carousel: newest ADDED first (createdAt)
console.log('order sample (first 5):', out.titles.slice(0, 5).map((t) => t.id + ':' + pk.get(t.id)[0]).join(' '));
// guard: every old entry must still be there, byte-identical
const keep = JSON.stringify(out.titles.filter((t) => oldIds.has(t.id)).sort((x, y) => x.id < y.id ? -1 : 1)), was = JSON.stringify([...idx.titles].sort((x, y) => x.id < y.id ? -1 : 1));
if (keep !== was || out.titles.length !== idx.titles.length + newTitles.length) { console.error('VERIFY FAIL: old entries changed, nothing written'); process.exit(2); }
for (const [tid, ef] of Object.entries(epFiles)) put(`e/${tid}.json`, ef);
// اكتب الفهرس في كل دورة حتى لو مفيش إضافات: من غيره work/cat/index.json بيغيب، فالخطوة اللي بعده
// (cat_index_from_moved) بتفشل، وcat_km والحارسين وapp.json والنشر كلهم بيتخطوا — يعني الكتالوج بيقف ساكن بين الإضافات.
put('index.json', out);
console.log(`catalog_add: old titles ${idx.titles.length} unchanged (byte-identical), new titles ${newTitles.length} [${newTitles.map((t) => t.id)}], new episodes ${ne}, new k files ${nk}`);
