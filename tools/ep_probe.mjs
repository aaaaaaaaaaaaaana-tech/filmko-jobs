// tools/ep_probe.mjs - read-only: which Arabic series (section 29) have complete TMDb data
const K = process.env.TMDB_KEY;
const names = ["طريق العودة","عنبر الموت","بيض وكحل","حب أسود","بيت بابا","عالم افتراضي","الفندق الملعون","ليل خرمس","احلى نصيب","الحاج طاهر","ضلع ثالث","أجونس 404","جزيرة الضباب","شلة منتجة","ليل البنفسج","الميراج","دافنينه سوا","الدم الواحد","بهو الست لميا","طالع نازل","الهدف","النفس المطمئنة","سيدو وحورية","خمسين خمسين"];
const norm = (s) => (s || "").normalize("NFKD").replace(/[\u064B-\u0652\u0640]/g, "").toLowerCase().replace(/[^0-9a-z\u0621-\u064A]+/g, " ").trim();
const tm = async (p, q) => (await (await fetch(`https://api.themoviedb.org/3${p}?api_key=${K}&${new URLSearchParams(q)}`)).json());
for (const name of names) {
  let best = null, bs = -1;
  for (const lg of ["ar", "en-US"]) {
    const d = await tm("/search/tv", { language: lg, query: name });
    for (const h of (d.results || []).slice(0, 8)) {
      const nm = h.name || "", on = h.original_name || "", hy = (h.first_air_date || "").slice(0, 4);
      let sc = 0;
      if (norm(name) === norm(nm) || norm(name) === norm(on)) sc += 5;
      else if (norm(name) && (norm(nm).includes(norm(name)) || norm(on).includes(norm(name)))) sc += 2;
      sc += Math.min(1, (h.popularity || 0) / 50);
      if (sc > bs) { best = { id: h.id, nm, on, hy, sc }; bs = sc; }
    }
    if (best && bs >= 5) break;
  }
  if (!best || bs < 2) { console.log(`NO ${name}`); continue; }
  const f = await tm(`/tv/${best.id}`, { language: "ar" });
  console.log(`${f.poster_path && f.name ? "OK " : "PARTIAL "}${name} -> id=${best.id} name=${JSON.stringify(f.name || best.nm)} year=${(f.first_air_date || best.hy || "").slice(0, 4)} poster=${f.poster_path ? "yes" : "no"} seasons=${f.number_of_seasons || 0} eps=${f.number_of_episodes || 0}`);
}
