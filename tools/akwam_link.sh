#!/usr/bin/env bash
# akwam_link.sh — المصدر الوحيد لحلّ رابط أكوام وقت التنزيل.
#
# أكوام مابيديش رابط ملف: بيدي صفحة (/download/... أو صفحة العمل)، وجوّاها رابط dl365s
# بيخلص بعد دقايق. يعني أي runner بياخد الرابط اللي شافه الحارس بدري بينزّل HTML.
# فكل مسار تنزيل بيستدعي الدوال دي عشان يجيب رابطه الطازج بنفسه، ويتأكد إن اللي نزل
# فيديو فعلاً (ffprobe) قبل ما يشفّر أو يقطع.
#
# الاستخدام:
#   . tools/akwam_link.sh
#   akwam_get_video work/src.bin "${REFERER:-}" "$URL" ${SOURCES:+"$SOURCES"}
#   → 0 لو نزّل فيديو صالح، غير كده فشل (ومعاه رسالة على stderr)

AKWAM_UA="${AKWAM_UA:-filmko-fetch/1.0}"
AKWAM_REF_DEFAULT="${AKWAM_REF_DEFAULT:-https://akwam.ss/}"

# akwam_is_page <url> → 0 لو الرابط صفحة (مش ملف ميديا)
akwam_is_page() {
  case "$1" in
    ''|*' '*) return 1 ;;
    *.mp4|*.mkv|*.m4v|*.webm|*.mp4\?*|*.mkv\?*|*.m4v\?*) return 1 ;;
    http*) case "$1" in *akwam*) return 0 ;; esac ;;
  esac
  return 1
}

# akwam_is_video <file> → 0 لو فيه stream فيديو حقيقي
akwam_is_video() {
  local h
  [ -s "$1" ] || return 1
  h="$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$1" 2>/dev/null | head -n1 | tr -d '\r' || true)"
  case "$h" in ''|*[!0-9]*) return 1 ;; esac
  return 0
}

# akwam_page_direct <page-url> [referer] → يطبع رابط dl365s مباشر (أو فراغ)
# بيشتغل على صفحة /download/ وعلى صفحة العمل (بيدخل على صفحات التحميل اللي جواها).
akwam_page_direct() {
  local page="$1" ref="${2:-$AKWAM_REF_DEFAULT}" h d sub
  h="$(curl -sSLk --max-time 60 -A "$AKWAM_UA" -e "$ref" "$page" 2>/dev/null || true)"
  d="$(printf '%s' "$h" | grep -oE 'https://[a-z0-9.]*dl365s\.com/[^"'"'"'<> ]+\.(mp4|mkv|m4v)' | head -1)"
  if [ -z "$d" ]; then
    for sub in $(printf '%s' "$h" | grep -oE 'https://[a-z0-9.]*akwam[a-z0-9.]*/download/[^"'"'"'<> ]+' | sort -u | head -3); do
      d="$(curl -sSLk --max-time 60 -A "$AKWAM_UA" -e "$ref" "$sub" 2>/dev/null \
            | grep -oE 'https://[a-z0-9.]*dl365s\.com/[^"'"'"'<> ]+\.(mp4|mkv|m4v)' | head -1)"
      [ -n "$d" ] && break
    done
  fi
  printf '%s' "$d"
}

# akwam_get_video <out-file> <referer> <url>... → ينزّل أول فيديو صالح
akwam_get_video() {
  local out="$1" ref="$2"; shift 2
  local dir u d i
  dir="$(dirname "$out")"; mkdir -p "$dir"
  while IFS= read -r u; do
    [ -n "$u" ] || continue
    if akwam_is_page "$u"; then
      d="$(akwam_page_direct "$u" "${ref:-$AKWAM_REF_DEFAULT}")"
      if [ -z "$d" ]; then echo "akwam_link: no direct link on the page yet" >&2; continue; fi
      echo "akwam_link: fresh direct link $(printf '%s' "$d" | cut -c1-80)" >&2
      u="$d"
    fi
    for i in 1 2; do
      rm -f "$out"
      if [ "$i" = 1 ]; then
        aria2c -x16 -s16 -k1M -c --max-tries=5 --retry-wait=3 --timeout=30 --lowest-speed-limit=100K \
          --file-allocation=none --summary-interval=60 --check-certificate=true ${ref:+--referer="$ref"} \
          -d "$dir" -o "$(basename "$out")" "$u" >/dev/null 2>&1 || true
      else
        # مضيفين بيبعتوا سلسلة شهادات ناقصة (dl365s) — إعادة بمحاولة بدون تحقق
        aria2c -x16 -s16 -k1M -c --max-tries=5 --retry-wait=3 --timeout=30 --lowest-speed-limit=100K \
          --file-allocation=none --summary-interval=60 --check-certificate=false ${ref:+--referer="$ref"} \
          -d "$dir" -o "$(basename "$out")" "$u" >/dev/null 2>&1 || true
      fi
      if akwam_is_video "$out"; then return 0; fi
    done
    rm -f "$out"
    echo "akwam_link: not a playable video, next source" >&2
  done < <(printf '%s\n' "$@")
  return 1
}
