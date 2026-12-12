// A one-line text field as sheet 10a draws it ("Produit recherché"): the label above in bold, the
// field on the surface with the control's edge and radius 12, a forest ring when focused, a
// critical edge and the error under it when refused, the hint under it otherwise; and the search
// field of sheet 05 and B03's F11 ("Rechercher une zone"), with the magnifier before the words.
// When the field is refused, focus comes back to it (ux §03).
import { useId, useRef, useState, type ComponentRef } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { useFocusOnError } from "./a11y.ts";
import { Icon } from "./Icon.tsx";
import { color, font, radius, touch, type } from "./theme.ts";
import { Txt } from "./Txt.tsx";

type Props = {
  label: string;
  value: string;
  onChange: (text: string) => void;
  onSubmit?: () => void;
  error?: string | undefined;
  /** False when an earlier field of the form is invalid too: only the first takes the focus (ux §03). */
  focusOnError?: boolean | undefined;
  hint?: string | undefined;
  maxLength?: number;
  editable?: boolean;
  autoComplete?: TextInputProps["autoComplete"];
  textContentType?: TextInputProps["textContentType"];
  returnKeyType?: TextInputProps["returnKeyType"];
  /** "number-pad" for a count of units, "decimal-pad" for a pack's amount. */
  keyboardType?: TextInputProps["keyboardType"];
  /** Words shown in the empty field, as a frame draws them ("Quantité comptée"); the label still
   * names the field. */
  placeholder?: string | undefined;
  /** "words" for a name (the default), "sentences" for a note or a variant. */
  autoCapitalize?: TextInputProps["autoCapitalize"];
  /** What a screen reader says for the field when its label repeats on the screen ("Ouverture, Lundi
   * à samedi"); the label still shows. */
  spoken?: string | undefined;
  testID?: string;
};

export function TextField({
  label,
  value,
  onChange,
  onSubmit,
  error,
  focusOnError,
  hint,
  maxLength,
  editable = true,
  autoComplete,
  textContentType,
  returnKeyType = "next",
  keyboardType,
  placeholder,
  autoCapitalize = "words",
  spoken,
  testID,
}: Props) {
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const labelId = useId();
  useFocusOnError(error, input, focusOnError !== false);
  return (
    <View style={styles.stack}>
      <Txt variant="strong" nativeID={labelId}>
        {label}
      </Txt>
      <View style={[styles.ring, focused && !error && styles.ringOn]}>
        <TextInput
          ref={input}
          testID={testID}
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          editable={editable}
          maxLength={maxLength}
          autoComplete={autoComplete}
          textContentType={textContentType}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          placeholder={placeholder}
          placeholderTextColor={color.secondary}
          returnKeyType={returnKeyType}
          accessibilityLabel={spoken ?? label}
          {...(spoken ? {} : { accessibilityLabelledBy: labelId })}
          accessibilityHint={error ?? hint}
          style={[styles.field, styles.input, error ? styles.invalid : null]}
        />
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

/** The search field: the magnifier, then what's typed; its label is its placeholder's words. */
export function SearchField({
  label,
  value,
  onChange,
  onSubmit,
  maxLength,
  testID,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** The keyboard's search key: for a search sent only when asked (B05), not as the words change. */
  onSubmit?: (() => void) | undefined;
  maxLength?: number;
  testID?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.ring, focused && styles.ringOn]}>
      <View style={[styles.field, styles.row]}>
        <Icon name="search" color={color.ink} />
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChange}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          placeholder={label}
          placeholderTextColor={color.ink}
          maxLength={maxLength}
          accessibilityLabel={label}
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          style={[styles.input, styles.grow]}
        />
      </View>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12 },
  invalid: { borderWidth: 2, borderColor: color.critical },
  input: { ...type.body, fontFamily: font.regular, color: color.ink, padding: 0 },
  grow: { flex: 1, minWidth: 0 },
});
