// tools/arabize.mjs [ids...] - make the story/genre (and actor bios) of titles Arabic. Only rewrites text that has no Arabic letters;
// Arabic text is never touched; no title is created or deleted. No ids = every title. Env: FIREBASE_SA, SEAL_KEY. Output: counts and short text only.
import { fsToken, fsClient, sealEnc, sealDec, sv, iv } from './fs.mjs';
const AR = /[\u0600-\u06FF]/;
const hasLat = (t) => /[A-Za-z]{3}/.test(String(t || ''));
export async function toAr(text) {
  const t = String(text || '').trim(); if (!t) return '';
  const parts = t.match(/[^.!?؟\n]+[.!?؟]*\s*/g) || [t]; const chunks = []; let cur = '';
  for (const p of parts) { if ((cur + p).length > 1200) { chunks.push(cur); cur = ''; } cur += p; } if (cur) chunks.push(cur);
  let out = '';
  for (const c of chunks) {
    for (let a = 0; a < 3; a++) {
      try {
        const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t&q=' + encodeURIComponent(c));
        if (!r.ok) throw new Error(r.status);
        const j = await r.json(); out += (j[0] || []).map((x) => x[0]).join(''); break;
      } catch { await new Promise((r) => setTimeout(r, 1500)); if (a === 2) return ''; }
    }
  }
  return out.trim();
}
const ids = process.argv.slice(2);
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const fs = fsClient(token, project);
let list = ids;
if (!list.length) { const r = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/titles?pageSize=300`, { headers: { Authorization: 'Bearer ' + token } }); list = ((await r.json()).documents || []).map((d) => d.name.split('/').pop()); }
let changed = 0;
for (const id of list) {
  const cur = await fs.getDoc('titles/' + id); if (!cur) continue;
  const sealed = cur.fields?._c?.stringValue; if (!sealed) continue;
  const p = sealDec(process.env.SEAL_KEY, id, sealed); let ch = false; console.log('doc', id, '| keys:', Object.keys(p).join(','), '| genre:', p.genre, '| story:', String(p.story||'').slice(0, 90), '| castIds:', (p.castIds||[]).length);
  if (p.story && !AR.test(p.story)) { const a = await toAr(p.story); if (a && AR.test(a)) { p.story = a; ch = true; } }
  if (p.genre && hasLat(p.genre)) { const a = await toAr(p.genre); if (a && AR.test(a)) { p.genre = a.replace(/,/g, '،'); ch = true; } }
  if (ch) {
    const created = Number(cur.fields?.createdAt?.integerValue || p.createdAt || Date.now()); p.createdAt = created;
    await fs.patchDoc('titles/' + id, { _c: sv(sealEnc(process.env.SEAL_KEY, id, p)), createdAt: iv(created) }, ['_c', 'createdAt']);
    changed++; console.log('arabized', id, '| genre:', p.genre, '| story:', String(p.story).slice(0, 160));
  }
  for (const pid of (p.castIds || []).slice(0, 12)) {
    const a = await fs.getDoc('actors/' + pid); const bio = a?.fields?.bio?.stringValue;
    const place = a?.fields?.place?.stringValue;
    if (bio && !AR.test(bio)) { const t = await toAr(bio); if (t && AR.test(t)) { await fs.patchDoc('actors/' + pid, { bio: sv(t.slice(0, 1500)) }, ['bio']); console.log('actor bio ar', pid); } }
    if (place && !AR.test(place)) { const t = await toAr(place); if (t && AR.test(t)) { await fs.patchDoc('actors/' + pid, { place: sv(t) }, ['place']); console.log('actor place ar', pid, t); } }
  }
}
console.log('titles checked', list.length, 'changed', changed);
