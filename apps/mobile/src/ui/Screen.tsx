// A screen's frame as handoffs 0 and 1 draw it: an optional top bar (56 points, surface, a hairline
// below, the back chevron in a 48-point target, the title centred in forest), a body that scrolls
// with 16-point margins and 12 between blocks, and the action dock pinned above the safe area,
// keyboard and large text (ux §02, "Sticky actions respect safe areas, keyboard and large text").
// Expo's Android apps are edge-to-edge, so the window doesn't resize for the keyboard: the padding
// behaviour lifts the dock on both platforms (Expo's keyboard-handling guide).
import { createContext, useContext, useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "./Icon.tsx";
import { color, hairline, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** Set by the Lab for its "-bas" states: the body opens scrolled to its end, so the `app`
 * workflow's viewport shots show the foot of a long screen too. Nothing else sets it. */
export const OpensAtEnd = createContext(false);

/** Set by the Lab around each state (app/lab/[state].tsx): it holds the state's ready mark until
 * every hold is let go. Android shows a scrollable body's bar for a moment as it appears and after
 * each scroll, and a "-bas" body could be shot before its scroll to the end, so each run made a
 * new screenshot (docs/LIMITATIONS.md, 2026-12-10). In the Lab the body shows no bar, as it is at
 * rest, and a "-bas" body holds the mark until neither its content's height nor its own has
 * changed for `STILL_MS`, each change scrolling it to its end again, then scrolls to its end once
 * more on the settled layout and lets go `SETTLED_MS` later; `MOST_HELD_MS` after its first hold
 * it lets go anyway, so a body that never settles still gets its screenshot. Nothing else sets
 * it. */
export type LabHold = () => () => void;
export const InLab = createContext<LabHold | null>(null);
export const STILL_MS = 600;
export const SETTLED_MS = 200;
export const MOST_HELD_MS = 5000;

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
  /** Each new value scrolls the body to its end once laid out: a conversation's newest message, so
   * its latest words and its field are in view (ux §02's next action); content added above it, older
   * messages, leaves the body where the reader is. */
  endKey?: string | null | undefined;
};

export function Screen({ title, onBack, backLabel, header, dock, children, testID, tabbed, backRef, endKey }: Props) {
  const insets = useSafeAreaInsets();
  const atEnd = useContext(OpensAtEnd);
  const hold = useContext(InLab);
  const scroll = useRef<ScrollViewInstance>(null);
  const still = useStill(atEnd ? hold : null, scroll);
  const toEnd = atEnd
    ? () => {
        scroll.current?.scrollToEnd({ animated: false });
        still?.();
      }
    : undefined;
  const followed = useRef<string | null>(null);
  const follow = () => {
    toEnd?.();
    if (endKey && endKey !== followed.current) {
      followed.current = endKey;
      scroll.current?.scrollToEnd({ animated: false });
    }
  };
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
        showsVerticalScrollIndicator={hold === null}
        onContentSizeChange={follow}
        onLayout={toEnd}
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

/** For a "-bas" body in the Lab: a hold on the ready mark from the body's first effect. Once
 * `STILL_MS` have passed since the last scroll to the end, one more scroll to the end, and the
 * hold let go `SETTLED_MS` later: a scroll asked from a layout event can run on the native view
 * before it takes its new height (on `app/st2-lab-scroll`'s first run, two "-bas" states at 200 %
 * stopped short of their end), and only the last one counts. `MOST_HELD_MS` after the first hold,
 * a last scroll and the hold let go whatever happens. The returned function restarts the wait,
 * holding the mark again if it was let go. Outside the Lab, nothing. */
function useStill(hold: LabHold | null, scroll: RefObject<ScrollViewInstance | null>): (() => void) | null {
  const restart = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (hold === null) return;
    let release: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const letGo = () => {
      release?.();
      release = null;
    };
    const toEnd = () => {
      scroll.current?.scrollToEnd({ animated: false });
    };
    const wait = () => {
      if (over) return;
      release ??= hold();
      clearTimeout(timer);
      timer = setTimeout(() => {
        toEnd();
        timer = setTimeout(letGo, SETTLED_MS);
      }, STILL_MS);
    };
    const most = setTimeout(() => {
      over = true;
      clearTimeout(timer);
      toEnd();
      letGo();
    }, MOST_HELD_MS);
    restart.current = wait;
    wait();
    return () => {
      clearTimeout(timer);
      clearTimeout(most);
      restart.current = null;
      letGo();
    };
  }, [hold, scroll]);
  return hold === null ? null : () => restart.current?.();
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
