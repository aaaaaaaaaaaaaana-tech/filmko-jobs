import json,os,base64,urllib.request,sys
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
KEY=base64.b64decode(os.environ["SEAL_KEY"])
assert len(KEY)==32, "SEAL_KEY not 32 bytes"
def fetch(u):
    return urllib.request.urlopen(urllib.request.Request(u,headers={"Accept-Encoding":"identity"}),timeout=30).read()
def open_doc(doc_id,payload):
    ver,kid,b64=payload.split(".",2)
    raw=base64.urlsafe_b64decode(b64+"="*(-len(b64)%4))
    return json.loads(AESGCM(KEY).decrypt(raw[:12],raw[12:],doc_id.encode()))
idx=json.loads(fetch("https://filmko-main.web.app/cat/index.json"))
ts=idx.get("titles") or []
ok=0;names=[]
for t in ts:
    d=t.get("d") or {}
    c=d.get("_c") if isinstance(d,dict) else None
    if not c: continue
    try:
        m=open_doc(t["id"],c); ok+=1
        if len(names)<3: names.append(m.get("name",""))
        print("TITLE", t["id"], "|", m.get("name",""), "|", m.get("type",""), "|", m.get("section",""), "|", (m.get("year","") or ""))
    except Exception as e:
        print("decode fail",t["id"],type(e).__name__)
print("INDEX titles",len(ts),"decoded",ok,"sample",names)
ep_ok=0
for t in ts[:40]:
    try:
        j=json.loads(fetch("https://filmko-main.web.app/cat/e/%s.json"%t["id"]))
    except Exception:
        continue
    eps=j.get("eps") or []
    good=0
    for e in eps:
        if not e.get("_c"): good+=1; continue   # plaintext entries (cat_episodes_add.mjs) need no key
        try:
            open_doc(e["id"],e["_c"]); good+=1
        except Exception: pass
    ep_ok+=1
    print("EP",t["id"],"entries",len(eps),"decoded",good)
print("episode files found",ep_ok)
