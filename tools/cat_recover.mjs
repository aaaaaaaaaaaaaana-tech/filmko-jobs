// tools/cat_recover.mjs <ids.txt> <outDir>: rebuild catadd-<id>.json files for already-published works from Firestore (retry on 429), so they reach the static catalog.
import fs from 'node:fs';
import { fsToken, fsClient, sealDec } from './fs.mjs';
const [, , IDS, OUT] = process.argv, KEY = process.env.SEAL_KEY;
const ids = fs.readFileSync(IDS, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);   // moved.txt style ids: akXXXXXXXXXX or akXXXXXXXXXXsNNeMM
const { token, project } = await fsToken(process.env.FIREBASE_SA); const db = fsClient(token, project);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now(), LIMIT = 24 * 60 * 1000;
async function get(path) { for (;;) { try { return await db.getDoc(path); } catch (e) { if (Date.now() - T0 > LIMIT) { console.log('give up', path, String(e).slice(0, 60)); return undefined; } await sleep(15000); } } }
const plain = (v) => 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'timestampValue' in v ? v.timestampValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(plain) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, plain(x)])) : null;
let ok = 0, bad = 0; const titleSeed = {};
for (const id of ids) {
  const m = /^(ak[0-9a-f]{10})(s\d+e\d+)?$/.exec(id); if (!m) continue;
  const tid = m[1], ep = m[2], doc = ep ? `titles/${tid}/episodes/${ep}` : `titles/${tid}`;
  const [d, vm, vk] = [await get(doc), await get(`vmirrors/${id}`), await get(`vkeys/${id}`)];
  if (!d || !vm || !vk) { console.log('missing', id, !!d, !!vm, !!vk); bad++; continue; }
  const k = vk.fields?.k?.stringValue; if (!k) { console.log('no k', id); bad++; continue; }
  const fields = {}; for (const [n, v] of Object.entries(d.fields || {})) if (/^(play|dl)\d+$/.test(n) || ['quality', 'main', 'published'].includes(n)) fields[n] = v;
  const vmo = {}; for (const [n, v] of Object.entries(vm.fields || {})) if (n.startsWith(id + '_') || n === id) vmo[n] = plain(v);
  const o = { id, doc, title: tid, fields, vm: vmo, k, ts: Math.floor(Date.now() / 1000) - 1000 };
  if (!titleSeed[tid]) { const td = ep ? await get(`titles/${tid}`) : d; if (td) { const c = td.fields?._c?.stringValue; try { titleSeed[tid] = c ? sealDec(KEY, tid, c) : Object.fromEntries(Object.entries(td.fields || {}).map(([n, v]) => [n, plain(v)])); } catch (e) { console.log('seal dec fail', tid); } } }
  if (titleSeed[tid]) o.tseed = { id: tid, ...titleSeed[tid] };
  fs.writeFileSync(`${OUT}/catadd-${id}.json`, JSON.stringify(o)); ok++;
}
console.log(`recovered ${ok}, missing ${bad}`);
