// tools/cat_index_from_moved.mjs <moved.txt>
// يضيف للفهرس الساكن كل عنوان "منشور فعلاً" عنده وسائط في /cat، حتى لو مفيش له catadd record
// (سجلات catadd بتتقلم من الـrelease، فالعناوين القديمة كانت بتغيب عن الفهرس للأبد).
// المصدر: moved.txt (سجل محاولات النشر) + وسائط /cat اللايف + بذور الأدوات. مفيش أي قراءة Firestore.
// لا يغيّر ترتيب ولا محتوى أي مدخل موجود: يقارن ويوقف لو حصل فرق.
import fs from 'node:fs';
import { sealEnc } from './fs.mjs';

const MOVED = process.argv[2] || 'moved/moved.txt';
const SITE = process.env.SITE || 'filmko-main';
const BASE = `https://${SITE}.web.app/cat/`;
const KEY = process.env.SEAL_KEY;
if (!KEY) { console.error('SEAL_KEY missing'); process.exit(1); }
if (!fs.existsSync(MOVED)) { console.log('no moved.txt: nothing to do'); process.exit(0); }

const seedFile = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } };
const seed = Object.fromEntries([...seedFile('tools/cat_seed.json'), ...seedFile('tools/cat_seed_auto.json')].map((t) => [t.id, t]));

const getJson = async (n) => { try { const r = await fetch(BASE + n + '?x=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } }); if (r.ok) return await r.json(); } catch {} return null; };
const ok = async (n) => { try { const r = await fetch(BASE + n + '?x=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } }); return r.ok; } catch { return false; } };

const idx = JSON.parse(fs.readFileSync('work/cat/index.json', 'utf8'));
const have = new Set(idx.titles.map((t) => t.id));
const lines = [...new Set(fs.readFileSync(MOVED, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean))];
const titles = [...new Set(lines.map((s) => s.replace(/s\d+e\d+$/, '')))];

const added = [], skipped = [];
for (const tid of titles) {
  if (have.has(tid)) continue;
  const e = await getJson(`e/${tid}.json`);
  let mediaOk = await ok(`k/${tid}.json`);
  let createdAt = 0;
  if (!mediaOk && e && Array.isArray(e.eps)) {
    for (const ep of e.eps) {
      const d = ep.d || {};
      const hasPlay = Object.keys(d).some((k) => /^(play|dl)\d+$/.test(k));
      if (hasPlay && !createdAt) createdAt = d.createdAt || 0;
      if (hasPlay) { mediaOk = true; }
      if (await ok(`k/${tid}${ep.id || ''}.json`)) { mediaOk = true; break; }
    }
  }
  if (!mediaOk) { skipped.push(tid); continue; }
  const s = seed[tid] || { id: tid, type: e ? 'series' : 'movie', section: e ? 'ar_series' : 'ar_movie', name: tid, poster: '', year: '', story: '' };
  const { id, episodes, published, main, ...rest } = s;
  for (const k of Object.keys(rest)) if (/^(play|dl)\d+$/.test(k)) delete rest[k];
  added.push({ id: tid, d: { _c: sealEnc(KEY, tid, rest), createdAt: createdAt || Date.now(), poster: s.poster || '', published: true } });
}
if (!added.length) { console.log(`index_from_moved: titles=${titles.length} added=0 skipped(no media)=${skipped.length}`); process.exit(0); }

added.sort((a, b) => (b.d.createdAt || 0) - (a.d.createdAt || 0));
const out = { ...idx, titles: [...added, ...idx.titles] };
out.at = Date.now();
out.slides = [...out.titles].sort((x, y) => (y.d.createdAt || 0) - (x.d.createdAt || 0)).slice(0, 12).map((t) => t.id);
const keep = JSON.stringify(out.titles.filter((t) => have.has(t.id)));
if (keep !== JSON.stringify(idx.titles)) { console.error('VERIFY FAIL: old entries changed, nothing written'); process.exit(2); }
fs.writeFileSync('work/cat/index.json', JSON.stringify(out));
console.log(`index_from_moved: titles=${titles.length} added=${added.length} [${added.map((t) => t.id).join(' ')}] skipped(no media)=${skipped.length} [${skipped.join(' ')}]`);
