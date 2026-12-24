// Espace Pro's Boutique tab, its own stack (ux §16): the business's state (M20, M01 / Dossier
// incomplet, M02, or the role for staff), then M03 / Changer de boutique and Rôle actif, and the
// application as sent ("Voir mon dossier"), M07 · Mes produits (its own folder), M11 · Stock de la
// boutique (those products and their numbers, a line’s history, a count, a discrepancy), M08 · Confirmer
// mes prix, M20 · Fiche de la
// boutique (the fiche, its hours, the public preview, a further branch), and M21 · Équipe (the team,
// an invitation, a member's rights and their revocation, an invitation received). Handoff 1's F30 to
// F32, F36 to F38 and F40 to F45 and handoff 2's F19 and F20 draw them over the tab bar.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a screen of the tab still has its first screen beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function BoutiqueStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
