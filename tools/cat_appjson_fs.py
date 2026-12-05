import json, os, sys, base64, subprocess, time, urllib.request, urllib.parse
sa = json.loads(os.environ["FIREBASE_SA"])
proj = os.environ.get("PJS_PROJECT") or sa.get("project_id") or "filmko-main"
def b(x): return base64.urlsafe_b64encode(x).rstrip(b"=")
now = int(time.time()); h = b(b'{"alg":"RS256","typ":"JWT"}')
p = b(json.dumps({"iss": sa["client_email"], "scope": "https://www.googleapis.com/auth/datastore",
                  "aud": "https://oauth2.googleapis.com/token", "iat": now, "exp": now + 3600}).encode())
open("/tmp/k.pem", "w").write(sa["private_key"])
sig = b(subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", "/tmp/k.pem"], input=h + b"." + p)); os.remove("/tmp/k.pem")
tok = json.load(urllib.request.urlopen(urllib.request.Request("https://oauth2.googleapis.com/token",
    urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                            "assertion": (h + b"." + p + b"." + sig).decode()}).encode())))["access_token"]
def plain(v):
    if "stringValue" in v: return v["stringValue"]
    if "integerValue" in v: return int(v["integerValue"])
    if "booleanValue" in v: return v["booleanValue"]
    if "timestampValue" in v: return v["timestampValue"]
    if "arrayValue" in v: return [plain(x) for x in (v["arrayValue"].get("values") or [])]
    if "mapValue" in v: return {k: plain(x) for k, x in (v["mapValue"].get("fields") or {}).items()}
    return None
os.makedirs("work/cat", exist_ok=True)
# المصدر الأول: tools/app_cfg.json في الريبو (مش بيتأثر بكوتا Firestore). Firestore احتياطي.
cfg = None
try:
    cfg = json.load(open("tools/app_cfg.json")).get("cfg")
    if cfg: print("app_cfg.json: latestCode=%s minCode=%s" % (cfg.get("latestCode"), cfg.get("minCode")))
except Exception as e:
    print("no tools/app_cfg.json:", str(e)[:60])
try:
    u = "https://firestore.googleapis.com/v1/projects/%s/databases/(default)/documents/config/app" % proj
    r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"Authorization": "Bearer " + tok}), timeout=30))
    if not cfg:
        cfg = {k: plain(v) for k, v in (r.get("fields") or {}).items()}
    print("config/app read: latestCode=%s minCode=%s" % (cfg.get("latestCode"), cfg.get("minCode")))
except Exception as e:
    print("config/app read failed:", type(e).__name__, str(e)[:120])
if not cfg:
    try:
        r = urllib.request.urlopen(urllib.request.Request("https://filmko-main.web.app/cat/app.json",
                                                          headers={"Accept-Encoding": "identity"}), timeout=30)
        open("work/cat/app.json", "wb").write(r.read())
        print("kept the live app.json as is")
    except Exception as e:
        print("could not keep app.json either:", str(e)[:80]); sys.exit(1)
    sys.exit(0)
open("work/cat/app.json", "w").write(json.dumps({"cfg": cfg}, separators=(",", ":"), ensure_ascii=False))
print("wrote work/cat/app.json", cfg.get("latestCode"), cfg.get("minCode"), str(cfg.get("apkSha256"))[:12])
