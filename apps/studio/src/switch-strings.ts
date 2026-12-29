// Studio's copy for the pages of its switches (Réglages, « Fonctions »): the browser's sentences every page downloads
// (./strings.ts), and those pages' own, strings/studio.switches.json, which no other page downloads.
import strings from "../strings/studio.json";
import own from "../strings/studio.switches.json";
import { read, type KeyOf, type StringKey } from "./strings.ts";

/** The template under `key`, with each `{name}` replaced by its value. */
export function t(key: StringKey | KeyOf<typeof own>, values: Readonly<Record<string, string | number>> = {}): string {
  return key.startsWith("switches.")
    ? read(own, key as KeyOf<typeof own>, values)
    : read(strings, key as StringKey, values);
}
