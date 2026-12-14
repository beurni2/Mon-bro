// Whether text a buyer publishes seems to hold contact details (spec §4; T14): the shops that may
// answer read the description, so B07 warns before it goes (B07 / Coordonnées détectées). One rule,
// shared with the API and the AI's cleaning (T68): `holdsContactDetails` in @monbro/domain/text, a
// phone number, an email address or a messaging link (FQ80). It warns, never refuses: the buyer may
// publish as written ("Publier tel quel"). A suggestion of a missing product (part 4d) refuses an
// email address or a link first, as the server does (`holdsContactAddress`).
import { holdsContactDetails } from "@monbro/domain/text";

export function seemsToHoldContact(text: string): boolean {
  return holdsContactDetails(text);
}
