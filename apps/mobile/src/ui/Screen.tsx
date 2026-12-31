// A screen's frame as handoffs 0 and 1 draw it: an optional top bar (56 points, surface, a hairline
// below, the back chevron in a 48-point target, the title centred in forest), a body that scrolls
// with 16-point margins and 12 between blocks, and the action dock pinned above the safe area,
// keyboard and large text (ux §02, "Sticky actions respect safe areas, keyboard and large text").
// Expo's Android apps are edge-to-edge, so the window doesn't resize for the keyboard: the padding
// behaviour lifts the dock on both platforms (Expo's keyboard-handling guide).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefCallback,
  type RefObject,
} from "react";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BringToTop, InView } from "./a11y.ts";
import { Foot, useFoot } from "./Growing.tsx";
import { Icon } from "./Icon.tsx";
import { LAID_OUT_MS } from "./News.tsx";
import { color, hairline, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** Set by the Lab for its "-bas" states: the body opens scrolled to its end, so the `app`
 * workflow's viewport shots show the foot of a long screen too. Nothing else sets it. */
export const OpensAtEnd = createContext(false);

/** Set by the Lab for a state whose subject sits in the middle of a long body (a report's panel
 * under one message of a conversation): the body opens scrolled so that the block given
 * `useLabAnchor`'s ref sits at its top, held like a "-bas" body until still, so the `app`
 * workflow's shots show that block at every display. Nothing else sets it. */
export const OpensAtAnchor = createContext(false);

/** A laid-out view, as a ref holds it. */
type Host = ComponentRef<typeof View>;

/** Where a body opened at its anchor keeps the anchored block. */
const AnchorSink = createContext<RefCallback<Host> | null>(null);

/** In a Lab state opened at its anchor (`OpensAtAnchor`), the ref that marks the block the body
 * opens at; anywhere else, undefined, so the app itself never measures or scrolls for it. */
export function useLabAnchor(): RefCallback<Host> | undefined {
  return useContext(AnchorSink) ?? undefined;
}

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
/** The Lab state's ready mark (`lab-ready-<id>`) once it shows, for a window of its own over the
 * screen to carry too (src/ui/Sheet.tsx); undefined anywhere else. */
export const LabMark = createContext<string | undefined>(undefined);
export const STILL_MS = 600;
export const SETTLED_MS = 200;
export const MOST_HELD_MS = 5000;

type Props = {
  title?: string;
  onBack?: () => void;
  backLabel?: string;
  /** At the right of the top bar: the heart that keeps the page's pack or shop (handoff 6's F03). */
  action?: ReactNode;
  header?: ReactNode;
  dock?: ReactNode;
  children: ReactNode;
  testID?: string;
  /** The body on the surface, not on cream: a page led by a photo, as the founder's mockups draw them (ADR-086). */
  plain?: boolean;
  /** Under a tab bar, the bottom inset belongs to the tab bar. */
  tabbed?: boolean;
  /** The back chevron, for a screen that returns the reader's focus to it. */
  backRef?: RefObject<ComponentRef<typeof Pressable> | null> | undefined;
  /** Each new value scrolls the body to its end once laid out: a conversation's newest message, so
   * its latest words and its field are in view (ux §02's next action); content added above it, older
   * messages, leaves the body where the reader is. */
  endKey?: string | null | undefined;
  /** The dock holds the field written under the body (a conversation's reply): when the body's room
   * changes (the keyboard, the field growing), what was at its foot stays there, so the message
   * being answered isn't pushed out of view. False while the dock is without it: where the reader is
   * is still followed, for its return. */
  keepsFoot?: boolean | undefined;
};

export function Screen({
  title,
  onBack,
  backLabel,
  action,
  header,
  dock,
  children,
  testID,
  plain,
  tabbed,
  backRef,
  endKey,
  keepsFoot,
}: Props) {
  const insets = useSafeAreaInsets();
  const anchored = useContext(OpensAtAnchor);
  const atEnd = useContext(OpensAtEnd) && !anchored;
  const hold = useContext(InLab);
  const scroll = useRef<ScrollViewInstance>(null);
  const inner = useRef<Host>(null);
  const anchor = useRef<Host | null>(null);
  const placed = atEnd || anchored;
  const still = useStill(placed ? hold : null, scroll, anchored ? inner : null, anchor);
  const toPlace = placed
    ? () => {
        place(scroll, anchored ? { inner, anchor } : null);
        still?.();
      }
    : undefined;
  const { sought, roomed, leave } = useSought(scroll, inner);
  const bring = useCallback(
    (block: Host) => {
      leave();
      place(scroll, { inner, anchor: { current: block } });
    },
    [leave],
  );
  const { watching, listen, measured } = useFoot();
  const foot = useRef<{ room: number | null; y: number }>({ room: null, y: 0 });
  /** The body's new room: what sat at its foot kept there (`keepsFoot`). */
  const resized = (room: number) => {
    const { room: was, y } = foot.current;
    foot.current.room = room;
    if (!keepsFoot || placed || was === null || was === room) return;
    // Kept as asked, past the ends too: the room given back later returns the body where it was.
    foot.current.y = y + was - room;
    scroll.current?.scrollTo({ y: Math.max(0, foot.current.y), animated: false });
  };
  const followed = useRef<string | null>(null);
  const follow = () => {
    toPlace?.();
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
          {action ?? <View style={styles.hit} />}
        </View>
      ) : null}
      <ScrollView
        ref={scroll}
        innerViewRef={inner}
        style={[styles.scroll, plain && styles.plain]}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={hold === null}
        onContentSizeChange={(_, height) => {
          follow();
          measured({ height });
        }}
        onLayout={(event) => {
          toPlace?.();
          const room = event.nativeEvent.layout.height;
          if (keepsFoot !== undefined) resized(room);
          measured({ room });
          roomed(room);
        }}
        onScrollBeginDrag={leave}
        {...(keepsFoot !== undefined || watching
          ? {
              onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
                const { y } = event.nativeEvent.contentOffset;
                foot.current.y = y;
                measured({ y });
              },
              scrollEventThrottle: 16,
            }
          : {})}
      >
        <Foot.Provider value={listen}>
          <BringToTop.Provider value={bring}>
            <InView.Provider value={placed ? null : sought}>
              {anchored && hold !== null ? (
                <AnchorSink.Provider
                  value={(node) => {
                    anchor.current = node;
                  }}
                >
                  {children}
                </AnchorSink.Provider>
              ) : (
                children
              )}
            </InView.Provider>
          </BringToTop.Provider>
        </Foot.Provider>
      </ScrollView>
      {dock ? (
        <View style={[styles.dock, { paddingBottom: 12 + (tabbed ? 0 : insets.bottom) }]}>{dock}</View>
      ) : !tabbed ? (
        <View style={[{ height: insets.bottom }, plain && styles.plain]} />
      ) : null}
    </KeyboardAvoidingView>
  );
}

