#!/usr/bin/env python3
"""حارس: أي عنوان في الفهرس مالوش /cat/k (ولا k لأي حلقة) بيتشال من الفهرس مؤقتًا.
السبب: العنوان اللي مالوش مفتاح بيفتح للمستخدم بمشغّل فاضي (مفيش مرايا ولا مفتاح) = عطل ظاهر.
بيتسجّل في hidden_no_k.json لإعادة النشر، ومش بيتمسح أي ملف تاني.
"""
import json, os, glob

CAT = "work/cat"
idx_p = f"{CAT}/index.json"
idx = json.load(open(idx_p))
have = {os.path.basename(p)[:-5] for p in glob.glob(f"{CAT}/k/*.json")}
titles = idx.get("titles", [])
keep, hidden = [], []
for t in titles:
    tid = t.get("id")
    if tid in have:
        keep.append(t); continue
    # مسلسل: لو أي حلقة عندها k نعتبره سليم (cat_km بيعمل fallback)
    eps = glob.glob(f"{CAT}/k/{tid}s*.json")
    if eps:
        keep.append(t); continue
    hidden.append(tid)
if hidden or (os.path.exists(f"{CAT}/hidden_no_k.json")):
    if not hidden:
        # مفيش عنوان مخفي دلوقتي: نفضّي القائمة عشان مايفضلش فيها اسم قديم اتصلّح
        json.dump({"hidden": [], "at": int(__import__("time").time() * 1000)}, open(f"{CAT}/hidden_no_k.json", "w"))
        print("guard_k: hidden_no_k cleared")
if hidden:
    idx["titles"] = keep
    slides = idx.get("slides") or []
    idx["slides"] = [s for s in slides if s not in hidden]
    idx["at"] = int(__import__("time").time() * 1000)
    json.dump(idx, open(idx_p, "w"), separators=(",", ":"))
    json.dump({"hidden": hidden, "at": idx["at"]}, open(f"{CAT}/hidden_no_k.json", "w"))
print(f"guard_k: titles={len(titles)} kept={len(keep)} hidden_no_k={len(hidden)} {hidden}")
