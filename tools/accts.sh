#!/usr/bin/env bash
# accts.sh - write /tmp/accts.txt: "owner/filmko-pipeline|token" for the main repo and every replica that has fetch.yml.
# env: GH_TOKEN (main repo owner PAT), REPO (main repo), GH_RD1, GH_RD2, GH_EXTRA (newline list of tokens). Tokens are never printed.
set -u
: > /tmp/accts.txt
echo "$REPO|$GH_TOKEN" >> /tmp/accts.txt
add() { t="${1:-}"; [ -n "$t" ] || return 0; o=$(GH_TOKEN="$t" gh api user -q .login 2>/dev/null) || return 0
  r="$o/filmko-pipeline"; [ "${r,,}" = "${REPO,,}" ] && return 0
  GH_TOKEN="$t" gh api "repos/$r/contents/.github/workflows/fetch.yml" -q .sha >/dev/null 2>&1 || return 0
  grep -qiF "$r|" /tmp/accts.txt || echo "$r|$t" >> /tmp/accts.txt; }
add "${GH_RD1:-}"; add "${GH_RD2:-}"
while read -r t; do add "$t"; done <<< "${GH_EXTRA:-}"
echo "accts: $(wc -l < /tmp/accts.txt)"
