// The buyer's four tabs (ux §01), each with its own stack and scroll. For a signed-in buyer whose
// profile answers incomplete, B03 opens over them, once (src/prefs/gate.tsx).
import { Tabs } from "expo-router";

import { buyerTabs } from "../../src/nav/tabs.ts";
import { usePreferencesGate } from "../../src/prefs/gate.tsx";
import { makeTabBar } from "../../src/ui/TabBar.tsx";

const items = buyerTabs();
const TabBar = makeTabBar(items);

export default function BuyerTabs() {
  usePreferencesGate();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      {items.map((item) => (
        <Tabs.Screen key={item.name} name={item.name} options={{ title: item.label }} />
      ))}
    </Tabs>
  );
}
