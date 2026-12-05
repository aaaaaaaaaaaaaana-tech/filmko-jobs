// tools/fleet_rows.mjs - قائمة الأسطول من ملف ثابت في الريبو (tools/fleet.json).
// المفاتيح في secrets فقط: كل حساب له متغير بيئة اسمه token_env. فايرستور مش مصدر للقائمة،
// فلو قراءات فايرستور وقعت (429) الأسطول بيفضل كامل بدل ما يبقى صفر.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('./fleet.json', import.meta.url));
let cfg = { accounts: [] };
try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch (e) { console.error('fleet: fleet.json unreadable - ' + String(e).slice(0, 60)); }

// المفاتيح: متغير بيئة لكل حساب لو موجود (FLEET_TOKEN_*), وإلا من GH_FLEET_ADMIN (سطور owner/repo|token).
// القائمة نفسها من fleet.json - المفاتيح عمرها ما تتحط في الملف.
const adminMap = new Map();
for (const line of String(process.env.GH_FLEET_ADMIN || '').split('\n')) {
  const [r, t] = line.split('|');
  if (r && t) adminMap.set(r.trim().toLowerCase(), t.trim());
}
const tokenFor = (a, repo) => String(process.env[a.token_env] || '').trim() || adminMap.get(String(repo).toLowerCase()) || '';
const verify = process.env.FLEET_VERIFY !== '0';
const out = [];
for (const a of cfg.accounts || []) {
  if (a.enabled === false) { console.error(`fleet: skip ${a.owner} (disabled in fleet.json${a.note ? ': ' + a.note : ''})`); continue; }
  for (const repo of a.repos || []) {
    const tok = tokenFor(a, repo);
    if (!tok) { console.error(`fleet: skip ${repo} (no token: ${a.token_env} / GH_FLEET_ADMIN)`); continue; }
    let code = 200;
    if (verify) {
      try {
        const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/encode_seg.yml`, {
          headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' },
        });
        code = r.status;
      } catch { code = -1; }
    }
    if (code === 200) out.push(`${repo}|${tok}`);
    else console.error(`fleet: drop ${repo} (http ${code} - suspended or dead account)`);
  }
}
process.stdout.write(out.join('\n') + (out.length ? '\n' : ''));
