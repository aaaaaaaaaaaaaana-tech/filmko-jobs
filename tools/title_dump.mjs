import { fsToken, sealDec, fsClient } from './fs.mjs';
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const fs = fsClient(token, project);
// listDocs throws on any non-2xx (429/500 included): a failed read must fail the run,
// never print an empty dump that reads like "the catalog has no titles".
const docs = await fs.listDocs('titles', 100);
if (!docs.length) throw new Error('title_dump: Firestore returned 0 title documents - read failed or catalog is empty');
let n = 0;
for (const d of docs) {
  const id = d.name.split('/').pop(); if (d.fields?.published?.booleanValue !== true) continue;
  let t = {}; try { t = sealDec(process.env.SEAL_KEY, id, d.fields._c.stringValue); } catch {}
  console.log('T', id, JSON.stringify(t.name), t.type, t.section, t.year, 'sec=' + t.section);
  n++;
}
console.log('TITLES', docs.length, 'published', n);
