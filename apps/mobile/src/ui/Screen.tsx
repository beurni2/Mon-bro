// A screen's frame as handoffs 0 and 1 draw it: an optional top bar (56 points, surface, a hairline
// below, the back chevron in a 48-point target, the title centred in forest), a body that scrolls
// with 16-point margins and 12 between blocks, and the action dock pinned above the safe area,
// keyboard and large text (ux §02, "Sticky actions respect safe areas, keyboard and large text").
// Expo's Android apps are edge-to-edge, so the window doesn't resize for the keyboard: the padding
// behaviour lifts the dock on both platforms (Expo's keyboard-handling guide).
import { createContext, useContext, useRef, type ComponentRef, type ReactNode, type RefObject } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "./Icon.tsx";
import { color, hairline, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** Set by the Lab for its "-bas" states: the body opens scrolled to its end, so the `app`
 * workflow's viewport shots show the foot of a long screen too. Nothing else sets it. */
export const OpensAtEnd = createContext(false);

type Props = {
  title?: string;
  onBack?: () => void;
  backLabel?: string;
  header?: ReactNode;
  dock?: ReactNode;
  children: ReactNode;
  testID?: string;
  /** Under a tab bar, the bottom inset belongs to the tab bar. */
  tabbed?: boolean;
  /** The back chevron, for a screen that returns the reader's focus to it. */
  backRef?: RefObject<ComponentRef<typeof Pressable> | null> | undefined;
};

export function Screen({ title, onBack, backLabel, header, dock, children, testID, tabbed, backRef }: Props) {
  const insets = useSafeAreaInsets();
  const atEnd = useContext(OpensAtEnd);
  const scroll = useRef<ScrollViewInstance>(null);
  return (
    <KeyboardAvoidingView testID={testID} style={[styles.root, { paddingTop: insets.top }]} behavior="padding">
      {header}
      {title !== undefined ? (
        <View style={styles.top}>
          {onBack ? (
            <Pressable
              ref={backRef}
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              hitSlop={4}
              style={styles.hit}
            >
              <Icon name="back" color={color.forest} />
            </Pressable>
          ) : (
            <View style={styles.hit} />
          )}
          <Txt variant="strong" tone="forest" accessibilityRole="header" style={styles.topTitle}>
            {title}
          </Txt>
          <View style={styles.hit} />
        </View>
      ) : null}
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={
          atEnd
            ? () => {
                scroll.current?.scrollToEnd({ animated: false });
              }
            : undefined
        }
      >
        {children}
      </ScrollView>
      {dock ? (
        <View style={[styles.dock, { paddingBottom: 12 + (tabbed ? 0 : insets.bottom) }]}>{dock}</View>
      ) : !tabbed ? (
        <View style={{ height: insets.bottom }} />
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Space that pushes what follows to the foot of a short body (handoff 1's `.spacer`). */
export function Spacer() {
  return <View style={styles.spacer} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.cream },
  top: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 4,
    backgroundColor: color.surface,
    borderBottomWidth: 1,
    borderBottomColor: hairline.bar,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  hit: { width: touch, minHeight: touch, alignItems: "center", justifyContent: "center" },
  topTitle: { flex: 1, textAlign: "center" },
  scroll: { flex: 1 },
  body: { flexGrow: 1, padding: 16, gap: 12 },
  dock: {
    backgroundColor: color.surface,
    paddingTop: 12,
    paddingHorizontal: 16,
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: hairline.card,
  },
  spacer: { flexGrow: 1, minHeight: 16 },
});
