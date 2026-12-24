// Le Prix du Jour's stack (B10, B11; src/daily/DayFlow.tsx): the packs, one pack's prices, and the zones
// added for this visit alone, which its provider forgets with it (T17; src/daily/zones.tsx). Open to a
// guest (T19).
import { Stack } from "expo-router";

import { DayZonesProvider } from "../../src/daily/zones.tsx";
import { color } from "../../src/ui/theme.ts";

export default function DayStack() {
  return (
    <DayZonesProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />
    </DayZonesProvider>
  );
}
