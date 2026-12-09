// The tab bars of handoff 0's sheet 11 (components-11-navigation.png): surface, a hairline above,
// each item 58 points high with its outline icon over a 12/16 label, the active one in forest and
// bold with a 24-point bar above it, so the selection never rides on colour alone (T49). With large
// text the labels grow with the phone's size. When the widest overflows one item of a single row,
// the labels shrink together, by the one scale that fits the widest, rather than break inside a
// word or each shrink by its own amount (Stage 0's rule, a775581); when that scale would fall below
// WRAP_BELOW, the bar wraps instead, as handoff 2's F48 and F49 draw it at 200 % (its question 2):
// the buyer's four in two rows of two, Espace Pro's five in three then two, each item 80 points
// high and growing to fill its row, in the same order. So a slightly larger text (Android's 130 %
// on a narrow phone, a size no frame draws) keeps one row with labels a little smaller, and 200 %
// wraps. A label that still overflows its column shrinks the others with it. Used by Expo Router's
// Tabs for the buyer's four tabs and Espace Pro's five (ux §01).
import type { Tabs } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "./Icon.tsx";
import { color, hairline, touch, type as size } from "./theme.ts";
import { Txt } from "./Txt.tsx";

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

export type TabItem = { name: string; label: string; icon: IconName };

/** The bar's columns, the labels' scale, the bar's inner width, and the unseen labels' widths laid
 * out at that scale. */
type Fit = { columns: number; scale: number; inner: number; widths: Record<string, number> };

/** Labels never shrink below this; past it, the label ends in an ellipsis on one line. */
const SMALLEST = 0.6;
/** A single row's labels shrink to this before the bar wraps into two rows. */
const WRAP_BELOW = 0.85;
/** The bar's side padding. */
const EDGE = 4;
/** An item's side padding in one row, and wrapped (the frames' `.navitem` and `.zoom .navitem`). */
const GAP = 3;
const GAP_WRAPPED = 4;

/** The next scale for every label: unchanged while the widest label (measured unseen, in bold, the
 * active weight, at the current scale and the phone's text size) fits one item's width; otherwise
 * shrunk in proportion and rounded down, never below SMALLEST. It only ever shrinks, so measuring
 * again at the new size settles it, whatever rounding the platform's text does at that size. */
export function fitScale(scale: number, room: number, widths: readonly number[]): number {
  const widest = Math.max(0, ...widths);
  if (room <= 0 || widest <= room) return scale;
  return Math.max(SMALLEST, Math.floor(scale * (room / widest) * 100) / 100);
}

/** The room a label has in one item when the bar's `inner` width holds `columns` of them. */
export function roomOf(inner: number, columns: number, count: number): number {
  return Math.floor(inner / columns) - 2 * (columns < count ? GAP_WRAPPED : GAP);
}

/** How many items share a row: all of them while the widest label (at the phone's size) fits one
 * item of a single row at WRAP_BELOW of its size or more; otherwise the bar wraps into two rows,
 * two columns for four items and three for five, as handoff 2's F48 and F49 draw. */
export function tabColumns(count: number, inner: number, widths: readonly number[]): number {
  const widest = Math.max(0, ...widths);
  if (count < 4 || widest * WRAP_BELOW <= roomOf(inner, count, count)) return count;
  return Math.ceil(count / 2);
}

/** A wrapped item's share of its row before it grows: `columns` of them fit a row, one more doesn't
 * (two columns: 45 %; three: 30 %), so the rows fill as F48 and F49 draw. */
const basis = (columns: number) => `${String(Math.floor(90 / columns))}%` as const;

/** The settled fit, once every label and the bar's width are measured. The columns are chosen at
 * the phone's own size only (scale 1), so shrinking a label never turns the bar back into a row. */
function settle(next: Fit, items: readonly TabItem[]): Fit {
  const measured = items.map((item) => next.widths[item.name]);
  if (next.inner <= 0 || measured.some((width) => width === undefined)) return next;
  const widths = measured as number[];
  const columns = next.scale === 1 ? tabColumns(items.length, next.inner, widths) : next.columns;
  const scale = fitScale(next.scale, roomOf(next.inner, columns, items.length), widths);
  if (scale !== next.scale) return { ...next, columns, scale, widths: {} };
  return columns === next.columns ? next : { ...next, columns };
}

