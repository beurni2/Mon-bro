#!/bin/bash
# Gate A, web lane: what Studio and the site answer on `dev` to a visitor with no session.
# usage: dev-probe.sh <apps/studio dir>   (reads Studio's page routes from its app folder)
set -u
STUDIO=https://monbro-studio-dev.fly.dev
SITE=https://monbro-site-dev.fly.dev
APP="$1/app"
echo "# Studio: every page route, asked with no session (expected: 303 to /connexion; /connexion itself 200)"
fail=0; n=0
while read -r route; do
  path="${route:-/}"
  path=$(echo "$path" | sed -E 's#\[[^]]+\]#gate_a_probe#g')
  out=$(curl -s -o /dev/null -w "%{http_code} %{redirect_url}" "$STUDIO$path")
  n=$((n+1))
  if [ "$path" = "/connexion" ]; then want="200 "; else want="303 $STUDIO/connexion"; fi
  if [ "$out" = "$want" ]; then mark=ok; else mark=UNEXPECTED; fail=$((fail+1)); fi
  printf "%-48s %s  %s\n" "$path" "$out" "$mark"
done < <(find "$APP" -name page.tsx | sed "s#^$APP##; s#/page.tsx\$##; s#/([^)]*)##g" | sort)
echo "Studio: $n routes, $fail unexpected"
echo
echo "# Studio's headers on /connexion"
curl -s -D - -o /dev/null "$STUDIO/connexion" | grep -iE "^(content-security-policy|strict-transport-security|x-robots-tag|cache-control|referrer-policy|x-content-type-options|x-frame-options|permissions-policy):" | sed -E "s/'nonce-[^']+'/'nonce-…'/g"
echo
echo "# The site: W03 for the three seeded storefronts, an unknown id and a malformed one"
for id in bq_seed_bQj8SXu-uMWF1zq7uLxaiA bq_seed_3SadsRe1AXN6iKqYuXyp-w bq_seed_K8zf2m73aMCZtUf4UqSwtQ bq_gate_a_unknown_0000000000 '%3Cnot-an-id%3E'; do
  printf "/boutique/%-40s %s\n" "$id" "$(curl -s -o /dev/null -w "%{http_code}" "$SITE/boutique/$id")"
done
# Set aside what changes per request or per address typed: the CSP nonce (in attributes and in the React payload) and the requested path itself.
strip() { sed -E "s/nonce=\"[^\"]+\"/nonce=\"…\"/g; s/'nonce-[^']+'/'nonce-…'/g; s/(\\\\\"nonce\\\\\":\\\\\")[^\\\\]+/\\1…/g; s/$1/PATH/g" ; }
a=$(curl -s "$SITE/boutique/bq_gate_a_unknown_0000000000" | strip 'bq_gate_a_unknown_0000000000' | sha256sum | cut -c1-16)
b=$(curl -s "$SITE/boutique/bq_gate_a_unknown_1111111111" | strip 'bq_gate_a_unknown_1111111111' | sha256sum | cut -c1-16)
c=$(curl -s "$SITE/boutique/%3Cnot-an-id%3E" | strip '%3Cnot-an-id%3E' | sha256sum | cut -c1-16)
echo "404 bodies' sha256, the nonce and the typed id set aside: unknown id $a, another unknown id $b, a malformed id $c"
echo
echo "# What a storefront's HTML must not hold (T9): ids of zones, localities, categories, merchants, other branches, accounts"
for id in bq_seed_bQj8SXu-uMWF1zq7uLxaiA bq_seed_3SadsRe1AXN6iKqYuXyp-w bq_seed_K8zf2m73aMCZtUf4UqSwtQ; do
  hits=$(curl -s "$SITE/boutique/$id" | grep -oE "\b(zone|loc|cat|mer|usr|acc|br)_[A-Za-z0-9_-]+" | sort -u | tr '\n' ' ')
  printf "/boutique/%s: %s\n" "$id" "${hits:-none}"
done
echo
echo "# The site's headers on a storefront"
curl -s -D - -o /dev/null "$SITE/boutique/bq_seed_bQj8SXu-uMWF1zq7uLxaiA" | grep -iE "^(content-security-policy|strict-transport-security|cache-control|referrer-policy|x-content-type-options):" | sed -E "s/'nonce-[^']+'/'nonce-…'/g"
