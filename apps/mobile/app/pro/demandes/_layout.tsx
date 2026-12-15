// Espace Pro's Demandes tab, its own stack (ux §16, M05): the list, then one lead (Stage 2 slice 5,
// docs/plans/stage-2-app-pro-demandes.md), then M06's composer and the branch's offer on it (slice
// 6a, docs/plans/stage-2-app-offers.md). Android's Back from a lead returns to the list.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a lead still has the list beneath it. */
export const unstable_settings = { initialRouteName: "index" };

export default function DemandesStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
