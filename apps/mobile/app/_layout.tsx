// The app's root: Source Sans 3 loaded before the first screen, the session, light status bar
// text on cream (light only, FQ18), and a stack whose screens draw their own top bars.
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { SessionProvider } from "../src/session/SessionProvider.tsx";
import { FONTS } from "../src/ui/fonts.ts";
import { color } from "../src/ui/theme.ts";

export default function RootLayout() {
  const [loaded, error] = useFonts(FONTS);
  if (!loaded && !error) return null;
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />
    </SessionProvider>
  );
}
