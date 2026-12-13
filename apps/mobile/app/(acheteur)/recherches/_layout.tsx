// Recherches' own stack inside its tab (ux §01): B08's list, then a request (B08 · Ma recherche).
// Pressing Recherches' tab again comes back to the list.
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to a request still has the list beneath it, for its chevron to return to. */
export const unstable_settings = { initialRouteName: "index" };

export default function RecherchesStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