export type Anchor = { inner: RefObject<Host | null>; anchor: RefObject<Host | null> };

/** A body's scroll to its end or to a block's top (12 points above it, the body's gap): where a Lab
 * state's shots look, and a form's first refused group (`BringToTop`). The block is measured in the
 * body's content each time since what lies above it may still be laying out. A block not yet laid out
 * leaves the body where it is. */
export function place(scroll: RefObject<ScrollViewInstance | null>, at: Anchor | null) {
  const body = scroll.current;
  if (!body) return;
  if (at === null) {
    body.scrollToEnd({ animated: false });
    return;
  }
  const block = at.anchor.current;
  const content = at.inner.current;
  if (!block || !content) return;
  block.measureLayout(
    content,
    (_x, y) => {
      body.scrollTo({ y: Math.max(0, y - 12), animated: false });
    },
    () => undefined,
  );
}

/** Moves a body no more than it takes to show the whole of a block, 12 points of its gap kept: nothing when it's
 * already in view. One taller than the body's room shows its foot, where a field's error is, and stays wherever
 * its foot is in view. */
export function show(scroll: RefObject<ScrollViewInstance | null>, inner: RefObject<Host | null>, block: Host) {
  const body = scroll.current;
  const content = inner.current;
  if (!body || !content) return;
  body.measureInWindow((_x, top, _width, room) => {
    // The keyboard and a tall bar left the body nothing: there's nowhere to show it.
    if (room <= 0) return;
    block.measureInWindow((_left, y, _wide, height) => {
      const tall = height + 12 > room;
      const under = y + height > top + room;
      if (!under && (tall ? y + height > top : y >= top)) return;
      block.measureLayout(
        content,
        (_l, at) => {
          body.scrollTo({ y: Math.max(0, under || tall ? at + height + 12 - room : at - 12), animated: false });
        },
        () => undefined,
      );
    });
  });
}