// TEMPORARY PROBE (app/st1-frames): what the bar saw on the emulator, drawn over it in the Lab's
// shots, to find why its 200 % fit never settled there. Removed in the next commit.
let mounts = 0;

/** The bar, measured afresh whenever the phone's text size changes. */
export function TabBarView(props: { items: readonly TabItem[]; active: string; onSelect: (name: string) => void }) {
  const { fontScale } = useWindowDimensions();
  return <Bar key={fontScale} {...props} />;
}

function Bar({
  items,
  active,
  onSelect,
}: {
  items: readonly TabItem[];
  active: string;
  onSelect: (name: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const count = items.length;
  const [fit, setFit] = useState<Fit>({ columns: count, scale: 1, inner: 0, widths: {} });
  const { scale, columns } = fit;
  const { fontScale } = useWindowDimensions();
  const [probe, setProbe] = useState(() => {
    mounts += 1;
    return { mount: mounts, nav: [] as number[], texts: 0 };
  });
  const wrapped = columns < count;
  const sized = scale < 1 ? { fontSize: size.tab.fontSize * scale, lineHeight: size.tab.lineHeight * scale } : null;
  const measured = (name: string) => (event: LayoutChangeEvent) => {
    const width = Math.ceil(event.nativeEvent.layout.width);
    setProbe((was) => ({ ...was, texts: was.texts + 1 }));
    setFit((was) =>
      // A width laid out at an earlier scale, or one already known, changes nothing.
      was.scale !== scale || was.widths[name] === width
        ? was
        : settle({ ...was, widths: { ...was.widths, [name]: width } }, items),
    );
  };
  const sizedBar = (event: LayoutChangeEvent) => {
    const inner = Math.floor(event.nativeEvent.layout.width) - 2 * EDGE;
    setProbe((was) => ({ ...was, nav: [...was.nav, inner] }));
    setFit((was) => {
      if (was.inner === inner) return was;
      // A new width: the columns again from the phone's size, the labels measured again if shrunk.
      return settle(was.scale === 1 ? { ...was, inner } : { columns: count, scale: 1, inner, widths: {} }, items);
    });
  };
  return (
    <View
      style={[styles.nav, wrapped && styles.wrap, { paddingBottom: 6 + insets.bottom }]}
      accessibilityRole="tablist"
      onLayout={sizedBar}
      testID="tab-bar"
    >
      {/* Each label at its own width, unseen, in bold at the current scale, for the fit above. */}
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
      <Text style={styles.probe} accessible={false}>
        {/* eslint-disable-next-line monbro/no-inline-copy -- TEMPORARY PROBE, removed in the next commit */}
        {`m${String(probe.mount)} f${String(fontScale)} nav[${probe.nav.join(",")}] t${String(probe.texts)} c${String(columns)} s${String(scale)} i${String(fit.inner)} w(${Object.entries(
          fit.widths,
        )
          .map(([k, v]) => `${k.slice(0, 3)}:${String(v)}`)
          .join(",")})`}
      </Text>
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
            style={
              wrapped ? [styles.item, styles.itemWrapped, { flexBasis: basis(columns) }] : [styles.item, styles.itemRow]
            }
            testID={`tab-${item.name}`}
          >
            {on ? <View style={[styles.bar, wrapped && styles.barWrapped]} /> : null}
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
    paddingHorizontal: EDGE,
    borderTopWidth: 1,
    borderTopColor: hairline.card,
  },
  wrap: { flexWrap: "wrap" },
  item: {
    minHeight: 58,
    minWidth: touch,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: GAP,
  },
  itemRow: { flex: 1 },
  // Handoff 2's `.zoom .navitem`: each grows from its share of the row to fill it, 80 points high.
  itemWrapped: { flexGrow: 1, flexShrink: 0, minHeight: 80, paddingVertical: 8, paddingHorizontal: GAP_WRAPPED },
  // Out of the flow and unseen; wide enough that no label wraps while it is measured.
  measure: { position: "absolute", top: 0, left: 0, width: 1000, opacity: 0, alignItems: "flex-start" },
  bar: { position: "absolute", top: 0, width: 24, height: 3, borderRadius: 3, backgroundColor: color.forest },
  barWrapped: { top: 2 },
  probe: { position: "absolute", bottom: 0, left: 4, right: 4, fontSize: 9, lineHeight: 11, color: "#C00" },
  label: { textAlign: "center" },
  on: { color: color.forest, fontFamily: "SourceSans3_700Bold" },
  off: { color: color.secondary },
});
