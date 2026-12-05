// tools/ep_probe.mjs - read-only: can a runner download an akwam episode file (TLS check)
import { execSync } from 'node:child_process';
const series = process.env.SERIES || 'https://akwam.ss/series/5912';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const get = async (u, ref) => {
  const h = { 'User-Agent': UA }; if (ref) h.Referer = encodeURI(ref);
  const r = await fetch(u, { headers: h }); return await r.text();
};
const h = await get(series);
const eps = [...new Set([...h.matchAll(/href="(https:\/\/[^"]*\/episode\/[^"]+)"/g)].map((m) => m[1]))];
const ep1 = eps.find((u) => decodeURIComponent(u).endsWith('الحلقة-1')) || eps[eps.length - 1];
const e = await get(ep1, series);
const dl = [...e.matchAll(/href="(https:\/\/[^/"]+\/download\/[^"]+)"/g)].map((m) => m[1])[0];
const d = await get(dl, ep1);
const file = [...d.matchAll(/https:\/\/[^"'\s<>]+\.(?:mp4|mkv|m4v)/g)].map((m) => m[0])[0];
console.log('EP', decodeURIComponent(ep1), 'HOST', new URL(file).host);
for (const [tag, extra] of [['cert', ''], ['insecure', '-k']]) {
  try {
    const out = execSync(`curl -sS ${extra} -o /dev/null -m 30 -r 0-2048 -w '%{http_code} %{content_type} %{size_download}' -A filmko-fetch/1.0 -e '${ep1}' '${file}'`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    console.log(tag, 'OK', out);
  } catch (err) {
    console.log(tag, 'FAIL', String(err.stderr || err.message).slice(0, 160));
  }
}
