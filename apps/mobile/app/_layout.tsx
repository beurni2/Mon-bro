// The app's root: Source Sans 3 loaded before the first screen, the session, the cache the screens
// read through (src/api/DataProvider.tsx), what B03's gate remembers (src/prefs/gate.tsx), Espace
// Pro's active branch and M01's first step kept on the phone (src/pro/context.tsx), light
// status bar text on cream (light only, FQ18), and a stack whose screens draw their own top bars.
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { DataProvider } from "../src/api/DataProvider.tsx";
import { PreferencesGateProvider } from "../src/prefs/gate.tsx";
import { ProProvider } from "../src/pro/context.tsx";
import { SessionProvider } from "../src/session/SessionProvider.tsx";
import { FONTS } from "../src/ui/fonts.ts";
import { color } from "../src/ui/theme.ts";

export default function RootLayout() {
  const [loaded, error] = useFonts(FONTS);
  if (!loaded && !error) return null;
  return (
    <SessionProvider>
      <DataProvider>
        <PreferencesGateProvider>
          <ProProvider>
            <StatusBar style="dark" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />
          </ProProvider>
        </PreferencesGateProvider>
      </DataProvider>
    </SessionProvider>
  );
}
