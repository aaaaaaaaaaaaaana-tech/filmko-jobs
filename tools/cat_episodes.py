import json, os, sys, time, base64, subprocess, urllib.request, urllib.parse, urllib.error

# يولّد /cat/e/<titleId>.json (حلقات كل عمل) بجانب الفهرس الثابت الموجود، من غير ما يلمس /cat/index.json أو /cat/k/.
# الصيغة: {"v":1,"eps":[{"id":"...","_c":"1.1...."}]} — نفس ختم Firestore بالظبط، والتطبيق بيفكها بنفس Seal.
SITE = os.environ.get("SITE", "filmko-main")
BASE = "https://%s.web.app" % SITE
sa = json.loads(os.environ["FIREBASE_SA"])
proj = os.environ.get("PJS_PROJECT") or sa.get("project_id") or "filmko-main"


def b(x):
    return base64.urlsafe_b64encode(x).rstrip(b"=")


now = int(time.time())
h = b(b'{"alg":"RS256","typ":"JWT"}')
p = b(json.dumps({"iss": sa["client_email"],
                  "scope": "https://www.googleapis.com/auth/datastore",
                  "aud": "https://oauth2.googleapis.com/token",
                  "iat": now, "exp": now + 3600}).encode())
open("/tmp/k.pem", "w").write(sa["private_key"])
sig = b(subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", "/tmp/k.pem"], input=h + b"." + p))
os.remove("/tmp/k.pem")
tok = json.load(urllib.request.urlopen(urllib.request.Request(
    "https://oauth2.googleapis.com/token",
    urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                            "assertion": (h + b"." + p + b"." + sig).decode()}).encode())))["access_token"]


def fs(path):
    q = urllib.request.Request(
        "https://firestore.googleapis.com/v1/projects/%s/databases/(default)/documents/%s" % (proj, path),
        headers={"Authorization": "Bearer " + tok})
    try:
        return json.load(urllib.request.urlopen(q, timeout=60))
    except urllib.error.HTTPError as e:
        print("firestore HTTP", e.code, e.read()[:200])
        return None


def cdn(path):
    q = urllib.request.Request(BASE + path, headers={"Accept-Encoding": "identity"})
    try:
        r = urllib.request.urlopen(q, timeout=30)
        return r.read() if r.status == 200 else None
    except Exception as e:
        print("cdn miss", path, e)
        return None


os.makedirs("work/cat/k", exist_ok=True)
os.makedirs("work/cat/e", exist_ok=True)

idx = cdn("/cat/index.json")
if not idx:
    print("no index.json - refusing to deploy (would wipe /cat/)")
    sys.exit(1)
open("work/cat/index.json", "wb").write(idx)
titles = json.loads(idx).get("titles", [])
ids = [t["id"] for t in titles if t.get("id")]
print("titles", len(ids))

kept = 0
for tid in ids:
    k = cdn("/cat/k/%s.json" % tid)
    if k:
        open("work/cat/k/%s.json" % tid, "wb").write(k)
        kept += 1
print("keys kept", kept)
# بعض الأعمال لسه من غير ملف مفتاح ثابت (متحوّلة/مش متولدة). بنحتفظ باللي موجود بس،
# وبنسجّل الناقص عشان يبان في اللوج.
if kept < len(ids):
    print("note: %d of %d titles have a static key file; the rest rely on Firestore" % (kept, len(ids)))

made = 0
for tid in ids:
    eps, pt = [], None
    while True:
        u = "titles/%s/episodes?pageSize=500" % tid + (("&pageToken=" + pt) if pt else "")
        r = fs(u)
        if not r:
            break
        for e in r.get("documents", []):
            eid = e["name"].rsplit("/", 1)[-1]
            ef = e.get("fields", {})
            if "_c" in ef:
                eps.append({"id": eid, "_c": ef["_c"].get("stringValue", "")})
        pt = r.get("nextPageToken")
        if not pt:
            break
    if eps:
        open("work/cat/e/%s.json" % tid, "w").write(json.dumps({"v": 1, "eps": eps}, separators=(",", ":")))
        made += 1
print("episode files", made, "of", len(ids))

# /cat/app.json = نسخة ثابتة من config/app بنفس القيم (الموقع وصفحات QR بتقرا منها)
cfgdoc = fs("config/app")
if cfgdoc:
    def plain(v):
        if "stringValue" in v: return v["stringValue"]
        if "integerValue" in v: return int(v["integerValue"])
        if "booleanValue" in v: return v["booleanValue"]
        if "timestampValue" in v: return v["timestampValue"]
        if "arrayValue" in v: return [plain(x) for x in (v["arrayValue"].get("values") or [])]
        if "mapValue" in v: return {k: plain(x) for k, x in (v["mapValue"].get("fields") or {}).items()}
        return None
    cfg = {k: plain(v) for k, v in (cfgdoc.get("fields") or {}).items()}
    open("work/cat/app.json", "w").write(json.dumps({"cfg": cfg}, separators=(",", ":"), ensure_ascii=False))
    print("app.json latestCode=%s minCode=%s sha=%s" % (cfg.get("latestCode"), cfg.get("minCode"), str(cfg.get("apkSha256"))[:12]))
else:
    print("no config/app read - keeping the deployed app.json as is")
    sys.exit(1)

subprocess.check_call([sys.executable, "tools/catalog_deploy.py"])
