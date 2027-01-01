// A one-line text field as sheet 10a draws it ("Produit recherché"): the label above in bold, the
// field on the surface with the control's edge and radius 12, a forest ring when focused, a
// critical edge and the error under it when refused, the hint under it otherwise; and the search
// field of sheet 05 and B03's F11 ("Rechercher une zone"), with the magnifier before the words.
// When the field is refused, focus comes back to it (ux §03). B06 (part 4b) adds the buyer's
// description on several lines, a unit written after the figures ("150 000 F CFA", F06), and a hint
// kept under the error (F09: "Saisis un montant entier en F CFA.").
import { useEffect, useId, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { useFocusOnError } from "./a11y.ts";
import { aloud } from "./aloud.ts";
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
  /** The form's count of submits: on each, the field takes the focus again if it's the first refused. */
  attempt?: number | undefined;
  hint?: string | undefined;
  /** A hint the page shows elsewhere: a screen reader hears it with the field. */
  heardHint?: string | undefined;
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
  /** False for words searched as typed, which the keyboard would rewrite: a zone's name (« Gounghin »,
   * « Pissy »). */
  autoCorrect?: boolean | undefined;
  /** What a screen reader says for the field when its label repeats on the screen ("Ouverture, Lundi
   * à samedi"); the label still shows. */
  spoken?: string | undefined;
  /** Several lines, for a note (B06's description). */
  multiline?: boolean | undefined;
  /** 112 points before it grows, where a note has 96 (part 5's F11 to F14: B24's comment). */
  tall?: boolean | undefined;
  /** A multiline field in a dock: it grows to four lines, then scrolls its words. */
  bounded?: boolean | undefined;
  /** The label is only heard: the words written inside it say it (M13's prices). */
  labelHeard?: boolean | undefined;
  /** Words written before what's typed, inside the field (M13's « À partir de »). */
  prefix?: string | undefined;
  /** The unit written after what's typed, inside the field ("F CFA", "pouces"). */
  suffix?: string | undefined;
  /** The hint stays under the error, as F09 draws it. */
  hintWithError?: boolean | undefined;
  /** A line between the label and the field (F06: "Ton budget reste privé." beside the budget). */
  note?: ReactNode;
  /** Held as sent while a send's answer is unknown (handoff 4's part 3, F15, F34, F38): the words
   * stay readable in a dashed field that takes no typing, so a retry sends the same thing; or a
   * search with nothing to search, its list not read (part 5's F23). */
  held?: boolean | undefined;
  /** The field appears where a button was (B30's « Ajouter une précision »): a screen reader's focus goes
   * to it (T51), the keyboard left closed. */
  opens?: boolean | undefined;
  /** A short count already filled in (B22's quantity): touched, it's selected, so a figure takes its place. */
  selectsAll?: boolean | undefined;
  testID?: string;
};

export function TextField({
  label,
  value,
  onChange,
  onSubmit,
  error,
  focusOnError,
  attempt,
  hint,
  heardHint,
  maxLength,
  editable = true,
  autoComplete,
  textContentType,
  returnKeyType = "next",
  keyboardType,
  placeholder,
  autoCapitalize = "words",
  autoCorrect,
  spoken,
  multiline,
  tall,
  bounded,
  labelHeard,
  prefix,
  suffix,
  hintWithError,
  note,
  held,
  opens,
  selectsAll,
  testID,
}: Props) {
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const block = useRef<ComponentRef<typeof View>>(null);
  const labelId = useId();
  useFocusOnError(error, input, focusOnError !== false, attempt, block);
  useEffect(() => {
    if (opens && input.current) AccessibilityInfo.sendAccessibilityEvent(input.current, "focus");
  }, [opens]);
  // With a unit after the figures, the field is heard with it ("Budget total…, francs CFA"): the unit's
  // own text is hidden from the reader, so it isn't heard apart.
  const heard = suffix ? aloud(`${spoken ?? label}, ${suffix}`) : (spoken ?? (labelHeard ? label : undefined));
  const under = error && hintWithError && hint ? `${error} ${hint}` : (error ?? hint ?? heardHint);
  const said = under === undefined ? undefined : aloud(under);
  const boxed = suffix !== undefined || prefix !== undefined;
  return (
    <View ref={block} collapsable={false} style={styles.stack}>
      {labelHeard ? null : (
        <Txt variant="strong" nativeID={labelId}>
          {label}
        </Txt>
      )}
      {note}
      <View style={[styles.ring, focused && !error && styles.ringOn]}>
        <Pressable
          onPress={() => input.current?.focus()}
          accessible={false}
          disabled={!boxed}
          style={boxed ? [styles.field, styles.row, styles.unitRow, error ? styles.invalid : null] : undefined}
        >
          {prefix ? (
            <Txt style={styles.shrink} importantForAccessibility="no" accessibilityElementsHidden>
              {prefix}
            </Txt>
          ) : null}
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
            editable={editable && !held}
            maxLength={maxLength}
            selectTextOnFocus={selectsAll}
            autoComplete={autoComplete}
            textContentType={textContentType}
            autoCapitalize={autoCapitalize}
            {...(autoCorrect === undefined ? {} : { autoCorrect })}
            keyboardType={keyboardType}
            placeholder={placeholder}
            placeholderTextColor={color.secondary}
            returnKeyType={returnKeyType}
            accessibilityLabel={heard ?? label}
            {...(heard ? {} : { accessibilityLabelledBy: labelId })}
            accessibilityHint={said}
            multiline={multiline}
            {...(multiline ? { textAlignVertical: "top" as const, scrollEnabled: bounded === true } : {})}
            style={
              boxed
                ? [styles.input, styles.figures]
                : [
                    styles.field,
                    styles.input,
                    multiline && styles.multiline,
                    tall && styles.tall,
                    bounded && styles.bounded,
                    held ? styles.held : null,
                    error ? styles.invalid : null,
                  ]
            }
          />
          {/* The unit right after the figures, as F06 writes "150 000 F CFA". */}
          {suffix ? (
            <Txt style={styles.shrink} importantForAccessibility="no" accessibilityElementsHidden>
              {suffix}
            </Txt>
          ) : null}
        </Pressable>
      </View>
      {error ? (
        <Txt variant="sub" tone="critical">
          {error}
        </Txt>
      ) : null}
      {hint && (!error || hintWithError) ? <Txt variant="sub">{hint}</Txt> : null}
    </View>
  );
}

