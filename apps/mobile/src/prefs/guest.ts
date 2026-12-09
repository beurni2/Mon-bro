// A guest's temporary choices (spec §2: "Guests browse and choose temporary zones"; T19): a city
// and its zones, by id and name, kept on the phone so they're offered back after sign-in (B03 /
// Choix d'invité restaurés) and named on the launch (B01 / Invité de retour). Nothing personal: no
// account and no number, so AsyncStorage, beside the cache. Saved with the API they came from, so
// choices from another API (another preview sharing Expo Go's store: SP1) are dropped, never
// offered; so is anything not of this shape.
//
// Slice 4's Moi, invité writes them (`saveGuestChoices`). They're offered once: on sign-in they're
// deleted when the account's profile is complete (its own zones win), and B03 takes them (reads
// and deletes them) as it opens when it isn't, so the next account on the phone never gets them.
import AsyncStorage from "@react-native-async-storage/async-storage";

import { API_URL } from "../session/api.ts";

export const GUEST_KEY = "mb.guest.v1";

export type Place = { id: string; name: string };
export type GuestChoices = { locality: Place; zones: Place[] };

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isPlace = (value: unknown): value is Place =>
  typeof value === "object" && value !== null && isText((value as Place).id) && isText((value as Place).name);

function parse(raw: string | null): GuestChoices | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { api, locality, zones } = value as { api?: unknown; locality?: unknown; zones?: unknown };
  if (api !== (API_URL ?? "") || !isPlace(locality)) return null;
  if (!Array.isArray(zones) || zones.length === 0 || !zones.every(isPlace)) return null;
  // Each zone once: the save sends them as a set (the contract's `zone_ids` are unique).
  const unique = zones.filter((zone, at) => zones.findIndex((one) => one.id === zone.id) === at);
  return { locality: { id: locality.id, name: locality.name }, zones: unique.map(({ id, name }) => ({ id, name })) };
}

/** The guest's choices kept on this phone, if any are this API's and of this shape. */
export async function readGuestChoices(): Promise<GuestChoices | null> {
  return parse(await AsyncStorage.getItem(GUEST_KEY).catch(() => null));
}

/** Keeps a guest's city and zones on the phone (Moi, invité: slice 4). */
export async function saveGuestChoices(choices: GuestChoices): Promise<void> {
  await AsyncStorage.setItem(GUEST_KEY, JSON.stringify({ api: API_URL ?? "", ...choices }));
}

export async function clearGuestChoices(): Promise<void> {
  await AsyncStorage.removeItem(GUEST_KEY).catch(() => undefined);
}

/** Reads the guest's choices and deletes them from the phone: they're offered once. */
export async function takeGuestChoices(): Promise<GuestChoices | null> {
  const choices = await readGuestChoices();
  await clearGuestChoices();
  return choices;
}
