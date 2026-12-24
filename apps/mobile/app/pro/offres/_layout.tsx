// Espace Pro's Offres tab, its own stack (ux §16): M06's list of the branch's offers (or Aucune
// offre), an offer and its revision (Stage 2 slice 6a). What a shop sells is Boutique's (Mes
// produits, docs/plans/simple-count.md); Stage 1's two addresses of a proposal lead there.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a screen of the tab still has its first screen beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function OffresStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
