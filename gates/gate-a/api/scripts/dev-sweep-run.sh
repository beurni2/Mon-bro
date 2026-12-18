#!/usr/bin/env bash
# Scratch (Gate A evidence): asks dev each Stage 2 route without a session, read-only. Usage: run.sh plan.tsv out.tsv
set -euo pipefail
base=https://monbro-api-dev.fly.dev
printf 'operation\tmethod\tpath\tkind\tstatus\tcode\n' > "$2"
while IFS=$'\t' read -r id method path kind; do
  if [ "$method" = GET ]; then
    resp=$(curl -s -m 30 -A monbro-gate-a-sweep -w '\n%{http_code}' "$base$path")
  else
    resp=$(curl -s -m 30 -A monbro-gate-a-sweep -X "$method" -H 'content-type: application/json' --data '{}' -w '\n%{http_code}' "$base$path")
  fi
  status=$(printf '%s' "$resp" | tail -n1)
  body=$(printf '%s' "$resp" | sed '$d')
  code=$(printf '%s' "$body" | jq -r '.error.code? // .code? // empty' 2>/dev/null || true)
  [ -z "$code" ] && code="-"
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$id" "$method" "$path" "$kind" "$status" "$code" >> "$2"
  sleep 0.4
done < "$1"
