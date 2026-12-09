// A phone number inside text a shop writes to be published (T13; spec §18, §21): the business name,
// a branch's name, address and landmark go on the storefront, a share card and public pages, where
// no number may appear. The API refuses such text where it's written, naming the field; the app can
// warn with the same rule before it sends.
//
// A Burkina Faso number is eight digits, often written in pairs, with or without +226 or 00226. So
// any run of eight digits or more counts, whatever separates them: spaces of any width, dots,
// dashes, slashes, underscores and brackets. Any other character, a letter or a comma, ends a run,
// so "Secteur 15, rue 12.34" or "Ouaga 2000" stay text.

const SEPARATOR = /^[\s.\-/_()[\]]$/u;
const DIGIT = /^\p{Nd}$/u;

/** The digits a run must reach to count as a number: a local number's eight. */
export const PHONE_DIGITS = 8;

/** True when `text` holds a phone number written in any of the usual ways. */
export function holdsPhoneNumber(text: string): boolean {
  let run = 0;
  for (const char of text.normalize("NFKC")) {
    if (DIGIT.test(char)) {
      run += 1;
      if (run >= PHONE_DIGITS) return true;
    } else if (!SEPARATOR.test(char)) {
      run = 0;
    }
  }
  return false;
}
