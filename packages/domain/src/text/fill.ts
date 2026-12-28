// How a sentence of Mon Bro's takes its values (T47), in the app, in Studio and on the public pages.

/** A place in a sentence, `{name}`, with the « de » written before it, if there's one. */
const PLACE = /(?:(^|[\s(«])([Dd])e )?\{([A-Za-z][A-Za-z0-9_]*)\}/gu;

/** « Ou » before a vowel is said « w » and keeps « de », « l’Université de Ouagadougou », but « Ouest ». */
const startsWithVowel = (word: string): boolean => /^(?!ou(?!est\b)[aeiouœæ])[aeiouœæ]/iu.test(word.normalize("NFD"));

/**
 * The sentence with each `{name}` replaced by its value. « de » before a word that starts with a vowel is « d’ », as
 * French writes it: « Voir les droits d’Awa ». A name that starts with « h » keeps « de »: some do, and nothing tells.
 */
export function fill(sentence: string, valueOf: (name: string) => string): string {
  return sentence.replace(PLACE, (_place, before: string | undefined, d: string | undefined, name: string) => {
    const word = valueOf(name);
    if (before === undefined || d === undefined) return word;
    return `${before}${d}${startsWithVowel(word) ? "’" : "e "}${word}`;
  });
}
