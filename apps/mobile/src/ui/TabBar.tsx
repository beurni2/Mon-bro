// The tab bars of handoff 0's sheet 11 (components-11-navigation.png): surface, a hairline above,
// each item 58 points high with its outline icon over a 12/16 label, the active one in forest and
// bold with a 24-point bar above it, so the selection never rides on colour alone (T49). With large
// text a label shrinks to stay on one line rather than break inside a word. Used by
// Expo Router's Tabs for the buyer's four tabs and Espace Pro's five (ux §01).
import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "./Icon.tsx";
import { color, hairline, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

export type TabItem = { name: string; label: string; icon: IconName };

export function TabBarView({
  items,
  active,
  onSelect,
}: {
  items: readonly TabItem[];
  active: string;
  onSelect: (name: string) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.nav, { paddingBottom: 6 + insets.bottom }]} accessibilityRole="tablist">
      {items.map((item) => {
        const on = item.name === active;
        return (
          <Pressable
            key={item.name}
            onPress={() => {
              onSelect(item.name);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={item.label}
            style={styles.item}
            testID={`tab-${item.name}`}
          >
            {on ? <View style={styles.bar} /> : null}
            <Icon name={item.icon} color={on ? color.forest : color.secondary} />
            <Txt
              variant="tab"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={[styles.label, on ? styles.on : styles.off]}
            >
              {item.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Adapts Expo Router's tab bar props to the view above. */
export function makeTabBar(items: readonly TabItem[]) {
  return function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
    const active = state.routes[state.index]?.name ?? "";
    return (
      <TabBarView
        items={items}
        active={active}
        onSelect={(name) => {
          const route = state.routes.find((r) => r.name === name);
          if (!route) return;
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!event.defaultPrevented && name !== active) navigateToTab(route.key);
        }}
      />
    );
  };
}

const styles = StyleSheet.create({
  nav: {
    backgroundColor: color.surface,
    flexDirection: "row",
    paddingTop: 2,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: hairline.card,
  },
  item: {
    flex: 1,
    minHeight: 58,
    minWidth: touch,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    // Keeps neighbouring labels apart when large text shrinks them to fit (the 200 % shots of fe6c9fe).
    paddingHorizontal: 3,
  },
  bar: { position: "absolute", top: 0, width: 24, height: 3, borderRadius: 3, backgroundColor: color.forest },
  label: { textAlign: "center" },
  on: { color: color.forest, fontFamily: "SourceSans3_700Bold" },
  off: { color: color.secondary },
});
