// tools/doc_cmp.mjs <id...> - print the plain field shape of title docs (no secrets) so publish can be verified
// against what the app reads: type/section/poster/published/quality/play*/dl*/mirrors/keys/rd.
import { fsToken, fsBudgetTick } from './fs.mjs';
const ids = process.argv.slice(2);
const { token, project } = await fsToken(process.env.FIREBASE_SA);
const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
const H = { Authorization: `Bearer ${token}` };
const shape = (v) => {
  if (!v) return 'absent';
  const k = Object.keys(v)[0];
  if (k === 'arrayValue') return 'array[' + ((v.arrayValue.values || []).length) + ']';
  if (k === 'mapValue') return 'map{' + Object.keys(v.mapValue.fields || {}).length + '}';
  if (k === 'integerValue') return 'int:' + v.integerValue;
  if (k === 'booleanValue') return 'bool:' + v.booleanValue;
  const s = String(v.stringValue ?? '');
  return (k === 'stringValue') ? 'str' + s.length : k;
};
for (const id of ids) {
  fsBudgetTick(1);
  const r = await fetch(`${base}/titles/${id}`, { headers: H });
  if (!r.ok) { console.log(JSON.stringify({ id, http: r.status, body: (await r.text()).slice(0, 120) })); continue; }
  const d = await r.json();
  const f = d.fields || {};
  const out = { id, fields: Object.keys(f).sort(), shape: {} };
  for (const k of Object.keys(f).sort()) out.shape[k] = shape(f[k]);
  console.log(JSON.stringify(out));
}
