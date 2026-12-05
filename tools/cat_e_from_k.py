#!/usr/bin/env python3
"""يرمّم /cat/e/<titleId>.json من ملفات المفاتيح الموجودة فعلًا (/cat/k/<tid>sXXeYY.json).
مفيش أي قراءة Firestore: الحلقة اللي ليها مفتاح = حلقة منشورة، والجودات بتتقرأ من مفاتيح المرايا (vm).
الاستخدام: python3 tools/cat_e_from_k.py <titleId> [<titleId> ...]
"""
import json, os, sys, urllib.request

BASE = "https://filmko-main.web.app"
CAT = "work/cat"
os.makedirs(f"{CAT}/e", exist_ok=True)

def get(u):
    try:
        with urllib.request.urlopen(u, timeout=20) as r:
            return r.read() if r.status == 200 else None
    except Exception:
        return None

def jget(u):
    b = get(u)
    if not b:
        return None
    try:
        return json.loads(b)
    except Exception:
        return None

for tid in sys.argv[1:]:
    if not tid:
        continue
    p = f"{CAT}/e/{tid}.json"
    cur = None
    if os.path.exists(p):
        try:
            cur = json.load(open(p))
        except Exception:
            cur = None
    if not cur:
        cur = jget(f"{BASE}/cat/e/{tid}.json") or {"v": 1, "eps": []}
    by = {e.get("id"): e for e in (cur.get("eps") or []) if e.get("id")}
    added = 0
    for season in (1, 2, 3):
        for num in range(1, 121):
            eid = f"s{season:02d}e{num:03d}"
            wid = tid + eid
            if eid in by and (by[eid].get("play720") or by[eid].get("play360")):
                continue
            k = jget(f"{BASE}/cat/k/{wid}.json")
            if not k:
                continue
            qs = set()
            for key in (k.get("vm") or {}):
                if "_" in key:
                    q = key.rsplit("_", 1)[1]
                    if q.isdigit():
                        qs.add(q)
            if not qs:
                continue
            row = {"id": eid, "season": season, "number": num,
                   "name": (f"الموسم {season} - الحلقة {num}" if season > 1 else f"الحلقة {num}"),
                   "quality": "720p HD"}
            for q in sorted(qs, key=int):
                row[f"play{q}"] = f"flk://{wid}/{wid}-{q}.flk"
                row[f"dl{q}"] = f"flk://{wid}/{wid}-{q}.flk"
            row.update({k2: v for k2, v in (by.get(eid) or {}).items() if k2 not in row and v not in (None, "")})
            by[eid] = row
            added += 1
    eps = sorted(by.values(), key=lambda e: ((e.get("season") or 0), (e.get("number") or 0)))
    json.dump({"v": 1, "eps": eps}, open(p, "w"))
    print(f"e_from_k {tid}: eps={len(eps)} added_from_k={added}")