/** The words a person searches with in their own words (B05, M07's guided search; handoff 4's part 1,
 * F01 to F11 and F21): the field grows to show all of them, with no magnifier, and the keyboard's
 * search key sends them, never a new line. Its label is its placeholder's words. */
export function WordsBox({
  label,
  value,
  onChange,
  onSubmit,
  maxLength,
  autoFocus = false,
  example,
  error,
  attempt,
  block,
  testID,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** What such words look like, while there are none; else its label's words. */
  example?: string | undefined;
  /** The keyboard's search key: the words go when asked, never as they change. */
  onSubmit?: (() => void) | undefined;
  maxLength?: number;
  /** The keyboard comes with the page: nothing is typed yet, and typing is what the page is for. */
  autoFocus?: boolean | undefined;
  /** Why the words are refused, which its page writes under it: they take the focus at each try (T51). */
  error?: string | undefined;
  attempt?: number | undefined;
  /** The words with their label and why they're refused, kept in view then. */
  block?: RefObject<ComponentRef<typeof View> | null> | undefined;
  testID?: string;
}) {
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useFocusOnError(error, input, true, attempt, block);
  return (
    <View style={[styles.ring, focused && !error && styles.ringOn]}>
      <TextInput
        ref={input}
        testID={testID}
        value={value}
        onChangeText={onChange}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        placeholder={example ?? label}
        placeholderTextColor={example === undefined ? color.ink : color.secondary}
        maxLength={maxLength}
        autoFocus={autoFocus}
        accessibilityLabel={label}
        {...(error ? { accessibilityHint: error } : {})}
        autoCorrect={false}
        returnKeyType="search"
        multiline
        submitBehavior="submit"
        onSubmitEditing={onSubmit}
        textAlignVertical="top"
        scrollEnabled={false}
        style={[styles.field, styles.input, error ? styles.invalid : null]}
      />
    </View>
  );
}

/** The search field: the magnifier, then what's typed; its label is its placeholder's words. The words
 * wrap, so the hint is never cut on a narrow phone or at 200 % (T51); the keyboard's search key still
 * closes it, never a new line, and a pasted one is a space. */
export function SearchField({
  label,
  value,
  onChange,
  onSubmit,
  maxLength,
  autoFocus = false,
  code = false,
  after,
  testID,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** The keyboard's search key: for a search sent only when asked (B05), not as the words change. */
  onSubmit?: (() => void) | undefined;
  maxLength?: number;
  /** The keyboard comes with the page: searching is what it's for. */
  autoFocus?: boolean | undefined;
  /** A number read off a phone: capitals, and nothing the keyboard remembers. */
  code?: boolean | undefined;
  /** A control at the field's end, on its first line: the microphone (B10). */
  after?: ReactNode;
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
          onChangeText={(text) => {
            onChange(text.replace(/\s*[\r\n]+\s*/gu, " "));
          }}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          placeholder={label}
          placeholderTextColor={color.ink}
          maxLength={maxLength}
          autoFocus={autoFocus}
          accessibilityLabel={label}
          autoCorrect={false}
          autoCapitalize={code ? "characters" : "sentences"}
          autoComplete={code ? "off" : undefined}
          returnKeyType="search"
          multiline
          submitBehavior="blurAndSubmit"
          onSubmitEditing={onSubmit}
          scrollEnabled={false}
          style={[styles.input, styles.grow]}
        />
        {after}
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
    borderStyle: "solid",
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12 },
  invalid: { borderWidth: 2, borderColor: color.critical },
  held: { borderStyle: "dashed", backgroundColor: color.cream },
  multiline: { minHeight: 96 },
  tall: { minHeight: 112 },
  bounded: { maxHeight: 128 },
  // A field with its unit: the figures as wide as they are, the unit after them, the whole box
  // focusing the field.
  unitRow: { gap: 4, paddingHorizontal: 16 },
  figures: { minWidth: 12, maxWidth: "80%" },
  shrink: { flexShrink: 1 },
  input: { ...type.body, fontFamily: font.regular, color: color.ink, padding: 0 },
  grow: { flex: 1, minWidth: 0 },
});
