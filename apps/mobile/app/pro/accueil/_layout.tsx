// Espace Pro's Accueil tab, its own stack (ux §16, M04 to M06, M09; ADR-108, docs/plans/stage-6-app-pro-home.md): what waits
// and the clients' requests; then one request, answered on its page, the price asked for, and « Mes réponses », the
// branch's offers. Android's Back returns to the page beneath.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a request still has Accueil beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function AccueilStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
