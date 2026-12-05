#!/usr/bin/env python3
"""tools/akwam_id_find.py <id> [<id> ...] [--pages N]

Find the source page (akwam) of catalog ids whose stored name is missing or equal to the id.

An id is `ak` + the first 10 hex chars of sha1(norm(name)|year|kind) (see cat_key in akwam.py), so it cannot be
reversed: this crawls the four section listings, computes the key of every work with every plausible year and
prints the exact match. Output per id: id | name | year | kind | page-url  (nothing when there is no match).
No Firestore read. Years tried: "" and 1900..current+1.
"""
import hashlib
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}
SECS = {"am": "/movies?section=29", "fm": "/movies?section=30", "as": "/series?section=29", "fs": "/series?section=30"}
SEASON = re.compile(r"\s*(?:[-\u2013\u2014:|]\s*)?(?:الموسم\s+(?:الاول|الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+)|season\s*\d+)\s*$", re.I)


def norm(s):
    s = unicodedata.normalize("NFKD", s or "")
    s = re.sub(r"[\u064B-\u0652\u0640]", "", s).lower()
    s = re.sub(r"[^0-9a-z\u0621-\u064A]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def key(t, y, k):
    return hashlib.sha1(("%s|%s|%s" % (norm(t), y or "", k)).encode()).hexdigest()[:20]


def get(u):
    for _ in range(2):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=25).read().decode("utf-8", "replace")
        except Exception:
            time.sleep(1)
    return ""


def grab(args):
    sec, page = args
    h = get("https://akwam.ss" + SECS[sec] + "&page=%d" % page)
    return [(sec, m.group(2), m.group(1)) for m in re.finditer(r'href="(https://[^/"]+/(?:movie|series)/(\d+)/[^"]*)"', h)]


def main():
    argv = [a for a in sys.argv[1:] if not a.startswith("--")]
    maxp = 400
    for a in sys.argv[1:]:
        if a.startswith("--pages="):
            maxp = int(a.split("=", 1)[1])
    targets = {a[2:] if a.startswith("ak") else a for a in argv}
    if not targets:
        print("usage: akwam_id_find.py <id> [...] [--pages=N]")
        return 1
    pages = {}
    for sec in SECS:
        h = get("https://akwam.ss" + SECS[sec] + "&page=1")
        ps = [int(x) for x in re.findall(r"[?&](?:amp;)?page=(\d+)", h)]
        pages[sec] = min(maxp, max(ps) if ps else 1)
    tasks = [(s, p) for s in SECS for p in range(1, pages[s] + 1)]
    links = {}
    with ThreadPoolExecutor(max_workers=12) as ex:
        for out in ex.map(grab, tasks):
            for sec, ident, url in out:
                links[ident] = [sec, url]
    years = [""] + [str(y) for y in range(1900, time.gmtime().tm_year + 2)]
    hits = {}
    for ident, (sec, url) in links.items():
        kind = "series" if "/series/" in url else "movie"
        slug = urllib.parse.unquote(url.rstrip("/").split("/")[-1]).replace("-", " ")
        for cand in {slug, SEASON.sub("", slug).strip()}:
            for y in years:
                k = key(cand, y, kind)
                if k[:10] in targets:
                    hits[k[:10]] = (cand, y, kind, url, sec)
    print("akwam_id_find: pages=%d works=%d found=%d/%d" % (len(tasks), len(links), len(hits), len(targets)))
    for tid in sorted(targets):
        h = hits.get(tid)
        print(("%s | %s | %s | %s | %s | %s" % (tid, h[0], h[1], h[2], h[4], h[3])) if h else ("%s | NO MATCH in the crawled listing" % tid))
    return 0


if __name__ == "__main__":
    sys.exit(main())
