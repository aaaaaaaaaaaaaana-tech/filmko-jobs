import json,os,sys,time,gzip,hashlib,urllib.request
exec(open("tools/hosting_redirect.py").read().split("v=api(")[0].replace('dest=os.environ["DEST"]',''))
files={}; blobs={}
for root,_,fs_ in os.walk("work/cat"):
    for f in fs_:
        p=os.path.join(root,f); rel="/cat/"+os.path.relpath(p,"work/cat")
        gz=gzip.compress(open(p,"rb").read(),9); h=hashlib.sha256(gz).hexdigest(); files[rel]=h; blobs[h]=gz
if not files: print("nothing to deploy"); sys.exit(0)
v=api("GET",f"sites/{site}/releases?pageSize=1")["releases"][0]["version"]
op=api("POST",f"projects/-/sites/{site}/versions:clone",{"sourceVersion":v["name"],"finalize":False})
for _ in range(30):
    if op.get("done"): break
    time.sleep(3); op=api("GET",op["name"])
nv=op["response"]["name"]
cfg=v.get("config") or {}
# كل ملفات الفهرس تتجدد كل 60 ثانية: كانت index.json و/cat/e/ بترجع max-age=3600، والتطبيق بيجيبها من غير
# cache-buster، فالعمل الجديد كان ممكن يتأخر ساعة قبل ما المستخدم يشوفه.
_CAT_GLOBS=("/cat/app.json","/cat/index.json","/cat/e/**","/cat/k/**","/cat/m/**")
hd=[h for h in (cfg.get("headers") or []) if h.get("glob") not in _CAT_GLOBS]
for _g in _CAT_GLOBS:
    hd.append({"glob":_g,"headers":{"Cache-Control":"public, max-age=60, must-revalidate"}})
cfg["headers"]=hd
api("PATCH",f"{nv}?updateMask=config",{"config":cfg})
pf=api("POST",nv+":populateFiles",{"files":files}); url=pf.get("uploadUrl")
for h in pf.get("uploadRequiredHashes") or []:
    rq=urllib.request.Request(f"{url}/{h}",data=blobs[h],method="POST",headers={"Authorization":"Bearer "+tok,"Content-Type":"application/octet-stream"}); urllib.request.urlopen(rq,timeout=120)
api("PATCH",f"{nv}?updateMask=status",{"status":"FINALIZED"})
print("released",api("POST",f"sites/{site}/releases?versionName={nv}",{}).get("name"),"files",len(files),"bytes",sum(len(b) for b in blobs.values()))
