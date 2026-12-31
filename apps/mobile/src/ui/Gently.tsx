// What moves on a page left open when others' payments change it (the founder's redesign of 29 December 2026, « The price
// should animate gently when a new tier is reached »; ADR-086): a bar that fills, a price that changes. Never as the page
// opens, and never for someone who asked their phone for less movement: the new value is then simply there. What changed
// is said in words by the page; the movement says nothing by itself (T49).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";

import { color, ground } from "./theme.ts";

const FILL_MS = 600;
const CHANGE_MS = 400;
const SOFTLY = Easing.out((at) => Easing.cubic(at));

/** Whether the phone asks for less movement; it's taken to until it has said. */
function useStillness(): boolean {
  const [still, setStill] = useState(true);
  useEffect(() => {
    let over = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((asked) => {
      if (!over) setStill(asked);
    });
    const listening = AccessibilityInfo.addEventListener("reduceMotionChanged", setStill);
    return () => {
      over = true;
      listening.remove();
    };
  }, []);
  return still;
}

/** Runs `move` each time `value` changes, but for the first: before the new one is drawn, so that it never shows and
 * leaves again to come in. */
function useOnChange(value: string | number, move: () => (() => void) | undefined) {
  const last = useRef(value);
  const latest = useRef(move);
  useLayoutEffect(() => {
    latest.current = move;
  });
  useLayoutEffect(() => {
    if (last.current === value) return undefined;
    last.current = value;
    return latest.current();
  }, [value]);
}

/** A bar filled from 0 to 1, for the eye: its words are beside it. */
export function FillBar({
  share,
  sunny = false,
  testID,
}: {
  share: number;
  /** On Accueil's plans, sunshine as the founder drew it: the count beside it says the same (T49). */
  sunny?: boolean;
  testID?: string;
}) {
  const still = useStillness();
  const [filled] = useState(() => new Animated.Value(share));
  useOnChange(share, () => {
    if (still) {
      filled.setValue(share);
      return undefined;
    }
    const moving = Animated.timing(filled, {
      toValue: share,
      duration: FILL_MS,
      easing: SOFTLY,
      useNativeDriver: false,
    });
    moving.start();
    return () => {
      moving.stop();
    };
  });
  return (
    <View
      style={styles.bar}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID={testID}
    >
      <Animated.View
        style={[
          styles.filled,
          sunny && styles.sunny,
          { width: filled.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) },
        ]}
      />
    </View>
  );
}

/** Its words come in softly each time `of` changes. */
export function Gently({ of, children }: { of: string; children: ReactNode }) {
  const still = useStillness();
  const [shown] = useState(() => new Animated.Value(1));
  useOnChange(of, () => {
    if (still) return undefined;
    shown.setValue(0);
    const moving = Animated.timing(shown, {
      toValue: 1,
      duration: CHANGE_MS,
      easing: SOFTLY,
      useNativeDriver: true,
    });
    moving.start();
    return () => {
      moving.stop();
      shown.setValue(1);
    };
  });
  return (
    <Animated.View
      style={{
        opacity: shown,
        transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { height: 10, borderRadius: 5, backgroundColor: ground.bar, overflow: "hidden" },
  filled: { height: 10, borderRadius: 5, backgroundColor: color.forest },
  sunny: { backgroundColor: color.sunshine },
});
