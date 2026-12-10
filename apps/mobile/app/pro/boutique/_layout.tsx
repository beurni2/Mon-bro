// Espace Pro's Boutique tab, its own stack (ux §16): the business's state (M20, M01 / Dossier
// incomplet, M02, or the role for staff), then M03 / Changer de boutique and Rôle actif, and the
// application as sent ("Voir mon dossier"), and M11 · Stock de la boutique (its lines, a line's
// history, a count, a discrepancy). Handoff 1's F30 to F32 and F36 to F38 draw them over the tab bar.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a screen of the tab still has its first screen beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function BoutiqueStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
