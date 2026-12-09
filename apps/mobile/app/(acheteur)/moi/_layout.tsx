// Moi's own stack inside its tab (ux §01): Moi, then Mes préférences (B29, handoff 1's F16 draws it
// over Moi's tab bar) and a guest's zones on the phone. Pressing Moi's tab again comes back to Moi,
// asking first if a screen holds changes not saved (src/prefs/leave.ts).
import { Stack } from "expo-router";

import { color } from "../../../src/ui/theme.ts";

/** A link straight to Mes préférences still has Moi beneath it, for its chevron to return to. */
export const unstable_settings = { initialRouteName: "index" };

export default function MoiStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
