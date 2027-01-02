// Studio's copy for the pages of reports (S04, S05): the browser's sentences every page downloads (./strings.ts), and
// those of a reported request (F46) and of a shop's own details reported (ADR-092), strings/studio.details.json, which
// the other pages don't download.
import strings from "../strings/studio.json";
import own from "../strings/studio.details.json";
import { read, type KeyOf, type StringKey as Shared } from "./strings.ts";

export type StringKey = Shared | KeyOf<typeof own>;

/** The template under `key`, with each `{name}` replaced by its value. */
export function t(key: StringKey, values: Readonly<Record<string, string | number>> = {}): string {
  return Object.hasOwn(own, key.split(".", 1)[0] ?? "")
    ? read(own, key as KeyOf<typeof own>, values)
    : read(strings, key as Shared, values);
}
