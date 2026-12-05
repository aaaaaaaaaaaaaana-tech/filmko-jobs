// يبني /cat/e/<titleId>.json من سجلات catadd (نفس الحقول اللي في Firestore، من غير أي قراءة Firestore).
// التطبيق بيفكها بنفس Seal: مفيش "_c" فبيرجعها زي ما هي.
import fs from "node:fs";
import path from "node:path";
const dir = "catadd";
const out = "work/cat/e";
fs.mkdirSync(out, { recursive: true });
const plain = (v) => {
  if (!v || typeof v !== "object") return v;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("doubleValue" in v) return Number(v.doubleValue);
  return null;
};
const eps = new Map();
if (fs.existsSync(dir)) {
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { continue; }
    const doc = j.doc || "";
    const m = doc.match(/^titles\/([^/]+)\/episodes\/(.+)$/);
    if (!m) continue;
    const tid = m[1];
    const eid = m[2];
    if (j.fields?.published && plain(j.fields.published) === false) continue;
    const row = { id: eid };
    // الموسم والرقم من معرّف الحلقة (s01e006) لأن سجلات catadd مش فيها الحقول دي
    const sm = eid.match(/^s(\d+)e(\d+)$/);
    if (sm) {
      row.season = Number(sm[1]);
      row.number = Number(sm[2]);
      row.name = Number(sm[1]) > 1 ? `الموسم ${Number(sm[1])} - الحلقة ${Number(sm[2])}` : `الحلقة ${Number(sm[2])}`;
    }
    for (const [k, v] of Object.entries(j.fields || {})) {
      if (k === "published") continue;
      const pv = plain(v);
      if (pv !== null) row[k] = pv;
    }
    if (!eps.has(tid)) eps.set(tid, []);
    eps.get(tid).push(row);
  }
}
// دمج مع اللي موجود: سجلات catadd بقت مصدر جزئي (بتتقلم من الـrelease)، فلو بنينا الملف من السجلات بس
// بتختفي حلقات منشورة نزلت قبل وجود السجلات (حصل مع "حب أسود": 44 حلقة بقت 2).
const live = async (tid) => {
  for (const u of [`https://${process.env.SITE || "filmko-main"}.web.app/cat/e/${tid}.json`, `${out}/${tid}.json`]) {
    try { const r = await fetch(u, { headers: { "Cache-Control": "no-cache" } }); if (r.ok) return await r.json(); } catch {}
  }
  return null;
};
let n = 0, total = 0;
for (const [tid, list] of eps) {
  const prevE = await live(tid);
  const byId = new Map();
  for (const row of (prevE?.eps || [])) if (row && row.id) byId.set(row.id, row);
  for (const row of list) byId.set(row.id, { ...(byId.get(row.id) || {}), ...row });
  const merged = [...byId.values()];
  merged.sort((a, b) => ((a.season || 0) - (b.season || 0)) || ((a.number || 0) - (b.number || 0)));
  fs.writeFileSync(path.join(out, tid + ".json"), JSON.stringify({ v: 1, eps: merged }));
  n++; total += merged.length;
}
console.log("episode files", n, "episodes", total);
