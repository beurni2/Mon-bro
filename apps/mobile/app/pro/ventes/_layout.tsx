// Espace Pro's Ventes tab, its own stack (ux §16, M12): the branch's reservations, then one released
// (Stage 2 slice 7c, docs/plans/stage-2-app-reservations.md); slice 8 adds the counter's purchases
// (M16, M17). Android's Back from a reservation returns to the list.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a reservation still has the list beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function VentesStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
