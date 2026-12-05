// tools/gh_fleet.mjs - extra GitHub accounts from the admin app's upload tab (secrets/exttargets).
// Prints one line per enabled github row:  owner/repo|token   (the caller masks the token before use).
import { fsToken, fsClient, extRows, sealDec } from './fs.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// القائمة الثابتة أولًا: tools/fleet.json + مفاتيح من secrets. فايرستور بقى مصدر ثانوي للتحديث بس،
// عشان لو قراءاته وقعت (429) الأسطول ما يبقاش صفر.
let STATIC = [];
try {
  STATIC = execFileSync(process.execPath, [fileURLToPath(new URL('./fleet_rows.mjs', import.meta.url))], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
    .split('\n').map((x) => x.trim()).filter(Boolean);
} catch (e) { console.error('fleet: static fleet failed - ' + String(e).slice(0, 60)); }

const onePerOwner = (rows) => {
  const mainOwner = String(process.env.GITHUB_REPOSITORY || '').split('/')[0].toLowerCase();
  const owners = new Set(mainOwner ? [mainOwner] : []);
  const out = [];
  for (const line of rows) {
    const o = line.split('/')[0].toLowerCase();
    if (owners.has(o)) continue;
    owners.add(o); out.push(line);
  }
  return out;
};

const sa = process.env.FIREBASE_SA, key = process.env.SEAL_KEY;
if (!sa || !key) { process.stdout.write(onePerOwner(STATIC).join('\n') + (STATIC.length ? '\n' : '')); process.exit(0); }
try {
  const { token, project } = await fsToken(sa);
  const db = fsClient(token, project);
  const doc = await db.getDoc('secrets/exttargets');
  const rows = doc ? extRows(doc, key) : [];
  const seen = new Set(), out = [...STATIC];
  for (const l of STATIC) seen.add(l.split('|')[0].toLowerCase());
  for (const r of rows) {
    if (String(r.provider || '').toLowerCase() !== 'github') continue;
    if (!(r.on === true || r.on === 'true')) continue;
    const repo = String(r.base || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
    const tok = String(r.cred || '').split(',')[0].trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) || !tok || seen.has(repo.toLowerCase())) continue;
    seen.add(repo.toLowerCase());
    out.push(`${repo}|${tok}`);
  }
  // the app's "video upload" source chain (secrets/src_video): items {id,name,key=token,enabled,extra:{repo}}.
  // Written by the app sealed with AAD "secrets/src_video". Every enabled item is a fleet account.
  try {
    const sv = await db.getDoc('secrets/src_video');
    const sealed = sv?.fields?._c?.stringValue;
    let data = null;
    if (sealed) { for (const aad of ['secrets/src_video', 'src_video']) { try { data = sealDec(key, aad, sealed); break; } catch {} } }
    const items = Array.isArray(data?.items) ? data.items : [];
    for (const it of items) {
      if (it.enabled === false || it.enabled === 'false') continue; // missing = on (a new token is enabled by default)
      const repo = String(it.extra?.repo || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
      const tok = String(it.key || '').split(',')[0].trim();
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) || !tok || seen.has(repo.toLowerCase())) continue;
      seen.add(repo.toLowerCase());
      out.push(`${repo}|${tok}`);
    }
  } catch {}
  // one GitHub account has one runner quota: keep a single repo per owner (fleet.json order wins), none for the main owner
  const extra = process.env.GH_FLEET ? process.env.GH_FLEET.split('\n').map(x => x.trim()).filter(Boolean) : [];
  const uniq = onePerOwner([...out, ...extra]);
  out.length = 0; out.push(...uniq);
  // حساب ميت (موقوف/محذوف/التوكن اتلغي) مش أسطول: الشريحة بتتبعت له وبتفشل وبتضيّع وقت ومحدش بياخد باله.
  // فحص حقيقي وقت القراءة، وكل سطر مرفوض بيتطبع في اللوج.
  const alive = [];
  for (const line of out) {
    const [repo, tok] = line.split('|');
    let code = 0;
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/encode_seg.yml`, {
        headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' },
      });
      code = r.status;
    } catch (e) {
      code = -1;
    }
    if (code === 200) alive.push(line);
    else console.error(`fleet: drop ${repo} (http ${code} - suspended or dead account)`);
  }
  process.stdout.write(alive.join('\n') + (alive.length ? '\n' : ''));
} catch (e) {
  // Firestore unreadable (quota): fall back to the static fleet list from the GH_FLEET secret (owner/repo|token per line)
  const fb = (process.env.GH_FLEET || '').split('\n').map(x => x.trim()).filter(Boolean);
  const all = onePerOwner([...STATIC, ...fb]);
  process.stdout.write(all.join('\n') + (all.length ? '\n' : ''));
  process.exit(0);
}
