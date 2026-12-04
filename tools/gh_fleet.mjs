// tools/gh_fleet.mjs - extra GitHub accounts from the admin app's upload tab (secrets/exttargets).
// Prints one line per enabled github row:  owner/repo|token   (the caller masks the token before use).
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
  const seen = new Set(), out = [];
  for (const r of rows) {
    if (String(r.provider || '').toLowerCase() !== 'github') continue;
    if (!(r.on === true || r.on === 'true')) continue;
    const repo = String(r.base || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
    const tok = String(r.cred || '').split(',')[0].trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) || !tok || seen.has(repo.toLowerCase())) continue;
    seen.add(repo.toLowerCase());
    out.push(`${repo}|${tok}`);
  }
  process.stdout.write(out.join('\n') + (out.length ? '\n' : ''));
} catch (e) {
  process.exit(0);
}
