// A field that opens its choices under it (M07's filters and a card's availability, slice 3a;
// B06's minimum warranty, part 4b): the field shows the choice made, behind the chevron, and opens
// its choices under it, as one list of radio rows in a card (handoff 4's part 6, R04), or on the card
// the field is already in (`bare`); focus comes back to the field when it closes.
import { useRef, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Card } from "./Card.tsx";
import { RadioRow } from "./Choice.tsx";
import { Icon } from "./Icon.tsx";
import { useFocusOnAttempt, useFocusOnClose } from "./a11y.ts";
import { color, radius, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** A field that opens its choices under it, as Mes zones' city does (F02's filters, a card's
 * availability). */
export function Picker<T extends string>({
  label,
  labelHeard,
  value,
  options,
  open,
  onOpen,
  onChoose,
  busy,
  busyLabel,
  disabled,
  spoken,
  placeholder,
  bare,
  unlisted,
  error,
  attempt,
  focusOnError,
  foot,
  id,
}: {
  label: string;
  /** What the field shows says what it is (« Disponible »): its label is only heard. */
  labelHeard?: boolean | undefined;
  value: T;
  options: readonly { value: T; label: string }[];
  open: boolean;
  onOpen: () => void;
  onChoose: (value: T) => void;
  busy?: boolean | undefined;
  /** What the field says while busy ("Disponibilité en cours d'enregistrement"). */
  busyLabel?: string | undefined;
  disabled?: boolean | undefined;
  /** What a screen reader hears for the field, when the label is shared ("Disponibilité de …"). */
  spoken?: string | undefined;
  /** What the field shows before anything is chosen (M06's warranty: « À choisir »). */
  placeholder?: string | undefined;
  /** The field is in a card already (a product's availability): the choices sit on it. */
  bare?: boolean | undefined;
  /** There's no list to choose from yet: the open field shows only its `foot`. */
  unlisted?: boolean | undefined;
  /** Refused: the field's critical edge, and the reason under it. */
  error?: string | undefined;
  /** The form's count of submits: refused by one, and the first field to be (`focusOnError`), it takes
   * the focus (ux §03). */
  attempt?: number | undefined;
  focusOnError?: boolean | undefined;
  /** Under the open choices, outside them: the list still being read, or not read, with its way
   * to read it again. */
  foot?: ReactNode;
  id: string;
}) {
  const field = useRef<ComponentRef<typeof Pressable>>(null);
  useFocusOnClose(open, field);
  const block = useRef<ComponentRef<typeof View>>(null);
  useFocusOnAttempt(attempt ?? 0, Boolean(error) && focusOnError !== false, field, block);
  const shown = options.find((one) => one.value === value)?.label ?? placeholder ?? "";
  const held = Boolean(busy) || Boolean(disabled);
  const choices = (
    <View accessibilityRole="radiogroup" accessibilityLabel={spoken ?? label} testID={`${id}-options`}>
      {options.map((one) => (
        <RadioRow
          key={one.value}
          label={one.label}
          checked={one.value === value}
          onPress={() => {
            onChoose(one.value);
          }}
          testID={`${id}-${one.value}`}
        />
      ))}
    </View>
  );
  return (
    <View ref={block} style={styles.stack}>
      {labelHeard ? null : <Txt variant="strong">{label}</Txt>}
      <Pressable
        ref={field}
        onPress={held ? undefined : onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${spoken ?? label}, ${busy ? (busyLabel ?? "") : shown}`}
        accessibilityState={{ expanded: open, disabled: held }}
        {...(error ? { accessibilityHint: error } : {})}
        testID={id}
        style={[styles.field, error ? styles.invalid : null]}
      >
        <Icon name="forward" color={color.ink} />
        <Txt style={styles.grow}>{busy ? (busyLabel ?? "") : shown}</Txt>
      </Pressable>
      {open ? (
        <>
          {unlisted ? null : bare ? choices : <Card>{choices}</Card>}
          {foot}
        </>
      ) : null}
      {error ? (
        <Txt variant="sub" tone="critical" testID={`${id}-error`}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 6 },
  grow: { flex: 1 },
  field: {
    minHeight: touch,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
  },
  invalid: { borderWidth: 2, borderColor: color.critical, paddingHorizontal: 15 },
});
