// Espace Pro's Ventes tab, its own stack (ux §16; ADR-108): the branch's reservations in one list, with the search by the
// number a buyer shows; M17, one at the counter; and M12 / Libérée, one released. Android's Back returns to the page
// beneath.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a reservation still has the list beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function VentesStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
