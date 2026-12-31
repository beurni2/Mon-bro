// « Les boutiques »' stack (ADR-100; src/shops/ShopsFlow.tsx): the shops, and the zones added for this visit alone, which its
// provider forgets with it (T17; src/daily/zones.tsx). Open to a guest (T19).
import { Stack } from "expo-router";

import { DayZonesProvider } from "../../src/daily/zones.tsx";
import { color } from "../../src/ui/theme.ts";

export default function ShopsStack() {
  return (
    <DayZonesProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />
    </DayZonesProvider>
  );
}
