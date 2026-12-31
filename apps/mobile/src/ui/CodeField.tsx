// The six-digit code (handoff 1's B02 / Code, F05 to F07, F09; handoff 2's F04 and F05): one logical
// input over six cells, so a pasted or autofilled code fills them at once (ux §22, "Each segmented
// input accepts paste as one logical value"). The buyer's code is masked, as handoff 2's notes say
// ("la présentation masquée de handoff 1 pour le code acheteur") and the frames' own script writes
// each cell (`value[i] ? '•' : '–'`): a typed digit shows a dot, an empty cell a dash. Studio's code
// shows its digits (handoff 2's answer to question 3). The field tells a screen reader how many
// digits are typed; whether TalkBack also reads the digits from the input under the cells is to
// check on a phone. Focus rings the group in forest; invalid
// rings it and edges the cells in critical red, with the reason below (F06), and takes focus back
// (ux §03). The input under the cells is nearly transparent rather than invisible, so iOS still
// offers the code from the SMS and VoiceOver still reaches it (to check on a phone).
import { type ComponentRef, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { useFocusOnError } from "./a11y.ts";
import { digitsOnly } from "./fields.ts";
import { color, font, radius } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** The frames' cell marks: U+2013 for an empty cell, U+2022 for a typed digit. */
const EMPTY = "\u2013";
const TYPED = "\u2022";

type Props = {
  label: string;
  value: string;
  onChange: (code: string) => void;
  error?: string | undefined;
  hint?: string | undefined;
  progressLabel: (count: number) => string;
  autoFocus?: boolean;
  /** Off while what was typed is being sent, or has to stay as it was sent. */
  editable?: boolean;
  testID?: string;
};

export function CodeField({
  label,
  value,
  onChange,
  error,
  hint,
  progressLabel,
  autoFocus,
  editable = true,
  testID,
}: Props) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(Boolean(autoFocus));
  const block = useRef<ComponentRef<typeof View>>(null);
  useFocusOnError(error, input, true, undefined, block);
  const cells = Array.from({ length: 6 }, (_, i) => value[i] ?? "");
  return (
    <View ref={block} collapsable={false} style={styles.stack}>
      <Txt variant="strong">{label}</Txt>
      <Pressable
        onPress={() => input.current?.focus()}
        accessible={false}
        style={[styles.ring, error ? styles.ringError : focused ? styles.ringOn : null]}
      >
        <View style={styles.cells} importantForAccessibility="no-hide-descendants">
          {cells.map((digit, i) => (
            <View
              key={i}
              style={[
                styles.cell,
                error ? styles.invalid : null,
                focused && i === value.length && !error ? styles.next : null,
              ]}
            >
              {/* The frames' `.digit` takes the body's size and weight. */}
              <Txt accessible={false}>{digit === "" ? EMPTY : TYPED}</Txt>
            </View>
          ))}
        </View>
        <TextInput
          ref={input}
          testID={testID}
          value={value}
          onChangeText={(text) => {
            onChange(digitsOnly(text, 6));
          }}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          autoFocus={autoFocus}
          editable={editable}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          caretHidden
          accessibilityLabel={label}
          accessibilityValue={{ text: progressLabel(value.length) }}
          accessibilityHint={error ?? hint}
          style={styles.hidden}
        />
      </Pressable>
      {error ? (
        <Txt variant="sub" tone="critical">
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="sub">{hint}</Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  ring: { borderRadius: radius.control, borderWidth: 2, borderColor: "transparent", padding: 2, margin: -4 },
  ringOn: { borderColor: color.forest },
  ringError: { borderColor: color.critical },
  cells: { flexDirection: "row", gap: 4 },
  cell: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: 8,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  next: { borderWidth: 2, borderColor: color.forest },
  invalid: { borderColor: color.critical },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.01, color: "transparent", fontFamily: font.regular },
});
