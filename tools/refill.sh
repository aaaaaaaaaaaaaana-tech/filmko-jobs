#!/usr/bin/env bash
# refill.sh - keep the pipeline at the user's limit of 6 films (doubled from 3 at 16:14) in flight: when fewer than 6 films are between "started" and
# "published", start the akwam auto guard for the missing number (the guard itself still caps at 3 and respects its switch).
# Counts films as the union of det-* releases, v-* releases younger than 2 h (waiting to publish), running fetch and running publish-ext runs.
# Uses only this repo's own token (a handful of calls per pass). DRY=1 prints only.
set -u
REPO="${REPO:?}"; CAPF=3
[ -s /tmp/accts.txt ] || echo "$REPO|${GH_TOKEN:-}" > /tmp/accts.txt
NACC=$(grep -c . /tmp/accts.txt); CAPF=$((CAPF * NACC))   # the in-flight limit grows with the number of live accounts (Adel: every runner works)
ids="$( while IFS='|' read -r R T; do
          GH_TOKEN="$T" gh release list -R "$R" -L 100 --json tagName,createdAt -q '.[]|select(.tagName|test("^(det|v)-"))|select(.tagName|startswith("det-") or (.createdAt > "'"$(date -u -d '-120 min' +%Y-%m-%dT%H:%M:%SZ)"'"))|.tagName' 2>/dev/null | sed -E 's/^(det|v)-//'
          GH_TOKEN="$T" gh run list -R "$R" -w fetch.yml -L 40 --json status,displayTitle -q '.[]|select(.status!="completed")|.displayTitle' 2>/dev/null | awk '{print $2}'
          GH_TOKEN="$T" gh run list -R "$R" -w publish_ext.yml -L 40 --json status,displayTitle -q '.[]|select(.status!="completed")|.displayTitle' 2>/dev/null | awk '{print $2}'
        done < /tmp/accts.txt | sed -E 's/s[0-9]+e[0-9]+$//' | grep -E '^ak[0-9a-f]+$' | sort -u)"
n="$(printf '%s\n' "$ids" | grep -c . || true)"
echo "films in flight: $n ($(printf '%s' "$ids" | tr '\n' ' '))"
[ "$n" -ge "$CAPF" ] && { echo "full"; exit 0; }
# guard protection: a deep queue delays every guard's scheduled run (measured 2026-12-05: fetch fan-out held 40 runs queued,
# ext_rescue */10 fired only every ~50 min). Hold new films while the queue is deep so guards get runners.
q="$(gh run list -R "$REPO" -s queued -L 100 --json databaseId 2>/dev/null | jq 'length')"
[ "${q:-0}" -ge 10 ] && { echo "queue deep ($q queued): hold new films"; exit 0; }
run="$(gh run list -R "$REPO" -w akwam.yml -L 10 --json status,displayTitle,startedAt,createdAt 2>/dev/null)"
busy="$(printf '%s' "$run" | jq '[.[]|select(.status!="completed")]|length')"
[ "${busy:-0}" -gt 0 ] && { echo "akwam run already active: wait"; exit 0; }
last="$(printf '%s' "$run" | jq -r '[.[]|select(.displayTitle=="akwam auto")|.createdAt]|max // empty')"
if [ -n "$last" ]; then age=$(( $(date +%s) - $(date -d "$last" +%s) )); [ "$age" -lt 600 ] && { echo "last akwam auto ${age}s ago (<600): wait"; exit 0; }; fi
need=$((CAPF - n)); echo "refill: akwam auto max=$need"
[ "${DRY:-0}" = 1 ] && exit 0
gh workflow run akwam.yml -R "$REPO" -f mode=auto -f max="$need" && echo dispatched
