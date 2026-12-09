// A phone number inside text a shop writes to be published (T13; spec §18, §21): the business name,
// a branch's name, address and landmark go on the storefront, a share card and public pages, where
// no number may appear. The API refuses such text where it's written, naming the field; the app can
// warn with the same rule before it sends.
//
// A Burkina Faso number is eight digits, often written in pairs, with or without +226 or 00226. So
// any run of eight digits or more counts, whatever separates them. Only a letter ends a run: a space
// of any width, a dot, a dash of any kind, a comma, a colon, a plus, a bullet or an emoji between
// digits leaves them one number, and characters that show nothing (zero-width spaces, soft hyphens,
// joiners) or only change the character before them (combining marks, variation selectors, the
// keycap 7️⃣) are dropped first. Any digit counts, in any script or style NFKC leaves (❼). So
// "Secteur 15, rue 12.34", "Lot 12 parcelle 34" or "Ouaga 2000" stay text, while a date written in
// full ("12/03/2024") or two years side by side ("2019, 2020") read as a number: the shop writes
// them another way. A number spelled in words, or with letters for digits, isn't caught here.

const UNSEEN = /[\p{Cf}\p{Mn}\p{Me}]/gu;
const DIGIT = /^\p{N}$/u;
const LETTER = /^\p{L}$/u;

/** The digits a run must reach to count as a number: a local number's eight. */
export const PHONE_DIGITS = 8;

/** True when `text` holds a phone number written in any of the usual ways. */
export function holdsPhoneNumber(text: string): boolean {
  let run = 0;
  for (const char of text.normalize("NFKC").replace(UNSEEN, "")) {
    if (DIGIT.test(char)) {
      run += 1;
      if (run >= PHONE_DIGITS) return true;
    } else if (LETTER.test(char)) {
      run = 0;
    }
  }
  return false;
}
