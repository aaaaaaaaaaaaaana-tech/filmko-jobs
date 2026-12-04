// tools/tg_bots.mjs - telegram upload targets taken from the admin app's upload tab.
// secrets/exttargets holds {"v":1,"rows":[{provider,name,cred,base,on}]} sealed with SEAL_KEY
// (AES-256-GCM, AAD = doc id). Prints one line per enabled telegram row in EXT_TARGETS shape:
//   telegram|<name>|<token,token,...>|<chat id>
// The adapter turns every token into its own 20-docs-a-minute bucket and upload stream, so adding a
// bot in the app adds a lane here with no secret edit and no code change.
import { fsToken, fsClient, secretMap } from './fs.mjs';

const sa = process.env.FIREBASE_SA, key = process.env.SEAL_KEY;
if (!sa || !key) process.exit(0);
try {
  const { token, project } = await fsToken(sa);
  const db = fsClient(token, project);
  const doc = await db.getDoc('secrets/exttargets');
  if (!doc) process.exit(0);
  const obj = secretMap('exttargets', doc, key) || {};
  const rows = Array.isArray(obj.rows) ? obj.rows : [];
  const out = [];
  for (const r of rows) {
    if (String(r.provider || '').toLowerCase() !== 'telegram') continue;
    if (!(r.on === true || r.on === 'true')) continue;
    const toks = String(r.cred || '').split(',').map((s) => s.trim()).filter(Boolean);
    const chat = String(r.base || '').trim();
    if (!toks.length || !chat) continue;
    const name = (String(r.name || 'tg').replace(/[^A-Za-z0-9_-]+/g, '_') || 'tg');
    out.push(`telegram|${name}|${toks.join(',')}|${chat}`);
  }
  process.stdout.write(out.join('\n') + (out.length ? '\n' : ''));
} catch (e) {
  process.exit(0); // never break a publish because the app list could not be read
}
