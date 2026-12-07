// The public site's copy, from strings/buyer.json (ADR-028): every piece of text the site shows comes through
// t(), so the copy lint reads it, and components hold no copy of their own (eslint's
// monbro/no-inline-copy). Keys are typed from the file, so a missing key fails typecheck.
import strings from "../strings/buyer.json";

type Leaves<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type StringKey = Leaves<typeof strings>;

/** The template under `key`, with each `{name}` replaced by its value. */
export function t(key: StringKey, values: Readonly<Record<string, string | number>> = {}): string {
  let node: unknown = strings;
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") throw new Error(`strings/buyer.json has no string at ${key}`);
  return node.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/gu, (_match, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`${key} needs a value for {${name}}`);
    return String(value);
  });
}
