// A phrase as Studio compares it with others: the vocabulary's, a product's, a photo's description, a shop's name.
/** A phrase as the contract compares them, as near as Studio can: without accents, case or
 * punctuation ("Ventilo !" and "ventilo"), the spaces left between words. */
export function foldPhrase(phrase: string): string {
  return phrase
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("fr")
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .replace(/\p{P}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}
