// tools/ep_probe.mjs - read-only: how do the 5 series that "missed TMDb" actually match?
const KEY = process.env.TMDB_KEY || '';
const NAMES = [
  'الفندق الملعون', 'احلى نصيب', 'الحاج طاهر', 'أجونس', 'الميراج',
  'النفس المطمئنة', 'Breaking Bad',
];
const norm = (t) => (t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const tm = async (path, params) => {
  const u = new URL('https://api.themoviedb.org/3' + path);
  u.searchParams.set('api_key', KEY);
  for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, v);
  const r = await fetch(u);
  if (!r.ok) return { error: r.status };
  return await r.json();
};
const show = (h) => ({ id: h.id, name: h.name || h.title, orig: h.original_name || h.original_title, year: (h.first_air_date || h.release_date || '').slice(0, 4), poster: !!h.poster_path, pop: Math.round((h.popularity || 0) * 10) / 10 });
const tries = [
  ['tv/ar', '/search/tv', { language: 'ar' }],
  ['multi/ar', '/search/multi', { language: 'ar' }],
  ['tv/en', '/search/tv', { language: 'en-US' }],
];
for (const name of NAMES) {
  console.log('\n== ' + name);
  for (const [tag, path, extra] of tries) {
    const d = await tm(path, { query: name, ...extra });
    if (d.error) { console.log(`  ${tag}: HTTP ${d.error}`); continue; }
    const res = (d.results || []).filter((h) => !h.media_type || h.media_type === 'tv');
    if (!res.length) { console.log(`  ${tag}: 0 نتائج`); continue; }
    const exact = res.find((h) => norm(h.name) === norm(name) || norm(h.original_name) === norm(name));
    const pick = exact || res[0];
    console.log(`  ${tag}: ${res.length} نتيجة | أول=${JSON.stringify(show(pick))} | مطابقة تامة=${!!exact}`);
  }
}
