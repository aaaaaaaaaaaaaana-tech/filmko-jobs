// tools/ep_probe.mjs - read-only probe: config/akwam + series docs + their episodes
import { fsToken, sealDec } from './fs.mjs';
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const H = { Authorization: `Bearer ${token}` };
const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
const get = async (u) => { const r = await fetch(u, { headers: H }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { j = { parseError: t.slice(0, 200) }; } if (!r.ok) console.log('HTTP ' + r.status + ' ' + t.slice(0, 300)); return j; };
const cfg = await get(`${base}/config/akwam`);
const cf = cfg.fields || {};
const plain = Object.fromEntries(Object.entries(cf).map(([k, v]) => [k, v.stringValue ?? v.booleanValue ?? v.integerValue ?? null]));
console.log('CFG ' + JSON.stringify(plain));
let tok = '', all = [];
for (let i = 0; i < 10; i++) {
  const r = await get(`${base}/titles?pageSize=300${tok ? '&pageToken=' + tok : ''}`);
  all.push(...(r.documents || []));
  tok = r.nextPageToken || ''; if (!tok) break;
}
console.log('PROJECT ' + project); console.log('TITLES total=' + all.length);
for (const d of all) {
  const id = d.name.split('/').pop();
  let t = {}; try { t = sealDec(process.env.SEAL_KEY, id, d.fields._c.stringValue); } catch (e) { t = { err: 'seal' }; }
  const pub = d.fields?.published?.booleanValue === true;
  console.log(`T ${id} pub=${pub} type=${t.type || '?'} sec=${t.section || '?'} name=${JSON.stringify(t.name || '')} year=${t.year || ''} seasons=${JSON.stringify(t.seasons || '')} tmdb=${t.tmdb || ''}`);
  if (String(t.type) === 'series' || /series/.test(String(t.section))) {
    const er = await get(`${base}/titles/${id}/episodes?pageSize=300`);
    const eps = (er.documents || []).map((e) => {
      const eid = e.name.split('/').pop();
      const links = Object.keys(e.fields || {}).filter((k) => /^(play|dl)\d+$/.test(k));
      let p = {}; try { p = sealDec(process.env.SEAL_KEY, eid, e.fields._c.stringValue); } catch {}
      return `${eid} s${p.season || '?'}e${p.number || '?'} links=${links.length}`;
    });
    console.log(`  EPS ${id} n=${eps.length} :: ${eps.join(' | ')}`);
  }
}
