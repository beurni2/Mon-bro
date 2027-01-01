// Espace Pro's Boutique tab, its own stack (ux §16): the business's state (M20, M01 / Dossier
// incomplet, M02, or its menu once approved, ADR-103), then M03 / Changer de boutique, and the
// application as sent (« Voir mon dossier »), M20 · Fiche de la boutique (its hours, the public
// preview, a further branch), M18 · Argent de la boutique, M23 · Mon audience, and M21 · Équipe
// (the team, an invitation, a member's rights and their revocation, an invitation received). Its products and their stock
// are in Produits (ADR-108).
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a screen of the tab still has its first screen beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function BoutiqueStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
