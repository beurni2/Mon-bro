// The tab bars of handoff 0's sheet 11 (components-11-navigation.png): surface, a hairline above,
// each item 58 points high with its outline icon over a 12/16 label, the active one in forest and
// bold with a 24-point bar above it, so the selection never rides on colour alone (T49). With large
// text the labels shrink together, by the one scale that fits the widest of them, rather than break
// inside a word or each shrink by its own amount (the 200 % shots of a775581). Used by Expo Router's
// Tabs for the buyer's four tabs and Espace Pro's five (ux §01).
import type { Tabs } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "./Icon.tsx";
import { color, hairline, touch, type as size } from "./theme.ts";
import { Txt } from "./Txt.tsx";

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

export type TabItem = { name: string; label: string; icon: IconName };

/** Labels never shrink below this; past it, the label ends in an ellipsis on one line. */
const SMALLEST = 0.6;
/** The item's side padding, which keeps neighbouring labels apart. */
const GAP = 3;

/** The one scale for every label: what fits the widest label (measured in bold, the active weight,
 * at the phone's text size) in one item's width. */
export function labelScale(room: number, widths: readonly number[]): number {
  const widest = Math.max(0, ...widths);
  if (room <= 0 || widest <= room) return 1;
  return Math.max(SMALLEST, room / widest);
}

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
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const scale = labelScale(
    room,
    items.map((item) => widths[item.name] ?? 0),
  );
  const sized = scale < 1 ? { fontSize: size.tab.fontSize * scale, lineHeight: size.tab.lineHeight * scale } : null;
  const measured = (name: string) => (event: LayoutChangeEvent) => {
    const width = Math.ceil(event.nativeEvent.layout.width);
    setWidths((was) => (was[name] === width ? was : { ...was, [name]: width }));
  };
  return (
    <View style={[styles.nav, { paddingBottom: 6 + insets.bottom }]} accessibilityRole="tablist">
      {/* Each label at its natural width, unseen, for the scale above. */}
      <View
        style={styles.measure}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {items.map((item) => (
          <Txt key={item.name} variant="tab" numberOfLines={1} style={styles.on} onLayout={measured(item.name)}>
            {item.label}
          </Txt>
        ))}
      </View>
      {items.map((item, index) => {
        const on = item.name === active;
        return (
          <Pressable
            key={item.name}
            onPress={() => {
              onSelect(item.name);
            }}
            onLayout={
              index === 0
                ? (event) => {
                    setRoom(Math.floor(event.nativeEvent.layout.width) - 2 * GAP);
                  }
                : undefined
            }
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={item.label}
            style={styles.item}
            testID={`tab-${item.name}`}
          >
            {on ? <View style={styles.bar} /> : null}
            <Icon name={item.icon} color={on ? color.forest : color.secondary} />
            <Txt variant="tab" numberOfLines={1} style={[styles.label, sized, on ? styles.on : styles.off]}>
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
    paddingHorizontal: GAP,
  },
  // Out of the flow and unseen; wide enough that no label wraps while it is measured.
  measure: { position: "absolute", top: 0, left: 0, width: 1000, opacity: 0, alignItems: "flex-start" },
  bar: { position: "absolute", top: 0, width: 24, height: 3, borderRadius: 3, backgroundColor: color.forest },
  label: { textAlign: "center" },
  on: { color: color.forest, fontFamily: "SourceSans3_700Bold" },
  off: { color: color.secondary },
});
