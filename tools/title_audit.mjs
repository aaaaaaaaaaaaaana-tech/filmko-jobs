// tools/title_audit.mjs - list published titles that lack TMDb data (poster, name, year, type). HIDE=1 sets the plain
// `published` flag to false on those only (the title doc and its video are never deleted). Output: counts and short lines.
import { fsToken, fsClient, sealDec } from './fs.mjs';
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
const H = { Authorization: `Bearer ${token}` };
const GATE = process.argv[2] === '--gate' ? process.argv[3] : '';
let page = '', docs = [];
if (GATE) { const r = await fetch(`${base}/titles/${GATE}`, { headers: H }); if (r.ok) docs = [await r.json()]; else { console.log('GATE REJECT', GATE, 'title doc missing'); process.exit(3); } }
else do {
  const r = await fetch(`${base}/titles?pageSize=100${page ? '&pageToken=' + page : ''}`, { headers: H });
  const j = r.ok ? await r.json() : {}; docs = docs.concat(j.documents || []); page = j.nextPageToken || '';
} while (page);
const db = fsClient(token, project);
let pub = 0, bad = 0, hid = 0, drafts = 0;
for (const d of docs) {
  const id = d.name.split('/').pop();
  const isPub = GATE ? true : d.fields?.published?.booleanValue === true;
  if (!isPub) { drafts++; continue; }
  pub++;
  let t = {}; try { t = sealDec(process.env.SEAL_KEY, id, d.fields?._c?.stringValue || ''); } catch {}
  const miss = [];
  if (!String(t.name || '').trim()) miss.push('name');
  if (!/^https?:\/\//.test(String(t.poster || ''))) miss.push('poster');
  if (!/^\d{4}$/.test(String(t.year || ''))) miss.push('year');
  if (!['movie', 'series'].includes(t.type)) miss.push('type');
  if (!Number(t.tmdb)) miss.push('tmdb');
  if (!miss.length) continue;
  bad++;
  if (GATE) { console.log('GATE REJECT', id, 'miss=' + miss.filter((m) => m !== 'tmdb').join(',')); if (miss.some((m) => m !== 'tmdb')) process.exit(3); process.exit(0); }
  console.log('MISSING', id, JSON.stringify(t.name || ''), t.type || '?', t.section || '?', 'miss=' + miss.join(','));
  if (process.env.HIDE === '1' && miss.some((m) => m !== 'tmdb')) {
    await db.patchDoc(`titles/${id}`, { published: { booleanValue: false } }, ['published']); hid++; console.log('  hidden from UI', id);
  }
}
if (GATE) { console.log('GATE OK', GATE); process.exit(0); }
console.log(`titles: ${docs.length}, published: ${pub}, drafts: ${drafts}, published-incomplete: ${bad}, hidden: ${hid}`);
