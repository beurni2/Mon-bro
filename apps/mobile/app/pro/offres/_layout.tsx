// Espace Pro's Offres tab, its own stack (ux §16): M06 / Aucune offre, then M07 · Catalogue partagé
// (the search, a product proposed, the proposal and its review). Handoff 1's F33 to F35 draw them
// over the tab bar.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a screen of the tab still has its first screen beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function OffresStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
