#!/usr/bin/env python3
"""يكتب /cat/k/<id>.json و /cat/m/<id>.json لكل عنوان منشور في الفهرس.
k = خريطة المرايا والمفاتيح (vm/vk) اللي التطبيق بيقرأها قبل التشغيل، m = نسخة مطابقة (المسار القديم).
المصدر: ملف k الموجود في work/cat (مرآة من الدورة السابقة) أو اللينك اللايف — من غير أي قراءة Firestore.
"""
import json, os, sys, urllib.request

BASE = "https://filmko-main.web.app"
CAT = "work/cat"
os.makedirs(f"{CAT}/k", exist_ok=True)
os.makedirs(f"{CAT}/m", exist_ok=True)

def get(u):
    try:
        with urllib.request.urlopen(u, timeout=20) as r:
            return r.read() if r.status == 200 else None
    except Exception:
        return None

idx = json.load(open(f"{CAT}/index.json"))
ids = [t.get("id") for t in idx.get("titles", []) if t.get("id")]
k_ok = k_new = m_ok = 0
missing = []
for tid in ids:
    kp = f"{CAT}/k/{tid}.json"
    b = None
    if os.path.exists(kp):
        b = open(kp, "rb").read()
    else:
        b = get(f"{BASE}/cat/k/{tid}.json")
        if b and b.lstrip()[:1] == b"{":
            open(kp, "wb").write(b)
            k_new += 1
        else:
            b = None
    if not b:
        # مسلسل: العنوان مالوش k باسمه، بس حلقاته ليها k — بناخد أول حلقة عندها خريطة مرايا
        # الملف اللي الدورة دي كتبته الأول: القراءة اللايف بتوصل قبل الـdeploy فتفضل 404 وتخلي الحارس يخفي عنوان سليم
        ep_local = f"{CAT}/e/{tid}.json"
        e = open(ep_local, "rb").read() if os.path.exists(ep_local) else None
        if not e:
            e = get(f"{BASE}/cat/e/{tid}.json")
        if e and e.lstrip()[:1] == b"{":
            try:
                d = json.loads(e)
            except Exception:
                d = {}
            for ep in d.get("eps") or []:
                for kk, vv in ep.items():
                    if isinstance(vv, str) and vv.startswith("flk://"):
                        wid = vv.split("flk://", 1)[1].split("/", 1)[0]
                        kl = f"{CAT}/k/{wid}.json"
                        kb = open(kl, "rb").read() if os.path.exists(kl) else get(f"{BASE}/cat/k/{wid}.json")
                        if kb and kb.lstrip()[:1] == b"{":
                            b = kb
                            print(f"title {tid} k from episode {wid}")
                            break
                if b:
                    break
    if b:
        k_ok += 1
        open(kp, "wb").write(b)
        open(f"{CAT}/m/{tid}.json", "wb").write(b)
        m_ok += 1
    else:
        missing.append(tid)
print(f"titles={len(ids)} k={k_ok} (new={k_new}) m={m_ok} missing={len(missing)}")
if missing:
    print("MISSING_K " + " ".join(missing))

# الحلقات: التطبيق بيقرا /cat/k|m/<titleId>s01e001.json للحلقة، والـdeploy بيرفع work/cat بس
# فبيشيل أي ملف مش موجود فيه. قبل كده cat_km كان بيكتب للعناوين بس، فكل deploy كان بيمسح m الحلقات
# (حصل فعلاً: ak9ffc10589cs01e001 بقى k=200 وm=404 الساعة 14:19).
ep_ids = set()
edir = f"{CAT}/e"
ep_rows = {}
def _wids(d):
    out = set()
    for ep in (d or {}).get("eps") or []:
        for _kk, vv in ep.items():
            if isinstance(vv, str) and vv.startswith("flk://"):
                w = vv.split("flk://", 1)[1].split("/", 1)[0]
                out.add(w)
                ep_rows.setdefault(w, ep)
    return out
seen_e = set()
if os.path.isdir(edir):
    for f in os.listdir(edir):
        if not f.endswith(".json"):
            continue
        try:
            d = json.load(open(os.path.join(edir, f)))
        except Exception:
            continue
        seen_e.add(f[:-5])
        ep_ids |= _wids(d)
# ملفات e في work/cat بتتبني من سجلات catadd بس (وممكن تكون اتقلمت)، فالحلقات القديمة بتختفي
# والـdeploy بيشيل k/m بتاعها. لازم نقرا اللايف كمان لكل عنوان في الفهرس.
for tid in ids:
    if tid in seen_e:
        continue
    b = get(f"{BASE}/cat/e/{tid}.json")
    if not b:
        continue
    try:
        ep_ids |= _wids(json.loads(b))
    except Exception:
        pass
ep_ok = ep_skip = 0
for wid in sorted(ep_ids):
    kp = f"{CAT}/k/{wid}.json"
    b = open(kp, "rb").read() if os.path.exists(kp) else None
    if not b:
        b = get(f"{BASE}/cat/k/{wid}.json")
        if not (b and b.lstrip()[:1] == b"{"):
            ep_skip += 1  # حلقة لسه ما اتنشرتش: مفيش k، فمفيش m
            continue
    open(kp, "wb").write(b)
    open(f"{CAT}/m/{wid}.json", "wb").write(b)
    ep_ok += 1
print(f"episodes={len(ep_ids)} k/m={ep_ok} unpublished={ep_skip}")

# e لكل حلقة منشورة: التطبيق بيطلب /cat/e/<episodeId>.json لما يفتح حلقة مباشرة.
e_ok = e_gen = 0
for wid in sorted(ep_ids):
    if not os.path.exists(f"{CAT}/k/{wid}.json"):
        continue
    dest = f"{CAT}/e/{wid}.json"
    b = get(f"{BASE}/cat/e/{wid}.json")
    if b and b.lstrip()[:1] == b"{":
        open(dest, "wb").write(b)
        e_ok += 1
    elif wid in ep_rows:
        open(dest, "w").write(json.dumps({"v": 1, "eps": [ep_rows[wid]]}, ensure_ascii=False))
        e_gen += 1
print(f"episode e files={e_ok + e_gen} (copied={e_ok} generated={e_gen})")

# الشرط اللي بيوقف النشر: أي id عنده k لازم يكون عنده m في نفس الدورة
bad = []
kdir = f"{CAT}/k"
for f in sorted(os.listdir(kdir)):
    if not f.endswith(".json"):
        continue
    if not os.path.exists(f"{CAT}/m/{f}"):
        bad.append(f[:-5])
if bad:
    print("GUARD_FAIL k_without_m " + " ".join(bad))
    sys.exit(1)
print("GUARD_OK every k has m")
