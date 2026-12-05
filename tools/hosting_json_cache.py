import json,os,sys,time
exec(open("tools/hosting_redirect.py").read().split("v=api(")[0].replace('dest=os.environ["DEST"]',''))
VAL="public, max-age=60, must-revalidate"
v=api("GET",f"sites/{site}/releases?pageSize=1")["releases"][0]["version"]
cfg=v.get("config") or {}
hd=[h for h in (cfg.get("headers") or []) if h.get("glob") not in ("/cat/app.json","/app.json")]
hd.append({"glob":"/cat/app.json","headers":{"Cache-Control":VAL}})
cfg["headers"]=hd
print("headers:",json.dumps(hd))
op=api("POST",f"projects/-/sites/{site}/versions:clone",{"sourceVersion":v["name"],"finalize":False})
for _ in range(30):
    if op.get("done"): break
    time.sleep(3); op=api("GET",op["name"])
nv=op["response"]["name"] if "response" in op else None
print("clone",nv,op.get("error"))
if not nv: sys.exit(1)
print("patch",api("PATCH",f"{nv}?updateMask=config",{"config":cfg}))
api("PATCH",f"{nv}?updateMask=status",{"status":"FINALIZED"})
print("released",api("POST",f"sites/{site}/releases?versionName={nv}",{}).get("name"))
