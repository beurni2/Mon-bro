// Choices as sheet 08 draws them ("Sélection et consentement"): a box beside its label (free and
// ticked: the forest box with its check), one choice of a list (the ring, then the forest disc
// with its check), and a filter chip (fully rounded, the forest edge and a check once chosen).
// Each is its own 48-point target (T51), says its role and state to a screen reader, and never
// shows its state by colour alone: the check and the edge carry it too (T49). B03 uses them for
// the zones (F11), the city (built from this sheet) and the interests (F12).
import { useRef, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { useFocusOnAttempt } from "./a11y.ts";
import { aloud } from "./aloud.ts";
import { useStacked } from "./Card.tsx";
import { Icon } from "./Icon.tsx";
import { color, font, radius, touch } from "./theme.ts";
import { Room, Txt } from "./Txt.tsx";

type Props = {
  label: string;
  checked: boolean;
  onPress: () => void;
  /** A second line under the label ("Localité non desservie"). */
  line?: string | undefined;
  /** What a screen reader also hears that a badge beside the row shows ("Boutique active"); for a
   * chip, what it hears in place of a short label ("kilogrammes" for "kg"). */
  spoken?: string | undefined;
  /** A chip or a row held while its form can't change. */
  disabled?: boolean | undefined;
  /** A chip that is one choice of several (M07 / Variante et état's condition) says so. */
  role?: "checkbox" | "radio" | undefined;
  testID?: string | undefined;
};

/** `error`, with the form's count of submits (`attempt`): refused unticked, the box is drawn in a
 * group on the critical edge with the reason inside (handoff 4's part 6, F13), and takes the focus
 * when it's the first refused (`focusOnError`; ux §03). */
export function CheckRow({
  label,
  checked,
  onPress,
  spoken,
  disabled,
  error,
  attempt,
  focusOnError,
  children,
  end,
  testID,
}: Props & {
  error?: string | undefined;
  attempt?: number | undefined;
  focusOnError?: boolean | undefined;
  /** What's drawn beside the box in place of the label, which a screen reader still hears (M08's line:
   * its product, its price and where it stands). */
  children?: ReactNode;
  /** The box after what it's for, at the line's end. */
  end?: boolean | undefined;
}) {
  const row = useRef<ComponentRef<typeof Pressable>>(null);
  const group = useRef<ComponentRef<typeof View>>(null);
  useFocusOnAttempt(attempt ?? 0, Boolean(error) && focusOnError !== false, row, group);
  const box = (
    <Pressable
      ref={row}
      onPress={onPress}
      {...(disabled ? { disabled: true } : {})}
      accessibilityRole="checkbox"
      accessibilityState={disabled ? { checked, disabled: true } : { checked }}
      accessibilityLabel={aloud(spoken ?? label)}
      {...(error ? { accessibilityHint: aloud(error) } : {})}
      testID={testID}
      style={[styles.row, children ? styles.top : null, end ? styles.end : null]}
    >
      <View style={[styles.box, checked && styles.on]}>
        {checked ? <Icon name="check" size={18} color={color.cream} /> : null}
      </View>
      {children ? <View style={styles.label}>{children}</View> : <Txt style={styles.label}>{label}</Txt>}
    </Pressable>
  );
  // The group stays mounted while its form counts submits, so the box keeps its focus as the error
  // comes and goes.
  if (attempt === undefined) return box;
  return (
    <View ref={group} style={error ? styles.refused : null}>
      {box}
      {error ? (
        <Txt variant="sub" tone="critical" testID={testID === undefined ? undefined : `${testID}-error`}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

/** `amount`: a sum at the row's end, in the strong style (handoff 8's F13); under the label at large text. */
export function RadioRow({
  label,
  checked,
  onPress,
  line,
  amount,
  spoken,
  disabled,
  testID,
}: Props & { amount?: { text: string; spoken: string } | null }) {
  const stacked = useStacked();
  const sum = amount ? (
    <Txt variant="strong">
      {amount.text}
      <Room />
    </Txt>
  ) : null;
  return (
    <Pressable
      onPress={onPress}
      {...(disabled ? { disabled: true } : {})}
      accessibilityRole="radio"
      accessibilityState={disabled ? { checked, disabled: true } : { checked }}
      accessibilityLabel={aloud([label, amount?.spoken, line, spoken].filter(Boolean).join(", "))}
      testID={testID}
      style={styles.row}
    >
      <View style={[styles.disc, checked && styles.on]}>
        {checked ? <Icon name="check" size={16} color={color.cream} /> : null}
      </View>
      <View style={styles.label}>
        <Txt>{label}</Txt>
        {line ? <Txt variant="sub">{line}</Txt> : null}
        {stacked ? sum : null}
      </View>
      {stacked ? null : sum}
    </Pressable>
  );
}

export function Chip({ label, checked, onPress, spoken, disabled, role = "checkbox", testID }: Props) {
  return (
    <Pressable
      onPress={onPress}
      {...(disabled ? { disabled: true } : {})}
      accessibilityRole={role}
      accessibilityState={disabled ? { checked, disabled: true } : { checked }}
      accessibilityLabel={aloud(spoken ?? label)}
      testID={testID}
      style={({ pressed }) => [styles.chip, checked && styles.chipOn, pressed && styles.pressed]}
    >
      {checked ? <Icon name="check" size={18} color={color.forest} /> : null}
      <Txt variant="strong" tone={checked ? "forest" : "ink"} style={styles.chipLabel}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touch + 8, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8 },
  /** Several lines beside the box: it sits at the first. */
  top: { alignItems: "flex-start" },
  end: { flexDirection: "row-reverse" },
  box: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: color.control,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  disc: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: color.control,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  on: { backgroundColor: color.forest, borderColor: color.forest },
  // The frames' `.fieldgroup.invalid`.
  refused: {
    gap: 4,
    padding: 12,
    borderWidth: 2,
    borderColor: color.critical,
    borderRadius: radius.control,
    backgroundColor: color.surface,
  },
  label: { flex: 1, minWidth: 0 },
  chip: {
    minHeight: touch,
    minWidth: touch,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "100%",
  },
  chipOn: { borderWidth: 3, borderColor: color.forest, paddingHorizontal: 14 },
  chipLabel: { fontFamily: font.semibold, flexShrink: 1 },
  pressed: { opacity: 0.85 },
});
