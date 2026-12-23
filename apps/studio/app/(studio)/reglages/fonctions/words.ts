// S14's switches in words, for the list and its steps (./flow.tsx) and the history
// (./historique/page.tsx): a feature's name, a switch's state, a scope with its kind, and a
// switch's subject as F45 heads its preview ("Le Prix du Jour · Ouagadougou").
import type { LocalityListBody } from "../../../../src/api.ts";
import { t } from "../../../../src/strings.ts";
import { isAi, isWidest, type FeatureKey, type FeatureScope } from "../../../../src/switches.ts";

export const featureName = (key: FeatureKey) => t(`switches.feature.${key}`);

/** "Activé", "Désactivé", or before a switch's first version "Aucun interrupteur à cette portée";
 * for an AI workflow, off until a switch turns it on, "Désactivé · aucun interrupteur". */
export const stateWord = (enabled: boolean | "none", key?: FeatureKey) => {
  if (enabled !== "none") return t(enabled ? "switches.state.on" : "switches.state.off");
  return key !== undefined && isAi(key) ? t("switches.ai.offNone") : t("switches.state.none");
};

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

/** "Le Prix du Jour · Ouagadougou" (F45) for a locality, "Transcription vocale · Mon Bro" for an AI
 * workflow; "Le Prix du Jour · Zone · Pissy · Ouagadougou" for a narrower scope. */
export const subject = (key: FeatureKey, scope: FeatureScope, words: string) =>
  t("switches.subject", { feature: featureName(key), scope: isWidest(scope) ? words : scopeLine(scope, words) });
