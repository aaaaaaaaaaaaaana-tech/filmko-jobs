import json, os, sys, urllib.request, subprocess
BASE = "https://filmko-main.web.app"
def get(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={"Accept-Encoding": "identity"}), timeout=30)
        return r.read() if r.status == 200 else None
    except Exception:
        return None
os.makedirs("work/cat/k", exist_ok=True); os.makedirs("work/cat/e", exist_ok=True)
idx = get(BASE + "/cat/index.json")
if not idx:
    print("no index.json - refusing to deploy"); sys.exit(1)
open("work/cat/index.json", "wb").write(idx)
ids = [t["id"] for t in json.loads(idx).get("titles", []) if t.get("id")]
k = e = 0
for tid in ids:
    b = get(BASE + "/cat/k/%s.json" % tid)
    if b: open("work/cat/k/%s.json" % tid, "wb").write(b); k += 1
    b = get(BASE + "/cat/e/%s.json" % tid)
    if b: open("work/cat/e/%s.json" % tid, "wb").write(b); e += 1
print("titles", len(ids), "keys", k, "episode files", e)
cfg = {
    "latestCode": int(os.environ["LATEST_CODE"]), "latestName": os.environ["LATEST_NAME"],
    "minCode": int(os.environ["MIN_CODE"]), "apkUrl": os.environ["APK_URL"],
    "apkSha256": os.environ["APK_SHA"], "apkSize": int(os.environ["APK_SIZE"]),
    "certSha256": os.environ["CERT_SHA"], "notesAr": os.environ.get("NOTES_AR", ""),
    "apkUrls": [os.environ["APK_URL"]],
}
open("work/cat/app.json", "w").write(json.dumps({"cfg": cfg}, separators=(",", ":"), ensure_ascii=False))
print("app.json", cfg["latestCode"], cfg["minCode"], cfg["apkSha256"][:12], cfg["apkSize"])
subprocess.check_call([sys.executable, "tools/catalog_deploy.py"])
