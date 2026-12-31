// How many, one press at a time: « − 3 + », as the drawing the founder approved on 30 December 2026 has it (ADR-098;
// docs/plans/stage-6-app-plan-pieces.md): the most pieces a buyer may take (M13), and how many one takes (B17).
// - Each button is its own 48-point target (T51). At the least and at the most, one is held, with a dashed edge (T49).
// - A press says the new number: a screen reader stays on the button that was pressed.
// - A number out of bounds stays as it is until the reader changes it: nothing is corrected behind their back.
import { useEffect, useRef, type ComponentRef } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";

import { useFocusOnAttempt } from "./a11y.ts";
import { aloud } from "./aloud.ts";
import { useStacked } from "./Card.tsx";
import { color, hairline, radius, touch } from "./theme.ts";
import { Room, Txt } from "./Txt.tsx";

type Props = {
  label: string;
  /** What the number does, under its label. */
  note: string;
  value: number;
  least?: number;
  most: number;
  onChange: (value: number) => void;
  /** Its buttons, by ear: « Une pièce de moins », « Une pièce de plus ». */
  less: string;
  more: string;
  /** Nothing can change now. */
  disabled?: boolean | undefined;
  /** Its page is in front. A number that changed under another page is said once the reader is back (src/ui/a11y.ts). */
  inFront?: boolean | undefined;
  /** What's to correct, with the form's count of presses: it takes the focus when it's the first one refused. */
  error?: string | undefined;
  attempt?: number | undefined;
  focusOnError?: boolean | undefined;
  testID: string;
};

export function Stepper({
  label,
  note,
  value,
  least = 1,
  most,
  onChange,
  less,
  more,
  disabled = false,
  inFront = true,
  error,
  attempt = 0,
  focusOnError = false,
  testID,
}: Props) {
  const stacked = useStacked();
  const words = useRef<ComponentRef<typeof View>>(null);
  useFocusOnAttempt(attempt, focusOnError, words);
  const said = useRef(value);
  useEffect(() => {
    if (!inFront || said.current === value) return;
    said.current = value;
    AccessibilityInfo.announceForAccessibility(aloud(`${String(value)}. ${note}`));
  }, [inFront, value, note]);
  const press = (to: number, held: boolean, spoken: string, id: string) => (
    <Pressable
      onPress={() => {
        onChange(to);
      }}
      disabled={held}
      accessibilityRole="button"
      accessibilityState={{ disabled: held }}
      accessibilityLabel={spoken}
      style={({ pressed }) => [styles.press, held && styles.held, pressed && styles.pressed]}
      testID={`${testID}-${id}`}
    >
      <View style={[styles.bar, held && styles.barHeld]} />
      {id === "more" ? <View style={[styles.bar, styles.upright, held && styles.barHeld]} /> : null}
    </Pressable>
  );
  return (
    <View style={error ? styles.refused : null}>
      <View style={[styles.row, stacked && styles.stacked, error ? styles.bare : null]}>
        <View
          ref={words}
          accessible
          accessibilityLabel={aloud(`${label}, ${String(value)}. ${note}`)}
          {...(error ? { accessibilityHint: aloud(error) } : {})}
          style={stacked ? undefined : styles.words}
          testID={testID}
        >
          <Txt variant="strong">
            {label}
            <Room />
          </Txt>
          <Txt variant="sub">
            {note}
            <Room />
          </Txt>
        </View>
        <View style={styles.group}>
          {press(value - 1, disabled || value <= least, less, "less")}
          <Txt variant="section" accessibilityRole="text" style={styles.value} testID={`${testID}-value`}>
            {String(value)}
          </Txt>
          {press(value + 1, disabled || value >= most, more, "more")}
        </View>
      </View>
      {error ? (
        <Txt variant="sub" tone="critical" style={styles.why} testID={`${testID}-error`}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    backgroundColor: color.surface,
  },
  stacked: { flexDirection: "column", alignItems: "flex-start" },
  words: { flex: 1, minWidth: 0 },
  group: { flexDirection: "row", alignItems: "center", gap: 8 },
  value: { minWidth: 28, textAlign: "center" },
  press: {
    width: touch,
    height: touch,
    borderWidth: 1.5,
    borderColor: color.forest,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
  },
  held: { borderStyle: "dashed", borderColor: color.control },
  pressed: { opacity: 0.7 },
  bar: { width: 18, height: 2.5, borderRadius: 2, backgroundColor: color.forest },
  upright: { position: "absolute", transform: [{ rotate: "90deg" }] },
  barHeld: { backgroundColor: color.control },
  // What a refused group of choices has (src/ui/Choice.tsx): its words stay inside the critical edge.
  refused: {
    gap: 4,
    paddingBottom: 12,
    borderWidth: 2,
    borderColor: color.critical,
    borderRadius: radius.card,
    backgroundColor: color.surface,
  },
  bare: { borderWidth: 0, paddingBottom: 4 },
  why: { paddingHorizontal: 16 },
});
