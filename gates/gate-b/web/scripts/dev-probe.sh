#!/bin/bash
# Gate B, web lane: what Studio answers on `dev` to a visitor with no session. It signs in to nothing and writes nothing.
# usage: dev-probe.sh <apps/studio dir>   (reads Studio's page routes from its app folder)
set -u
export STUDIO=https://monbro-studio-dev.fly.dev
APP="$1/app"
echo "# Studio: every page route, asked with no session (expected: 303 to /connexion; /connexion itself 200)"
ask() {
  path="${1:-/}"
  out=$(curl -s -m 20 -o /dev/null -w "%{http_code} %{redirect_url}" "$STUDIO$path")
  if [ "$path" = "/connexion" ]; then want="200 "; else want="303 $STUDIO/connexion"; fi
  if [ "$out" = "$want" ]; then mark=ok; else mark=UNEXPECTED; fi
  printf "%-62s %s  %s\n" "$path" "$out" "$mark"
}
export -f ask
all=$(find "$APP" -name page.tsx | sed "s#^$APP##; s#/page.tsx\$##; s#/([^)]*)##g" | sed -E 's#\[[^]]+\]#gate_b_probe#g' | sort -u |
  sed 's#^$#/#' | xargs -P 4 -I{} bash -c 'ask "$1"' _ {} | sort)
echo "$all"
echo "Studio: $(echo "$all" | wc -l) routes, $(echo "$all" | grep -c UNEXPECTED) unexpected"
echo
echo "# Studio's headers on /connexion"
curl -s -m 20 -D - -o /dev/null "$STUDIO/connexion" | grep -iE "^(content-security-policy|strict-transport-security|x-robots-tag|cache-control|referrer-policy|x-content-type-options|x-frame-options|permissions-policy):" | sed -E "s/'nonce-[^']+'/'nonce-…'/g"
