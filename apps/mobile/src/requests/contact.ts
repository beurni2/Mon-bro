// Whether text a buyer publishes seems to hold contact details (spec §4; T14): the shops that may
// answer read the description, so B07 warns before it goes (B07 / Coordonnées détectées). A phone
// number is `holdsPhoneNumber`'s, shared with the API (@monbro/domain/text); an email address is
// checked here meanwhile. The api lane adds `holdsContactDetails` to @monbro/domain/text in its
// requests slice (`api/st2-requests`), so T14's warning and T68's stripping before a model share
// one set of patterns: this file then calls it alone. It warns, never refuses: the buyer may
// publish as written ("Publier tel quel").
import { holdsPhoneNumber } from "@monbro/domain/text";

/** Something@something.something, with spaces around "@" or "." and "(at)"/"[at]"/" arobase "
 * written for "@" too. */
const EMAIL =
  /[\p{L}\p{N}._%+-]+\s*(?:@|\(at\)|\[at\]|\barobase\b)\s*[\p{L}\p{N}-]+(?:\s*\.\s*[\p{L}\p{N}-]+)*\s*\.\s*\p{L}{2,}/iu;

export function seemsToHoldContact(text: string): boolean {
  return holdsPhoneNumber(text) || EMAIL.test(text.normalize("NFKC"));
}
