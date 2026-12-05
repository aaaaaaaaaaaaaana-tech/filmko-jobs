// يطبع اسم/نوع/قسم عنوان من الفهرس الساكن نفسه (فك _c بمفتاح الـseal) — مفيش أي قراءة Firestore.
// الاستخدام: node tools/cat_peek.mjs <id> [<id> ...]
import { sealDec } from './fs.mjs';
const ids = process.argv.slice(2).filter(Boolean);
const r = await fetch('https://filmko-main.web.app/cat/index.json?peek=' + Date.now());
if (!r.ok) throw new Error('index fetch ' + r.status);
const idx = await r.json();
for (const id of ids) {
  const t = (idx.titles || []).find((x) => x.id === id);
  if (!t) { console.log('PEEK', id, 'not in index'); continue; }
  let m = { ...t.d };
  if (t.d && t.d._c) { try { m = { ...m, ...sealDec(process.env.SEAL_KEY, id, t.d._c) }; } catch (e) { console.log('PEEK', id, 'seal decode failed', String(e.message || e).slice(0, 60)); } }
  console.log('PEEK', id, JSON.stringify({ name: m.name, type: m.type, section: m.section, year: m.year, tmdb: m.tmdb, story: (m.story || '').slice(0, 60) }));
}