/** The block a body keeps in view (`InView`): looked for once the page is laid out with its words, and again each
 * time the body loses room, as the keyboard comes. Another field taking the focus ends it: the page is that one's. */
function useSought(scroll: RefObject<ScrollViewInstance | null>, inner: RefObject<Host | null>) {
  const block = useRef<Host | null>(null);
  /** What had the focus then: the refused field. */
  const holder = useRef<unknown>(null);
  const room = useRef(0);
  const looking = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const look = useCallback(() => {
    clearTimeout(looking.current);
    if (block.current === null) return;
    looking.current = setTimeout(() => {
      if (TextInput.State.currentlyFocusedInput() !== holder.current) block.current = null;
      if (block.current) show(scroll, inner, block.current);
    }, LAID_OUT_MS);
  }, [scroll, inner]);
  const roomed = useCallback(
    (now: number) => {
      const less = now < room.current;
      room.current = now;
      if (less) look();
    },
    [look],
  );
  const leave = useCallback(() => {
    block.current = null;
    clearTimeout(looking.current);
  }, []);
  const sought = useCallback(
    (one: Host) => {
      block.current = one;
      holder.current = TextInput.State.currentlyFocusedInput();
      look();
      return () => {
        if (block.current === one) leave();
      };
    },
    [look, leave],
  );
  return { sought, roomed, leave };
}

/** For a "-bas" body in the Lab, or one opened at its anchor: a hold on the ready mark from the
 * body's first effect. Once `STILL_MS` have passed since the last scroll to its place, one more
 * scroll there, and the hold let go `SETTLED_MS` later: a scroll asked from a layout event can run on the native view
 * before it takes its new height (on `app/st2-lab-scroll`'s first run, two "-bas" states at 200 %
 * stopped short of their end), and only the last one counts. `MOST_HELD_MS` after the first hold,
 * a last scroll and the hold let go whatever happens. The returned function restarts the wait,
 * holding the mark again if it was let go. Outside the Lab, nothing. */
function useStill(
  hold: LabHold | null,
  scroll: RefObject<ScrollViewInstance | null>,
  inner: RefObject<Host | null> | null,
  anchor: RefObject<Host | null>,
): (() => void) | null {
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
    const at = inner === null ? null : { inner, anchor };
    const toPlace = () => {
      place(scroll, at);
    };
    const wait = () => {
      if (over) return;
      release ??= hold();
      clearTimeout(timer);
      timer = setTimeout(() => {
        toPlace();
        timer = setTimeout(letGo, SETTLED_MS);
      }, STILL_MS);
    };
    const most = setTimeout(() => {
      over = true;
      clearTimeout(timer);
      toPlace();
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
  }, [hold, scroll, inner, anchor]);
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
  plain: { backgroundColor: color.surface },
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
