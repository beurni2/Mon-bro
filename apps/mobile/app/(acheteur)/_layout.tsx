// The buyer's four tabs (ux §01), each with its own stack and scroll.
import { Tabs } from "expo-router";

import { buyerTabs } from "../../src/nav/tabs.ts";
import { makeTabBar } from "../../src/ui/TabBar.tsx";

const items = buyerTabs();
const TabBar = makeTabBar(items);

export default function BuyerTabs() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      {items.map((item) => (
        <Tabs.Screen key={item.name} name={item.name} options={{ title: item.label }} />
      ))}
    </Tabs>
  );
}
