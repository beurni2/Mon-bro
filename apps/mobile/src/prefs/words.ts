// The buyer's choices in words: a list of zones in French ("Gounghin, Pissy et Patte d’Oie"), the
// line B01 / Invité de retour shows (handoff 2's F01: "Ouagadougou · Gounghin, Pissy et Patte
// d’Oie"), the counts B03 shows (F11: "3 zones sélectionnées"; F13: "Ouagadougou · 3 zones"), and
// what Mes préférences says before leaving with changes (F17: "Tu as ajouté Ouaga 2000 à tes zones
// habituelles.").
import { tb } from "../copy/index.ts";
import { MOST_NAMED, zonesText } from "../daily/dayWords.ts";
import type { GuestChoices } from "./guest.ts";

export const choicesLine = (choices: GuestChoices) =>
  tb("prefs.choicesLine", { city: choices.locality.name, zones: zonesText(choices.zones.map((zone) => zone.name)) });

/** "1 zone sélectionnée", "3 zones sélectionnées"; null for none (the list says « Aucune zone sélectionnée »). */
export const selectedLine = (count: number): string | null =>
  count === 0 ? null : count === 1 ? tb("prefs.zonesCountOne") : tb("prefs.zonesCount", { count });

/** Zones on a card: « Gounghin · Pissy », and past four the first three and how many others. */
export const zonesLine = (names: readonly string[]): string =>
  names.length > MOST_NAMED ? zonesText(names) : names.join(" · ");

export const summaryLine = (city: string, count: number) =>
  count === 1 ? tb("prefs.restoredSummaryOne", { city }) : tb("prefs.restoredSummary", { city, count });

type Place = { id: string; name: string };
/** A profile's first name, city and zones: as saved, or as changed on the screen. */
export type Choices = { name: string; city: Place | null; zones: readonly Place[] };

/** One sentence per change, the first name first, then the city, the zones added, the zones
 * removed; nothing changed, none. A name differing only by its spaces is the same name. A guest's
 * zones are this phone's for now, not "habituelles" (`guest`). */
export function changeLines(saved: Choices, now: Choices, guest = false): string[] {
  const lines: string[] = [];
  if (now.name.trim() !== saved.name.trim()) lines.push(tb("settings.changedName"));
  if (now.city && now.city.id !== saved.city?.id) lines.push(tb("settings.changedCity", { city: now.city.name }));
  const added = now.zones.filter((zone) => !saved.zones.some((one) => one.id === zone.id));
  const removed = saved.zones.filter((zone) => !now.zones.some((one) => one.id === zone.id));
  const names = (zones: readonly Place[]) => zonesText(zones.map((zone) => zone.name));
  const [addedKey, removedKey] = guest
    ? (["settings.guestAddedZones", "settings.guestRemovedZones"] as const)
    : (["settings.addedZones", "settings.removedZones"] as const);
  if (added.length > 0) lines.push(tb(addedKey, { zones: names(added) }));
  if (removed.length > 0) lines.push(tb(removedKey, { zones: names(removed) }));
  return lines;
}

/** Zones Studio archived since they were chosen: "Patte d’Oie n’est plus proposée." */
export const archivedLine = (zones: readonly Place[]): string =>
  zones.length === 1
    ? tb("settings.archivedOne", { zone: zones[0]?.name ?? "" })
    : tb("settings.archived", { zones: zonesText(zones.map((zone) => zone.name)) });
