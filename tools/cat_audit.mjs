// فك ختم _c في /cat/index.json بمفتاح SEAL (AES-256-GCM، AAD = معرّف الوثيقة)
// + جرد كل سجلات catadd المنشورة ومقارنتها بـ/cat
import crypto from 'node:crypto';
const BASE = process.env.SITE_URL || 'https://filmko-main.web.app';
const KEY = Buffer.from(process.env.SEAL_KEY || '', 'base64');
function open(id, c) {
  try {
    const p = c.split('.');
    if (p.length < 3 || p[0] !== '1') return null;
    const raw = Buffer.from(p[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const iv = raw.subarray(0, 12), ct = raw.subarray(12);
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
    d.setAAD(Buffer.from(id, 'utf8'));
    d.setAuthTag(ct.subarray(ct.length - 16));
    const out = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    return JSON.parse(out.toString('utf8'));
  } catch { return null; }
}
const r = await fetch(`${BASE}/cat/index.json?x=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
const idx = await r.json();
const SEC = { ar_movie: 'أفلام عربية', fo_movie: 'أفلام أجنبية', ar_series: 'مسلسلات عربية', fo_series: 'مسلسلات أجنبية' };
const rows = [];
let fail = 0;
for (const t of idx.titles || []) {
  const d = t.d || {};
  const inner = d._c ? open(t.id, d._c) : null;
  if (d._c && !inner) fail++;
  const m = Object.assign({}, inner || {}, d);
  const Q = ['144', '240', '360', '480', '720'];
  const have = Q.filter((q) => m['play' + q] && m['dl' + q]);
  const miss = Q.filter((q) => !(m['play' + q] && m['dl' + q]));
  rows.push({ id: t.id, name: m.name || null, section: m.section || m.sec || null, type: m.type || null,
    year: m.year || null, eps: Array.isArray(m.episodes) ? m.episodes.length : (m.episodes || null), seasons: m.seasons || null,
    qualities: have, missing: miss, quality: m.quality || null, published: m.published === true });
}
const out = { at: new Date().toISOString(), total: rows.length, decryptFail: fail, sections: {}, rows, catadd: [] };
for (const k of Object.keys(SEC)) out.sections[k] = rows.filter(x => x.section === k).length;
out.qualityGaps = {};
for (const q of ['144','240','360','480','720']) out.qualityGaps[q] = rows.filter(r => r.missing.includes(q)).length;
out.complete = rows.filter(r => r.missing.length === 0).length;
out.incomplete = rows.filter(r => r.missing.length > 0).length;
// catadd release assets
try {
  const T = process.env.GH_TOKEN;
  const rel = await (await fetch('https://api.github.com/repos/aaaaaaaaaaaaaana-tech/filmko-jobs/releases/tags/catadd', { headers: { Authorization: 'Bearer ' + T, 'User-Agent': 'audit' } })).json();
  const ids = new Set(rows.map(x => x.id));
  for (const a of rel.assets || []) {
    if (!/^catadd-.*\.json$/.test(a.name)) continue;
    const j = await (await fetch(a.browser_download_url, { headers: { Authorization: 'Bearer ' + T } })).json();
    const id = (a.name.match(/^catadd-(.+)\.json$/) || [])[1];
    out.catadd.push({ id, name: j.name || j.title || null, section: j.section || null, year: j.year || null,
      published: j.published === true, inCat: ids.has(id) });
  }
} catch (e) { out.cataddErr = String(e).slice(0, 120); }
console.log(JSON.stringify(out));
