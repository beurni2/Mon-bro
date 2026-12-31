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
//
// What a shop says of itself in a few lines (`presentation`, ADR-099) holds more than one name or address does, and
// lists, hours and prices among it: `givesPhoneNumber` reads the same numbers, but for those (FQ163).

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

/**
 * An amount in francs, which isn't a number to call: "13 250 000 F", "250.000 FCFA", "15000 F". Its thousands go by
 * three, and nothing but a letter or a sign stands between it and a number before it: "70 12 34 56 F" isn't one.
 */
const AMOUNT = /(?<!\p{N}[\s.]*)(?:\p{N}{1,3}(?:[ .]\p{N}{3})+|\p{N}{1,7})\s*(?:F|FCFA|F CFA|CFA|francs?)(?!\p{L})/giu;
/** An hour: "08:00". */
const HOUR = /(?<![\p{N}:])\p{N}{1,2}:\p{N}{2}(?![\p{N}:])/gu;
/** What ends a number in a text of a few lines: a letter, the comma of a list with its space, a line's or sentence's end. */
const ENDS = /[\p{L};\n!?]|,(?!\p{N})|\.\s/u;

/**
 * True when a text of a few lines gives a phone number: eight digits or more, however they're separated, but for the
 * sizes of a list ("32, 43, 50, 55 pouces"), hours ("08:00-18:00"), amounts, and digits on each side of a line's or a
 * sentence's end.
 */
export function givesPhoneNumber(text: string): boolean {
  return text
    .normalize("NFKC")
    .replace(UNSEEN, "")
    .replace(AMOUNT, ";")
    .replace(HOUR, ";")
    .split(ENDS)
    .some((piece) => holdsPhoneNumber(piece));
}
