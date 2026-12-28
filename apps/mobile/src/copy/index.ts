// Every word the app shows comes from a string file (ADR-028): strings/buyer.json (tu), pro.json
// (vous) and shared.json (neither); the Lab's own words are in shared.lab.json, read only by the
// Lab (src/lab/copy.ts), so a production build leaves them out with it (metro.config.js). The copy lint reads those files (T47, T48); the lint rule
// `monbro/no-inline-copy` keeps copy out of components.
import buyer from "../../strings/buyer.json";
import pro from "../../strings/pro.json";
import shared from "../../strings/shared.json";

export type Leaves<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type BuyerKey = Leaves<typeof buyer>;
export type ProKey = Leaves<typeof pro>;
export type SharedKey = Leaves<typeof shared>;
export type Vars = Readonly<Record<string, string | number>>;

export function lookup(file: unknown, key: string): string {
  let node: unknown = file;
  for (const part of key.split(".")) {
    node = typeof node === "object" && node !== null ? (node as Record<string, unknown>)[part] : undefined;
  }
  if (typeof node !== "string") throw new Error(`no string at ${key}`);
  return node;
}

/** Fills `{name}` placeholders; a missing value is an error, never an empty gap on screen. « de » before a word that
 * starts with a vowel is « d’ », as French writes it: « Voir les droits d’Awa » (T47). */
export function fill(template: string, vars: Vars = {}): string {
  return template.replace(/(?:(^|[\s(«])([Dd])e )?\{([A-Za-z][A-Za-z0-9]*)\}/g, (_, before, d, name: string) => {
    const value = vars[name];
    if (value === undefined) throw new Error(`missing {${name}}`);
    const word = String(value);
    if (d === undefined) return word;
    return `${String(before)}${String(d)}${startsWithVowel(word) ? "’" : "e "}${word}`;
  });
}

/** « Ou » before a vowel is said « w » and keeps « de », « l’Université de Ouagadougou », but « Ouest ». */
const startsWithVowel = (word: string) => /^(?!ou(?!est\b)[aeiouœæ])[aeiouœæ]/iu.test(word.normalize("NFD"));

export const tb = (key: BuyerKey, vars?: Vars) => fill(lookup(buyer, key), vars);
export const tp = (key: ProKey, vars?: Vars) => fill(lookup(pro, key), vars);
export const ts = (key: SharedKey, vars?: Vars) => fill(lookup(shared, key), vars);
