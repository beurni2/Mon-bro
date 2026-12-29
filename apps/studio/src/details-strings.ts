// Studio's copy for the pages of reports (S04): the browser's sentences every page downloads (./strings.ts), and those
// of a shop's own details reported (ADR-092), strings/studio.details.json, which no other page downloads.
import strings from "../strings/studio.json";
import own from "../strings/studio.details.json";
import { read, type KeyOf, type StringKey as Shared } from "./strings.ts";

export type StringKey = Shared | KeyOf<typeof own>;

/** The template under `key`, with each `{name}` replaced by its value. */
export function t(key: StringKey, values: Readonly<Record<string, string | number>> = {}): string {
  return key.startsWith("details.")
    ? read(own, key as KeyOf<typeof own>, values)
    : read(strings, key as Shared, values);
}
