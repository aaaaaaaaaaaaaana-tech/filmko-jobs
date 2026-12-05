// tools/catalog_export.mjs full | one <titleId> [workId...]
// Writes the static catalog the app falls back to when Firestore answers 429 / fails: work/cat/{index.json, app.json, e/<tid>.json, k/<id>.json}.
// Docs are copied as they are in Firestore (sealed "_c" stays sealed), as plain JSON. `one` merges into what is already on Hosting (few reads).
import fs from 'node:fs';
import { fsToken, sealDec } from './fs.mjs';
const mode = process.argv[2] || 'full', ONE = process.argv[3] || '', WIDS = process.argv.slice(4).filter(Boolean);
if (mode === 'appcfg') { fs.mkdirSync('work/cat', { recursive: true }); fs.writeFileSync('work/cat/app.json', JSON.stringify({ cfg: JSON.parse(process.env.APPCFG) })); console.log('app.json written from release inputs (no reads)'); process.exit(0); }
const SITE = process.env.SITE || 'filmko-main', BASE = `https://${SITE}.web.app/cat/`;
async function prevEarly() { try { const r = await fetch(`https://${process.env.SITE || 'filmko-main'}.web.app/cat/index.json`, { headers: { 'Cache-Control': 'no-cache' } }); if (r.ok) return await r.json(); } catch {} return null; }
if (process.env.EVENT === 'schedule') { const p0 = await prevEarly(); if (p0 && Date.now() - (p0.fullAt || 0) < 170 * 60000) { console.log('catalog fresh, skipped (no reads)'); fs.mkdirSync('work/cat', { recursive: true }); process.exit(0); } }
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const fb = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
const H = { Authorization: 'Bearer ' + token };
async function get(path) { for (let i = 0; i < 7; i++) { const r = await fetch(`${fb}/${path}`, { headers: H }); if (r.status === 404) return null; if (r.ok) return r.json(); if (r.status === 429) { await new Promise((s) => setTimeout(s, 2000 * (i + 1))); continue; } throw new Error(`get ${path} ${r.status}`); } throw new Error(`GATE429 ${path}`); }
const isGate = (e) => String((e && e.message) || e).startsWith('GATE429');
async function list(path) { const out = []; let pt = ''; do { let r; for (let i = 0; i < 5; i++) { r = await fetch(`${fb}/${path}?pageSize=300${pt ? '&pageToken=' + pt : ''}`, { headers: H }); if (r.status !== 429) break; await new Promise((s) => setTimeout(s, 3000 * (i + 1))); } if (!r.ok) throw new Error(`list ${path} ${r.status}`); const j = await r.json(); out.push(...(j.documents || [])); pt = j.nextPageToken || ''; } while (pt); return out; }
function val(v) {
  if ('stringValue' in v) return v.stringValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue; if ('timestampValue' in v) return Date.parse(v.timestampValue); if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val); if ('mapValue' in v) return obj(v.mapValue.fields || {}); return null;
}
const obj = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, val(v)]));
const idOf = (d) => d.name.split('/').pop();
function workIds(id, plain) {
  let m = { ...plain }; try { if (plain._c) m = { ...plain, ...sealDec(process.env.SEAL_KEY, id, plain._c) }; } catch {}
  const s = JSON.stringify(m), out = new Set(); for (const x of s.matchAll(/(?:\/releases\/download\/v-|flk:\/\/)([a-z0-9]+)\/[A-Za-z0-9._-]+\.flk/g)) out.add(x[1]); return [...out];
}
async function prev(name) { try { const r = await fetch(BASE + name, { headers: { 'Cache-Control': 'no-cache' } }); if (r.ok) return await r.json(); } catch {} return null; }
function put(name, o) { const p = 'work/cat/' + name; fs.mkdirSync(p.slice(0, p.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); }
let failed = 0;
// keys are immutable once published: a work already on Hosting with mirrors+key is not read again (saves quota, lets partial runs accumulate)
async function keysFor(ids) { for (const w of ids) {
  const old = await prev(`k/${w}.json`); if (old && old.vm && old.vk) continue;
  try { const vm = await get('vmirrors/' + w); const vk = await get('vkeys/' + w); put(`k/${w}.json`, { vm: vm ? obj(vm.fields) : (old && old.vm) || null, vk: vk ? obj(vk.fields) : (old && old.vk) || null }); }
  catch (e) { failed++; console.log('keys skipped', w, String(e.message || e).slice(0, 60)); } } }
let n = 0;
try {
if (mode === 'full') {
  const docs = (await list('titles')).filter((d) => d.fields?.published?.booleanValue === true);
  const titles = [];
  for (const d of docs) {
    const id = idOf(d), plain = obj(d.fields); titles.push({ id, d: plain });
    const eps = await list(`titles/${id}/episodes`); const ids = new Set(workIds(id, plain));
    const ee = eps.map((e) => { const p = obj(e.fields); workIds(idOf(e), p).forEach((x) => ids.add(x)); return { id: idOf(e), d: p }; });
    if (ee.length) put(`e/${id}.json`, { eps: ee });
    await keysFor([...ids]); n += ids.size;
  }
  titles.sort((a, b) => (b.d.createdAt || 0) - (a.d.createdAt || 0));
  put('index.json', { v: 1, at: Date.now(), fullAt: failed ? 0 : Date.now(), titles });
} else {
  const d = await get('titles/' + ONE); if (!d) { console.log('no title doc', ONE); process.exit(0); }
  const plain = obj(d.fields), ids = new Set([...WIDS, ...workIds(ONE, plain)]);
  const eps = (await list(`titles/${ONE}/episodes`)).map((e) => { const p = obj(e.fields); workIds(idOf(e), p).forEach((x) => ids.add(x)); return { id: idOf(e), d: p }; });
  if (eps.length) put(`e/${ONE}.json`, { eps });
  let idx = await prev('index.json'); if (!idx) { console.log('no catalog on Hosting yet: the next full run builds it'); process.exit(0); }
  idx.titles = idx.titles.filter((t) => t.id !== ONE); if (plain.published === true) idx.titles.push({ id: ONE, d: plain });
  idx.titles.sort((a, b) => (b.d.createdAt || 0) - (a.d.createdAt || 0)); idx.at = Date.now(); put('index.json', idx);
  await keysFor([...ids]); n = ids.size;
}
} catch (e) {
  if (isGate(e)) { console.log('Firestore 429 (quota) — keeping the current static catalog untouched, next cycle will retry'); process.exit(0); }
  throw e;
}
const app = await get('config/app').catch(() => null); if (app) put('app.json', { cfg: obj(app.fields) });
console.log(`catalog ${mode}: keys ${n}, files in work/cat`);
