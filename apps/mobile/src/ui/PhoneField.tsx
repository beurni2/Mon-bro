// The phone number field (handoff 1's B02 / Numéro, F04, which settles handoff 0's D2): the +226
// prefix labelled beside the digits, which show in pairs as they're typed; paste and autofill
// accepted with or without the prefix (ux §04). No `maxLength`: a pasted "+226 70 00 00 27" is
// longer than the field's eight digits, and `nationalDigits` keeps the number from it. When the
// number is refused, focus comes back to the field (ux §03).
import { type ComponentRef, type RefObject, useId, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { useFocusOnError } from "./a11y.ts";
import { nationalDigits, pairs } from "./fields.ts";
import { color, font, radius, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

type Props = {
  label: string;
  country: string;
  countryLabel: string;
  value: string;
  onChange: (digits: string) => void;
  onSubmit?: () => void;
  error?: string | undefined;
  /** False when an earlier field of the form is invalid too: only the first takes the focus (ux §03). */
  focusOnError?: boolean | undefined;
  /** The form's count of submits: the first refused field takes the focus on each, drawn again included. */
  attempt?: number | undefined;
  hint?: string | undefined;
  autoFocus?: boolean;
  /** Off while what was typed is being sent. */
  editable?: boolean;
  /** For a screen that puts the focus back in the field ("Modifier mon numéro", F03). */
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  testID?: string;
};

export function PhoneField({
  label,
  country,
  countryLabel,
  value,
  onChange,
  onSubmit,
  error,
  focusOnError,
  attempt,
  hint,
  autoFocus,
  editable = true,
  inputRef,
  testID,
}: Props) {
  const [focused, setFocused] = useState(Boolean(autoFocus));
  const own = useRef<ComponentRef<typeof TextInput>>(null);
  const input = inputRef ?? own;
  const block = useRef<ComponentRef<typeof View>>(null);
  const labelId = useId();
  useFocusOnError(error, input, focusOnError !== false, attempt, block);
  return (
    <View ref={block} collapsable={false} style={styles.stack}>
      <Txt variant="strong" nativeID={labelId}>
        {label}
      </Txt>
      <View style={[styles.ring, focused && !error && styles.ringOn]}>
        <View style={[styles.field, error ? styles.invalid : null]}>
          <Txt variant="fine" accessibilityLabel={countryLabel}>
            {country}
          </Txt>
          <TextInput
            ref={input}
            testID={testID}
            value={pairs(value)}
            onChangeText={(text) => {
              onChange(nationalDigits(text));
            }}
            onSubmitEditing={onSubmit}
            onFocus={() => {
              setFocused(true);
            }}
            onBlur={() => {
              setFocused(false);
            }}
            autoFocus={autoFocus}
            editable={editable}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            returnKeyType="next"
            accessibilityLabel={label}
            accessibilityLabelledBy={labelId}
            accessibilityHint={error ?? hint}
            style={styles.input}
          />
        </View>
      </View>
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
  ring: { borderRadius: radius.control + 4, borderWidth: 2, borderColor: "transparent", padding: 2, margin: -4 },
  ringOn: { borderColor: color.forest },
  field: {
    minHeight: touch,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  invalid: { borderWidth: 2, borderColor: color.critical },
  input: {
    flexGrow: 1,
    minWidth: 120,
    fontFamily: font.semibold,
    fontSize: 20,
    lineHeight: 26,
    color: color.ink,
    fontVariant: ["tabular-nums"],
    padding: 0,
  },
});
