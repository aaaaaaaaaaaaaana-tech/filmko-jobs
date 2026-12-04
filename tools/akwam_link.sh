#!/usr/bin/env bash
# akwam_link.sh — محلّل رابط المصدر الوحيد لكل مسارات التنزيل.
#
# المصدر مابيديش رابط ملف: بيدي صفحات (صفحة العمل، صفحة تحميل، سيرفرات embed)، والرابط المباشر
# بيخلص بعد دقايق. والمصدر ممكن يغيّر شكل الصفحة أو الدومين في أي وقت. فالمحلّل هنا:
#   1) بيجرّب أنماط متعددة: لينكات مباشرة، صفحات تحميل جوه الصفحة، iframe/embed، دومينات بديلة.
#   2) الإعدادات كلها في tools/sources.json — تتعدل من غير نشر كود.
#   3) لو مفيش رابط: بيطبع تشخيص الصفحة (كود الرد، الحجم، العنوان، عدد الروابط) وبيفشل بسرعة،
#      مش بينزّل HTML ولا بيحرق قطعة.
#   4) لو احتاج fallback (دومين بديل أو نمط تاني) بيقول كده في AKWAM_SHAPE عشان يتسجل في السجل.
#
#   . tools/akwam_link.sh
#   akwam_get_video work/src.bin "${REFERER:-}" "$URL" ${SOURCES:+"$SOURCES"}

_al_here="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd)"
AKWAM_CFG="${AKWAM_CFG:-$_al_here/sources.json}"
AKWAM_UA="${AKWAM_UA:-filmko-fetch/1.0}"
AKWAM_SHAPE="${AKWAM_SHAPE:-}"

_al_cfg() { jq -r "$1 // empty" "$AKWAM_CFG" 2>/dev/null; }
AKWAM_REF_DEFAULT="${AKWAM_REF_DEFAULT:-$(_al_cfg .referer)}"
AKWAM_REF_DEFAULT="${AKWAM_REF_DEFAULT:-https://akwam.ss/}"
_al_domains() { _al_cfg '.domains[]?'; }
_al_hosts()   { _al_cfg '.media_hosts[]?'; }
_al_exts()    { local e; for e in $(_al_cfg '.media_exts[]?'); do printf '%s\n' "$e"; done | paste -sd'|' -; }
AKWAM_EXT_RE="$(_al_exts)"; AKWAM_EXT_RE="${AKWAM_EXT_RE:-mp4|mkv|m4v}"

akwam_is_page() {
  case "$1" in
    ''|*' '*) return 1 ;;
    *.mp4|*.mkv|*.m4v|*.webm|*.mp4\?*|*.mkv\?*|*.m4v\?*) return 1 ;;
    http*) return 0 ;;
  esac
  return 1
}

akwam_is_video() {
  local h
  [ -s "$1" ] || return 1
  h="$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$1" 2>/dev/null | head -n1 | tr -d '\r' || true)"
  case "$h" in ''|*[!0-9]*) return 1 ;; esac
  return 0
}

_al_fetch() { # $1 url  $2 referer
  curl -sSLk --max-time 60 -A "$AKWAM_UA" -e "${2:-$AKWAM_REF_DEFAULT}" -w '\n__HTTP__%{http_code}' "$1" 2>/dev/null || true
}

# _al_links <html> → روابط ميديا مرشحة: بتوع مضيفين الميديا الأول، وبعدين أي ملف بامتداد فيديو
_al_links() {
  local html="$1" h re
  re="https://[^\"'<> ]+\\.($AKWAM_EXT_RE)(\\?[^\"'<> ]*)?"
  for h in $(_al_hosts); do
    printf '%s' "$html" | grep -oE "https://[a-z0-9.-]*${h//./\\.}[^\"'<> ]*\\.($AKWAM_EXT_RE)(\\?[^\"'<> ]*)?" | head -3
  done
  printf '%s' "$html" | grep -oE "$re" | head -5
}

_al_title() { printf '%s' "$1" | grep -oiE '<title>[^<]*' | head -1 | sed 's/<title>//I'; }

# akwam_page_direct <page-url> [referer] → أول رابط مباشر (أو فراغ) + تشخيص على stderr
akwam_page_direct() {
  local page="$1" ref="${2:-$AKWAM_REF_DEFAULT}" body code n title subs sub d host alt k=0
  body="$(_al_fetch "$page" "$ref")"
  code="$(printf '%s' "$body" | sed -n 's/.*__HTTP__//p' | tail -1)"
  body="$(printf '%s' "$body" | sed 's/__HTTP__[0-9]*$//')"
  n="$(printf '%s' "$body" | wc -c | tr -d ' ')"; title="$(_al_title "$body")"

  d="$(_al_links "$body" | head -1)"
  [ -n "$d" ] && { printf '%s' "$d"; return 0; }

  # 2) صفحات التحميل جوه الصفحة
  subs="$(printf '%s' "$body" | grep -oE 'https://[^"'"'"'<> ]*/(download|watch|serie)/[^"'"'"'<> ]+' | sort -u | head -3)"
  for sub in $subs; do
    d="$(_al_links "$(_al_fetch "$sub" "$ref")" | head -1)"
    [ -n "$d" ] && { AKWAM_SHAPE="found on a download sub-page: $(printf '%s' "$sub" | cut -c1-60)"; printf '%s' "$d"; return 0; }
  done

  # 3) iframe / embed / سيرفرات
  subs="$(printf '%s' "$body" | grep -oE '<(iframe|embed|source)[^>]+(src|data-src)="[^"]+"' | grep -oE '"[^"]+"' | tr -d '"' | grep -E '^https?://' | sort -u | head -3)"
  for sub in $subs; do
    d="$(_al_links "$(_al_fetch "$sub" "$ref")" | head -1)"
    [ -n "$d" ] && { AKWAM_SHAPE="found inside an embed: $(printf '%s' "$sub" | cut -c1-60)"; printf '%s' "$d"; return 0; }
  done

  # 4) دومين بديل (المصدر بيغيّر الدومين) — نفس المسار على دومينات الإعدادات
  host="$(printf '%s' "$page" | sed -E 's#^https?://([^/]+).*#\1#')"
  for alt in $(_al_domains); do
    [ "$alt" = "$host" ] && continue
    k=$((k+1))
    sub="$(printf '%s' "$page" | sed -E "s#^https?://[^/]+#https://$alt#")"
    d="$(_al_links "$(_al_fetch "$sub" "$ref")" | head -1)"
    if [ -z "$d" ]; then
      for sub2 in $(printf '%s' "$(_al_fetch "$sub" "$ref")" | grep -oE "https://[^\"'<> ]*/download/[^\"'<> ]+" | sort -u | head -2); do
        d="$(_al_links "$(_al_fetch "$sub2" "$ref")" | head -1)"
        [ -n "$d" ] && break
      done
    fi
    [ -n "$d" ] && { AKWAM_SHAPE="domain moved: $host -> $alt"; printf '%s' "$d"; return 0; }
    [ "$k" -ge 3 ] && break
  done

  AKWAM_SHAPE="shape changed: no link (http=$code bytes=$n title=${title:0:60} subs=$(printf '%s' "$subs" | wc -l | tr -d ' '))"
  echo "akwam_link: no direct link from $(printf '%s' "$page" | cut -c1-90) — http=${code:-?} bytes=$n title=${title:0:60}" >&2
  echo "akwam_link: tried direct links, download sub-pages, embeds, and $(($k)) alternate domains" >&2
  return 0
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
