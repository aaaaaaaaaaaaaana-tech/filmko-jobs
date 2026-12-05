#!/usr/bin/env bash
# نشر إصدار التطبيق بأمر واحد — من غير أي خطوة يدوية.
#
#   tools/app_release_one.sh <ref> <versionCode> <versionName> <notesAr> [notesAdminAr]
#
# بيعمل بالترتيب:
#   1) app publish (publish=true)  -> يبني الـAPK، يتحقق من التوقيع، يرفع للمرايا (GitHub + HuggingFace)
#   2) يقرا sha256 والحجم من لوج البناء (قياس فعلي، مش من الكود)
#   3) app release                 -> يكتب config/app في فايرستور + tools/app_cfg.json + tools/release_cfg.json
#   4) يتحقق: /cat/app.json + الأسطح الأربعة (webapp / worker / HF / mirror) بنفس الـsha
#   5) يطبع تقرير أرقام، ويفشل لو أي سطح مش مطابق
#
# مثال:
#   tools/app_release_one.sh wip-app-static-cat 152 2.8.67 "تحديث مهم"
#
# ملاحظة: لازم GH_TOKEN في البيئة (توكن بصلاحية Actions على المستودع).
set -euo pipefail

REPO="${REPO:-aaaaaaaaaaaaaana-tech/filmko-jobs}"
REF="${1:?ref}"; VC="${2:?versionCode}"; VN="${3:?versionName}"; NOTES="${4:?notesAr}"
NOTES_ADMIN="${5:-}"
MIRROR_URL="https://github.com/mostafaahmed-gif/filmko-mirror/releases/download/app-latest/filmko.apk"
WEB_URL="https://filmko-main.web.app/filmko.apk"
WORKER_URL="https://filmko-cron.maser0000000.workers.dev/app.apk"
HF_URL="https://huggingface.co/datasets/maser0000000/filmko-storage/resolve/main/filmko.apk"
CERT="59b4ce7c7b5c230472888e229ec6eaf92e1a5ef60e6156b3a70d83458bdff117"

say() { printf '%s\n' "$*"; }

# ---------- 1) build + publish ----------
say "== app publish (ref=$REF)"
gh workflow run "app publish" -R "$REPO" -f ref="$REF" -f publish=true
sleep 8
RUN=$(gh run list -R "$REPO" -w "app publish" -L 1 --json databaseId --jq '.[0].databaseId')
say "run=$RUN  (gh run view $RUN -R $REPO --log)"
gh run watch "$RUN" -R "$REPO" --exit-status >/dev/null || { say "BUILD FAILED — راجع اللوج"; exit 1; }

# ---------- 2) measure the built apk ----------
LOG=$(gh run view "$RUN" -R "$REPO" --log)
SHA=$(printf '%s' "$LOG" | grep -oE 'sha256=[0-9a-f]{64}' | tail -1 | cut -d= -f2)
SIZE=$(printf '%s' "$LOG" | grep -oE 'size=[0-9]+' | tail -1 | cut -d= -f2)
[ -n "${SHA:-}" ] && [ -n "${SIZE:-}" ] || { say "مش لاقي sha/size في اللوج"; exit 1; }
say "built sha=$SHA size=$SIZE"

# ---------- 3) write the release config ----------
say "== app release (latestCode=$VC minCode=$VC)"
gh workflow run "app release" -R "$REPO" \
  -f latestCode="$VC" -f latestName="$VN" -f minCode="$VC" \
  -f apkUrl="$MIRROR_URL" -f apkSha256="$SHA" -f apkSize="$SIZE" -f certSha256="$CERT" \
  -f notesAr="$NOTES" ${NOTES_ADMIN:+-f notesAdminAr="$NOTES_ADMIN"}
sleep 8
RREL=$(gh run list -R "$REPO" -w "app release" -L 1 --json databaseId --jq '.[0].databaseId')
gh run watch "$RREL" -R "$REPO" --exit-status >/dev/null || { say "RELEASE CONFIG FAILED — راجع اللوج"; exit 1; }

# ---------- 4) verify every surface ----------
say "== verify"
ok=1
chk() { # name url
  local got sz
  got=$(curl -sSL --max-time 180 "$2" | tee /tmp/_apk | sha256sum | cut -d' ' -f1)
  sz=$(stat -c%s /tmp/_apk)
  if [ "$got" = "$SHA" ]; then say "  $1: OK $sz / $got"; else say "  $1: MISMATCH $sz / $got"; ok=0; fi
}
chk mirror "$MIRROR_URL"
chk webapp "$WEB_URL"
chk worker "$WORKER_URL"
chk hf     "$HF_URL"
CFG=$(curl -sS --max-time 30 "https://filmko-main.web.app/cat/app.json")
say "  /cat/app.json: $(printf '%s' "$CFG" | python3 -c 'import json,sys;c=json.load(sys.stdin)["cfg"];print(c["latestCode"],c["latestName"],c["minCode"],c["apkSize"],c["apkSha256"][:16])')"

[ "$ok" = 1 ] || { say "FAILED: سطح واحد أو أكتر مش على $SHA"; exit 1; }
say "DONE $VN ($VC) sha=$SHA size=$SIZE"
