// Studio's copy, from strings/ (ADR-028): every piece of text Studio shows comes through t(), so the copy lint reads
// it, and components hold no copy of their own (eslint's monbro/no-inline-copy). Keys are typed from the file, so a
// missing key fails typecheck. strings/studio.json holds what the browser needs, and every page downloads it whole: a
// sentence that Studio's server alone writes goes in strings/studio.pages.json, read by ./page-strings.ts.
import strings from "../strings/studio.json";

export type KeyOf<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : KeyOf<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type StringKey = KeyOf<typeof strings>;
type Values = Readonly<Record<string, string | number>>;

/** The template under `key`, with each `{name}` replaced by its value. */
export function t(key: StringKey, values: Values = {}): string {
  return read(strings, key, values);
}

/** The template under `key` in `file`, with each `{name}` replaced by its value. */
export function read<File>(file: File, key: KeyOf<File> & string, values: Values): string {
  const template = key
    .split(".")
    .reduce<unknown>((node, part) => (node as Readonly<Record<string, unknown>> | undefined)?.[part], file);
  if (typeof template !== "string") throw new Error(`Studio's strings have none at ${key}`);
  return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/gu, (_match, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`${key} needs a value for {${name}}`);
    return String(value);
  });
}
