// Espace Pro's Produits tab, its own stack (ux §16; ADR-108): what the shop sells and its Plans d'offre, side by side on
// its first page; a product's page and the catalogue's search (M07), a missing product proposed, M08 · Confirmer mes
// prix, M11 · a product's stock (« Stock à régler », its history, a count, a discrepancy), and a plan: written (M13), as
// it stands (M14, M15), and what's left to hand over of it.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a screen of the tab still has its first screen beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function ProduitsStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
