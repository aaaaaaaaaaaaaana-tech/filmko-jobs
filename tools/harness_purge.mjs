import { fsToken, fsClient, sealDec, sealEnc } from './fs.mjs';
const key = process.env.SEAL_KEY;
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const db = fsClient(token, project);
const doc = await db.getDoc('secrets/jobsecrets'); // throws on 429 -> job fails, retried later
const f = doc?.fields || {};
const isH = (k) => /^harness/i.test(k);
const plainH = Object.keys(f).filter(isH);
let sealedH = [], done = false;
const sealed = f._c?.stringValue;
if (sealed) {
  for (const aad of ['secrets/jobsecrets', 'jobsecrets']) {
    let data; try { data = sealDec(key, aad, sealed); } catch { continue; }
    sealedH = Object.keys(data).filter(isH);
    if (sealedH.length) { for (const k of sealedH) delete data[k]; await db.patchDoc('secrets/jobsecrets', { _c: { stringValue: sealEnc(key, aad, data) } }, ['_c']); }
    done = true; break;
  }
}
if (plainH.length) await db.patchDoc('secrets/jobsecrets', {}, plainH);
const after = await db.getDoc('secrets/jobsecrets');
let left = Object.keys(after?.fields || {}).filter(isH);
if (sealed) for (const aad of ['secrets/jobsecrets', 'jobsecrets']) { try { left = left.concat(Object.keys(sealDec(key, aad, after.fields._c.stringValue)).filter(isH)); break; } catch {} }
console.log(JSON.stringify({ plain_removed: plainH.length, sealed_removed: sealedH.length, unsealed_ok: done, harness_keys_left: left.length }));
if (left.length) process.exit(1);
