import json,os,sys,time
exec(open("tools/hosting_redirect.py").read().split("v=api(")[0].replace('dest=os.environ["DEST"]',''))
v=api("GET",f"sites/{site}/releases?pageSize=1")["releases"][0]["version"]
cfg=v.get("config") or {}
hd=[h for h in (cfg.get("headers") or []) if h.get("glob")!="/p/**"]
hd.append({"glob":"/p/**","headers":{"Cache-Control":"public, max-age=604800, stale-while-revalidate=86400"}})
cfg["headers"]=hd
print("headers:",json.dumps(hd)[:300])
op=api("POST",f"projects/-/sites/{site}/versions:clone",{"sourceVersion":v["name"],"finalize":False})
for _ in range(30):
    if op.get("done"): break
    time.sleep(3); op=api("GET",op["name"])
nv=op["response"]["name"]
api("PATCH",f"{nv}?updateMask=config",{"config":cfg})
api("PATCH",f"{nv}?updateMask=status",{"status":"FINALIZED"})
print("released",api("POST",f"sites/{site}/releases?versionName={nv}",{}).get("name"))
