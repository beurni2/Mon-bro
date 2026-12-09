// The buyer's choices in words: a list of zones in French ("Gounghin, Pissy et Patte d’Oie"), the
// line B01 / Invité de retour shows (handoff 2's F01: "Ouagadougou · Gounghin, Pissy et Patte
// d’Oie"), the counts B03 shows (F11: "3 zones sélectionnées"; F13: "Ouagadougou · 3 zones"), and
// what Mes préférences says before leaving with changes (F17: "Tu as ajouté Ouaga 2000 à tes zones
// habituelles.").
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
  const names = (zones: readonly Place[]) => listOf(zones.map((zone) => zone.name));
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
    : tb("settings.archived", { zones: listOf(zones.map((zone) => zone.name)) });
