// حارس الاسم: أي عنوان في الفهرس اسمه فاضي أو اسمه = الـid نفسه (ak...) بيتشال من الفهرس.
// السبب: المستخدم بيشوف مربع مكتوب عليه "akcb8b440e8f" = عطل ظاهر. بيتسجّل في hidden_no_name.json،
// وأول ما الاسم الحقيقي يتضاف (seed + cat_fix_names) بيرجع تلقائيًا في أول تشغيل بعده. مفيش أي قراءة Firestore.
import fs from 'node:fs';
import { sealDec } from './fs.mjs';

const KEY = process.env.SEAL_KEY;
const p = 'work/cat/index.json';
const idx = JSON.parse(fs.readFileSync(p, 'utf8'));
const titles = idx.titles || [];
const keep = [];
const hidden = [];
let undecodable = 0;
for (const t of titles) {
  const id = String(t?.id || '');
  const c = t?.d?._c;
  if (!c) { keep.push(t); continue; }
  let m = {};
  try { m = sealDec(KEY, id, c); } catch { undecodable++; keep.push(t); continue; }
  const nm = String(m.name || '').trim();
  if (nm && nm !== id) { keep.push(t); continue; }
  hidden.push(id);
}
fs.mkdirSync('work/cat', { recursive: true });
fs.writeFileSync('work/cat/hidden_no_name.json', JSON.stringify({ hidden, at: Date.now() }));
if (hidden.length) {
  idx.titles = keep;
  idx.slides = (idx.slides || []).filter((s) => !hidden.includes(s));
  idx.at = Date.now();
  fs.writeFileSync(p, JSON.stringify(idx));
}
console.log(`guard_name: titles=${titles.length} kept=${keep.length} hidden_no_name=${hidden.length} ${hidden.join(',')}${undecodable ? ' undecodable=' + undecodable : ''}`);
