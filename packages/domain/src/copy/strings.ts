// String files (ADR-028). Every piece of system copy the app, Founder Studio and the public pages
// show lives in a JSON file in a `strings/` folder, named for its audience: `buyer.json` (or
// `buyer.<part>.json`), `pro`, `studio` or `shared`. Its values are templates, read with their
// dotted keys ("campaign.participation.confirmed.title"), and the copy lint checks each one.

export const AUDIENCES = ["buyer", "pro", "studio", "shared"] as const;
export type Audience = (typeof AUDIENCES)[number];

/** One value of a string file, with its dotted key. */
export interface StringEntry {
  readonly key: string;
  readonly text: string;
}

/** A string file the copy lint can't read: it fails the lint rather than be skipped. */
export class StringFileError extends Error {}

/** True for any file in a `strings/` folder, at any depth and in any case (`Strings/` too): the
 * copy lint reads it or fails on it, so no copy sits there unread. */
export function isStringFile(path: string): boolean {
  return /(?:^|\/)strings\//iu.test(path);
}

/** The audience of `strings/<audience>.json` or `strings/<audience>.<part>.json`, directly in its
 * `strings/` folder; null for any other file there, which fails the lint. */
export function audienceOf(path: string): Audience | null {
  const audience = /(?:^|\/)strings\/([a-z]+)(?:\.[a-z0-9-]+)?\.json$/u.exec(path)?.[1];
  return AUDIENCES.find((a) => a === audience) ?? null;
}

// A key is a plain identifier, so no key can hold a dot and pass for a status's key.
const KEY = /^[A-Za-z][A-Za-z0-9_]*$/u;

/** Every value of a string file, with its dotted key, in the file's order. */
export function readEntries(content: string): StringEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    throw new StringFileError("not valid JSON");
  }
  if (!isObject(data)) throw new StringFileError("a string file is a JSON object of keys");
  const entries: StringEntry[] = [];
  collect(data, [], entries);
  return entries;
}

function collect(node: Record<string, unknown>, keys: string[], out: StringEntry[]): void {
  for (const [key, value] of Object.entries(node)) {
    const here = [...keys, key];
    if (!KEY.test(key)) {
      throw new StringFileError(`the key ${JSON.stringify(here.join("."))} isn't a plain identifier`);
    }
    if (typeof value === "string") out.push({ key: here.join("."), text: value });
    else if (isObject(value)) collect(value, here, out);
    else throw new StringFileError(`${here.join(".")} is neither a string nor an object of strings`);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
