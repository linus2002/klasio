#!/usr/bin/env bash
# Smoke test: request pages as a given demo user and report status codes.
# Usage: scripts/smoke.sh <email|anon> <path> [<path> ...]
# Requires the dev server (BASE, default http://localhost:3456) and database.
set -u
export MSYS_NO_PATHCONV=1
BASE="${BASE:-http://localhost:3456}"
who="$1"; shift
cookie=""
if [ "$who" != "anon" ]; then
  token=$(npx tsx --env-file=.env scripts/dev-session.ts "$who")
  cookie="klasio_session=$token"
fi
fail=0
for p in "$@"; do
  out=$(mktemp)
  code=$(curl -s -o "$out" -w "%{http_code}" ${cookie:+-b "$cookie"} "$BASE$p")
  err=""
  if grep -q "Application error\|Unhandled Runtime Error\|__next_error__" "$out"; then err=" (error page)"; fi
  if [ "$code" -ge 500 ] || [ -n "$err" ]; then fail=1; fi
  echo "$code $p$err"
  rm -f "$out"
done
exit $fail
