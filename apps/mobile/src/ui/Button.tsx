// Buttons as handoff 0's sheets 02a to 02c draw them (components-02a/b/c in design/reference/
// components/): 48-point minimum, radius 12, forest fill, surface outline or text only; pressed
// shows an inner ring and an underline; disabled is cream with a dashed edge, never colour alone
// (T49); busy shows the spinner beside the busy label, and says so to a screen reader (ux §03).
import type { ComponentRef, Ref } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { aloud } from "./aloud.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { color, radius, touch } from "./theme.ts";
import { HANG, Txt } from "./Txt.tsx";

type Props = {
  label: string;
  onPress?: () => void;
  kind?: "primary" | "secondary" | "text";
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  icon?: IconName;
  hint?: string;
  /** What a screen reader says when the words need their context (F16's "Voir cette demande",
   * one per card): "Voir la demande Téléviseur 43 pouces". */
  spoken?: string | undefined;
  /** It opens a list under it (the city, handoff 4's part 5 F24): whether the list is open. */
  expanded?: boolean | undefined;
  /** Refused, with why under it: the field's critical edge. */
  invalid?: boolean | undefined;
  testID?: string;
  /** For the reader's focus to come back to it (src/ui/a11y.ts `useFocusOnClose`). */
  ref?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
};

export function Button({
  label,
  onPress,
  kind = "primary",
  disabled,
  busy,
  busyLabel,
  icon,
  hint,
  spoken,
  expanded,
  invalid,
  testID,
  ref,
}: Props) {
  const inactive = Boolean(disabled) || Boolean(busy);
  return (
    <Pressable
      ref={ref}
      testID={testID}
      onPress={inactive ? undefined : onPress}
      // React Native's own `disabled` too, not only no handler: a held button doesn't answer a touch
      // as a button at all (and the testing library, like the phone, presses nothing through it).
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={aloud(busy && busyLabel ? busyLabel : (spoken ?? label))}
      accessibilityHint={hint === undefined ? undefined : aloud(hint)}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy), ...(expanded === undefined ? {} : { expanded }) }}
      style={({ pressed }) => [
        styles.base,
        styles[kind],
        disabled ? (kind === "text" ? styles.textDisabled : styles.disabled) : null,
        invalid ? styles.invalid : null,
        pressed && !inactive ? styles.pressedFill[kind] : null,
      ]}
    >
      {({ pressed }) => (
        <>
          {pressed && !inactive && kind !== "text" ? <View style={[styles.ring, styles.ringColor[kind]]} /> : null}
          {busy ? <ActivityIndicator color={kind === "primary" ? color.cream : color.forest} /> : null}
          {icon && !busy ? <Icon name={icon} size={20} color={labelColor(kind, disabled)} /> : null}
          {/* A label alone takes the button's whole row, its words centred in it: a full-width
              button's label laid out only as wide as its words still lost its last word on Android
              with HANG ("Accepter et" for "Accepter et enregistrer", B05's consent at 390 and 320).
              Beside an icon or the spinner it keeps its own width, so the pair stays centred. */}
          <Txt
            variant="strong"
            style={[
              { color: labelColor(kind, disabled), textAlign: "center", flexShrink: 1, flexGrow: icon || busy ? 0 : 1 },
              kind === "text" ? styles.textLabel : null,
              pressed && !inactive ? styles.underline : null,
              disabled && kind === "text" ? styles.strike : null,
            ]}
          >
            {/* HANG: on Android a label a pixel short of its box lost its last word ("Voir les produits du"). */}
            {(busy && busyLabel ? busyLabel : label) + HANG}
          </Txt>
        </>
      )}
    </Pressable>
  );
}

function labelColor(kind: NonNullable<Props["kind"]>, disabled?: boolean) {
  if (disabled) return color.secondary;
  return kind === "primary" ? color.cream : color.forest;
}

const styles = {
  ...StyleSheet.create({
    base: {
      minHeight: touch,
      minWidth: touch,
      borderRadius: radius.control,
      borderWidth: 1,
      // Said, not left out: Android keeps the dashed edge of a style that only drops it (docs/LIMITATIONS.md).
      borderStyle: "solid",
      paddingVertical: 8,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    primary: { backgroundColor: color.forest, borderColor: color.forest },
    secondary: { backgroundColor: color.surface, borderColor: color.forest },
    text: { backgroundColor: "transparent", borderColor: "transparent" },
    disabled: { backgroundColor: color.cream, borderColor: color.control, borderStyle: "dashed" },
    textDisabled: {},
    invalid: { borderWidth: 2, borderColor: color.critical },
    textLabel: { fontFamily: "SourceSans3_600SemiBold" },
    underline: { textDecorationLine: "underline" },
    strike: { textDecorationLine: "line-through" },
    ring: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.control - 1 },
  }),
  pressedFill: StyleSheet.create({
    primary: {},
    secondary: { backgroundColor: color.cream },
    text: { backgroundColor: color.cream, borderColor: color.forest, borderWidth: 2 },
  }),
  ringColor: StyleSheet.create({
    primary: { borderWidth: 3, borderColor: color.ink },
    secondary: { borderWidth: 2, borderColor: color.forest },
    text: {},
  }),
};
