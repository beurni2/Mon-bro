// The buyer's choices in words: a list of zones in French ("Gounghin, Pissy et Patte d’Oie"), the
// line B01 / Invité de retour shows (handoff 2's F01: "Ouagadougou · Gounghin, Pissy et Patte
// d’Oie"), and the counts B03 shows (F11: "3 zones sélectionnées"; F13: "Ouagadougou · 3 zones").
import { tb } from "../copy/index.ts";
import type { GuestChoices } from "./guest.ts";

export function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return tb("prefs.listAnd", { list: names.slice(0, -1).join(", "), last: names.at(-1) ?? "" });
}

export const choicesLine = (choices: GuestChoices) =>
  tb("prefs.choicesLine", { city: choices.locality.name, zones: listOf(choices.zones.map((zone) => zone.name)) });

/** "1 zone sélectionnée", "3 zones sélectionnées"; nothing for none (F15 shows its own line). */
export const selectedLine = (count: number): string | null =>
  count === 0 ? null : count === 1 ? tb("prefs.zonesCountOne") : tb("prefs.zonesCount", { count });

export const summaryLine = (city: string, count: number) =>
  count === 1 ? tb("prefs.restoredSummaryOne", { city }) : tb("prefs.restoredSummary", { city, count });
