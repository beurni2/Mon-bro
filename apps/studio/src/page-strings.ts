// Studio's whole copy, for the modules that run on Studio's server alone: the browser's (strings/studio.json,
// ./strings.ts; strings/studio.switches.json, ./switch-strings.ts; strings/studio.details.json, ./details-strings.ts)
// and the pages' own (strings/studio.pages.json). A page is written on the server, so most of its sentences reach the
// browser only with the page that shows them; the ones a form or a panel shows later stay in the browser's files, the
// first of which every page downloads. A component of the browser that asks for a page's own sentence fails to typecheck
// with ./strings.ts, and to build with this file.
import "server-only";

import details from "../strings/studio.details.json";
import pages from "../strings/studio.pages.json";
import browser from "../strings/studio.json";
import switches from "../strings/studio.switches.json";
import { read, type KeyOf } from "./strings.ts";

type Section = Readonly<Record<string, unknown>>;
const isSection = (value: unknown): value is Section => typeof value === "object" && value !== null;

/** Two files in one, section by section. A key held twice is a mistake: the two could come to say different things. */
export function both(one: Section, other: Section, at = ""): Section {
  const all: Record<string, unknown> = { ...one };
  for (const [key, value] of Object.entries(other)) {
    const held = all[key];
    if (held !== undefined && !(isSection(held) && isSection(value))) throw new Error(`${at}${key} is in both files`);
    all[key] = isSection(held) && isSection(value) ? both(held, value, `${at}${key}.`) : value;
  }
  return all;
}

export const STRINGS = both(both(both(browser, switches), details), pages) as typeof browser &
  typeof switches &
  typeof details &
  typeof pages;
export type StringKey = KeyOf<typeof STRINGS>;

/** The template under `key`, with each `{name}` replaced by its value. */
export function t(key: StringKey, values: Readonly<Record<string, string | number>> = {}): string {
  return read(STRINGS, key, values);
}
