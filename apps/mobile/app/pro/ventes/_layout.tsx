// Espace Pro's Ventes tab, its own stack (ux §16): M16, the branch's purchases, at its root; M17, one at
// the counter; the counter's search; M12, the branch's reservations, and one released (Stage 2 slices
// 7c and 8b, docs/plans/stage-2-app-reservations.md, docs/plans/stage-2-app-counter.md). Android's Back
// returns to the page beneath.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a reservation still has the list beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function VentesStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
