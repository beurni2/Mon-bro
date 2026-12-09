// S14's switches in words, for the list and its steps (./flow.tsx) and the history
// (./historique/page.tsx): a feature's name, a switch's state, a scope with its kind, and a
// switch's subject as F45 heads its preview ("Le Prix du Jour · Ouagadougou").
import type { LocalityListBody } from "../../../../src/api.ts";
import { t } from "../../../../src/strings.ts";
import type { FeatureKey, FeatureScope } from "../../../../src/switches.ts";

export const featureName = (key: FeatureKey) => t(`switches.feature.${key}`);

/** "Activé", "Désactivé", or "Aucun interrupteur à cette portée" before a switch's first version. */
export const stateWord = (enabled: boolean | "none") =>
  enabled === "none" ? t("switches.state.none") : t(enabled ? "switches.state.on" : "switches.state.off");

/** A scope in words: "Ouagadougou"; a zone with its locality when the geography is known
 * ("Pissy · Ouagadougou"); a branch with its zone ("Alimentation Wend · Pissy"). */
export function scopeWords(
  places: LocalityListBody | null,
  scope: FeatureScope,
  scopeId: string,
  name: string,
  zone?: { readonly name: string },
): string {
  if (scope === "branch" && zone !== undefined) return `${name} · ${zone.name}`;
  if (scope === "zone") {
    const locality = places?.items.find((item) => item.zones.some((z) => z.id === scopeId));
    return locality === undefined ? name : `${name} · ${locality.name}`;
  }
  return name;
}

/** A scope with its kind: "Zone · Pissy · Ouagadougou". */
export const scopeLine = (scope: FeatureScope, words: string) =>
  t("switches.scopeLine", { kind: t(`switches.scope.${scope}`), scope: words });

/** "Le Prix du Jour · Ouagadougou" (F45) for a locality; "Le Prix du Jour · Zone · Pissy ·
 * Ouagadougou" for a narrower scope. */
export const subject = (key: FeatureKey, scope: FeatureScope, words: string) =>
  t("switches.subject", { feature: featureName(key), scope: scope === "locality" ? words : scopeLine(scope, words) });
