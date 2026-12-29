// Contact details inside text a buyer writes (spec §4; T14, T68): a phone number, an email address or
// a messaging link. The app warns before a request's visible description goes to the shops that may
// answer it (B07 / Coordonnées détectées; the buyer may publish as written), and before a suggestion of
// a missing product goes to Studio; the API refuses an email address or a messaging link in a
// suggestion, which no product text needs, and keeps a number the buyer chose to send after the
// warning, since sizes, compatibility lists and barcodes read as numbers (FQ80;
// docs/plans/stage-2-submissions.md section 6); and the AI's text is cleaned with the same rule before
// any provider call (T68). One rule, here, so they never disagree.
//
// A phone number is `holdsPhoneNumber`'s (./phone.ts). An email address is something@domain.tld, with
// spaces allowed around "@", or "(at)", "[at]" or "arobase" written for it; the domain's dots are
// written without spaces, so "vu @ Zogona. Noir" stays text. A messaging link names WhatsApp (wa.me,
// wa.link, whatsapp.com and its chat and api hosts), Telegram (t.me, telegram.me), Messenger (m.me,
// messenger.com), Instagram (ig.me, instagram.com), Facebook (facebook.com, fb.me), Signal (signal.me,
// signal.group) or Viber (viber.me, viber.click, invite.viber.com), with or without a scheme or a
// "www." or "m." before it, where it starts a word and goes on to a path: "Hawa.me", "set.me" or
// "Taille S/M.ME" stay text. Text is read after NFKC and with the
// characters that show nothing dropped, as phone numbers are, so a full-width "＠" or a zero-width space
// between letters changes nothing. A number or an address spelled out in words, a bare handle
// ("@awa_boutique") or an address without its domain's ending isn't caught.
import { holdsPhoneNumber, PHONE_DIGITS } from "./phone.ts";

const UNSEEN = /[\p{Cf}\p{Mn}\p{Me}]/gu;

// Each match starts where a word does (the lookbehind), so a long run without an address is read once.
const EMAIL =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+\s*(?:@|\(at\)|\[at\]|\barobase\b)\s*[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/iu;

const MESSAGING =
  /(?<![\p{L}\p{N}])(?:wa\.me|wa\.link|(?:api\.|chat\.|web\.)?whatsapp\.com|t\.me|telegram\.me|m\.me|messenger\.com|ig\.me|instagram\.com|facebook\.com|fb\.me|signal\.me|signal\.group|viber\.me|viber\.click|invite\.viber\.com)\/\S/iu;

function plain(text: string): string {
  return text.normalize("NFKC").replace(UNSEEN, "");
}

/** True when `text` holds an email address or a messaging link: never needed to describe a product. */
export function holdsContactAddress(text: string): boolean {
  const read = plain(text);
  return EMAIL.test(read) || MESSAGING.test(read);
}

// Any address on the web, in what a shop writes for everyone (ADR-092; FQ157). A scheme or "www." says it by itself.
// Without either, a name with a letter in it and an ending do ("5000.fr" and "30.cm/40.cm" are a price and sizes):
// any of the usual endings when a path follows, and without a path only those few French sentences begin with, since
// a full stop is often typed without its space ("propre.Net", "bien.Ca marche", "neuf.Ci dessous les tailles").
const SCHEME = /(?<![\p{L}\p{N}])(?:[a-z][a-z0-9+.-]{1,12}:\/\/|www\.)[\p{L}\p{N}]/iu;
const WITH_PATH =
  /(?<![\p{L}\p{N}._%+-])(?:[\p{L}\p{N}-]+\.)*(?=[\p{N}-]*\p{L})[\p{L}\p{N}-]+\.(?:com|net|org|info|biz|bf|ci|sn|ml|ne|tg|bj|gh|ng|cm|fr|be|ch|ca|uk|us|eu|io|co|me|ly|gl|gd|cc|ee|to|tv|app|dev|page|site|web|shop|store|online|link|click|live|africa|xyz)\/\S/iu;
const BARE =
  /(?<![\p{L}\p{N}._%+-])(?:[\p{L}\p{N}-]+\.)*(?=[\p{N}-]*\p{L})[\p{L}\p{N}-]+\.(?:com|org|bf|ci(?!\s+(?:joint|dessous|dessus|apr[eè]s|contre|inclus))|tg|bj|fr|shop|online|africa|app|xyz)(?![\p{L}\p{N}-])/iu;

/**
 * True when `text` holds an address on the web, or anything `holdsContactAddress` finds: what a shop's own words on
 * a product may not carry (ADR-092). A link spelled out in words, or broken by a space, isn't caught: people report it.
 */
export function holdsLink(text: string): boolean {
  const read = plain(text);
  return SCHEME.test(read) || WITH_PATH.test(read) || BARE.test(read) || holdsContactAddress(text);
}

/** True when `text` holds a phone number, an email address or a messaging link: what the app warns about. */
export function holdsContactDetails(text: string): boolean {
  return holdsPhoneNumber(text) || holdsContactAddress(text);
}

/** What stands where `withoutContactDetails` took something out. */
export const REMOVED = "[retiré]";

// EMAIL and MESSAGING again, global, written out rather than made from their `source`: the app's Babel
// rewrites a `u` literal for Hermes, and a source cut or reflagged there is no longer a valid pattern.
// `contact.test.ts` "leaves nothing holdsContactDetails would find" keeps the two pairs in step.
const EMAILS =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+\s*(?:@|\(at\)|\[at\]|\barobase\b)\s*[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/giu;
// A link is taken out to the end of what follows its host without a space.
const LINKS =
  /(?<![\p{L}\p{N}])(?:wa\.me|wa\.link|(?:api\.|chat\.|web\.)?whatsapp\.com|t\.me|telegram\.me|m\.me|messenger\.com|ig\.me|instagram\.com|facebook\.com|fb\.me|signal\.me|signal\.group|viber\.me|viber\.click|invite\.viber\.com)\/\S+/giu;
const DIGIT = /^\p{N}$/u;
const LETTER = /^\p{L}$/u;

/**
 * `text` as a model may read it (T68): read as `holdsContactDetails` reads it (NFKC, the characters that
 * show nothing dropped), with each email address, messaging link and phone number it finds replaced by
 * REMOVED, so `holdsContactDetails` finds nothing in what's left. A phone number is `holdsPhoneNumber`'s
 * run, taken from its first digit to its last: every digit up to the letter that ends it, whatever
 * separates them, so "43 pouces" and "185 000 F" stay, and "70 12 34 56" or "12/03/2024" go.
 */
export function withoutContactDetails(text: string): string {
  const chars = Array.from(plain(text).replace(EMAILS, REMOVED).replace(LINKS, REMOVED));
  let kept = "";
  // The run being read: where its first digit is, where its last is, and how many digits it holds.
  let start = -1;
  let last = -1;
  let digits = 0;
  const flush = (upTo: number) => {
    if (start >= 0) kept += digits >= PHONE_DIGITS ? REMOVED : chars.slice(start, last + 1).join("");
    if (start >= 0) kept += chars.slice(last + 1, upTo).join("");
    start = -1;
    digits = 0;
  };
  chars.forEach((char, i) => {
    if (DIGIT.test(char)) {
      if (start < 0) start = i;
      last = i;
      digits += 1;
    } else if (LETTER.test(char)) {
      flush(i);
      kept += char;
    } else if (start < 0) {
      kept += char;
    }
  });
  flush(chars.length);
  return kept;
}
