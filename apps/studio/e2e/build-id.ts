// The random id Next gives each build. It writes it in the data of every page it sends, where it can begin like one of
// Mon Bro's ids (« br_… », about once in 260,000 builds; it stopped `ci` on 27 December 2026): the specs that look for
// those ids read a page without it.
import { readFileSync } from "node:fs";

/** The id of the build the smoke tests run. */
export const builtId = (): string => readFileSync(new URL("../.next/BUILD_ID", import.meta.url), "utf8").trim();

/** A page as sent, without its build's id where Next writes it, and with everything else. */
export const withoutBuildId = (html: string, id: string): string => html.replaceAll(`\\"b\\":\\"${id}\\"`, "");
