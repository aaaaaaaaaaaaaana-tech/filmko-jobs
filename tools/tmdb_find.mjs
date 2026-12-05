// tools/tmdb_find.mjs "<query>" [tv|movie] - print the top TMDb candidates for a name (id, names, date, language).
// Read-only: no Firestore, nothing written.
const K = process.env.TMDB_KEY;
if (!K) { console.log('no TMDB_KEY'); process.exit(0); }
const q = process.argv[2] || '';
const kind = (process.argv[3] || 'tv') === 'movie' ? 'movie' : 'tv';
for (const lg of ['en-US', 'ar']) {
  const u = `https://api.themoviedb.org/3/search/${kind}?api_key=${K}&language=${lg}&query=${encodeURIComponent(q)}`;
  const d = await (await fetch(u)).json();
  console.log(`TMDB_FIND kind=${kind} lang=${lg} results=${(d.results || []).length}`);
  for (const h of (d.results || []).slice(0, 8)) {
    console.log([h.id, h.name || h.title, h.original_name || h.original_title, (h.first_air_date || h.release_date || '').slice(0, 10), h.original_language, (h.popularity || 0).toFixed(1), h.origin_country ? h.origin_country.join('/') : ''].join(' | '));
  }
}
