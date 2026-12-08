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

type Fit = { scale: number; room: number; widths: Record<string, number> };

/** Labels never shrink below this; past it, the label ends in an ellipsis on one line. */
const SMALLEST = 0.6;
/** The item's side padding, which keeps neighbouring labels apart. */
const GAP = 3;

/** The next scale for every label: unchanged while the widest label (measured unseen, in bold, the
 * active weight, at the current scale and the phone's text size) fits one item's width; otherwise
 * shrunk in proportion and rounded down, never below SMALLEST. It only ever shrinks, so measuring
 * again at the new size settles it, whatever rounding the platform's text does at that size. */
export function fitScale(scale: number, room: number, widths: readonly number[]): number {
  const widest = Math.max(0, ...widths);
  if (room <= 0 || widest <= room) return scale;
  return Math.max(SMALLEST, Math.floor(scale * (room / widest) * 100) / 100);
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
  // The scale, the item's room, and the unseen labels' widths laid out at that scale.
  const [fit, setFit] = useState<Fit>({ scale: 1, room: 0, widths: {} });
  const settle = (next: Fit): Fit => {
    const widths = items.map((item) => next.widths[item.name]);
    if (widths.some((width) => width === undefined)) return next;
    const scale = fitScale(next.scale, next.room, widths as number[]);
    return scale === next.scale ? next : { scale, room: next.room, widths: {} };
  };
  const { scale } = fit;
  const sized = scale < 1 ? { fontSize: size.tab.fontSize * scale, lineHeight: size.tab.lineHeight * scale } : null;
  const measured = (name: string) => (event: LayoutChangeEvent) => {
    const width = Math.ceil(event.nativeEvent.layout.width);
    setFit((was) =>
      // A width laid out at an earlier scale, or one already known, changes nothing.
      was.scale !== scale || was.widths[name] === width
        ? was
        : settle({ ...was, widths: { ...was.widths, [name]: width } }),
    );
  };
  const roomed = (event: LayoutChangeEvent) => {
    const room = Math.floor(event.nativeEvent.layout.width) - 2 * GAP;
    setFit((was) => (was.room === room ? was : settle({ ...was, room })));
  };
  return (
    <View style={[styles.nav, { paddingBottom: 6 + insets.bottom }]} accessibilityRole="tablist">
      {/* Each label at its own width, unseen, in bold at the current scale, for the scale above. */}
      <View
        style={styles.measure}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {items.map((item) => (
          <Txt
            key={item.name}
            variant="tab"
            numberOfLines={1}
            style={[sized, styles.on]}
            onLayout={measured(item.name)}
          >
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
            onLayout={index === 0 ? roomed : undefined}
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
