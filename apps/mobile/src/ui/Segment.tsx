// Two views of one page, side by side, the one shown marked by its fill, its check and its label (T49), as handoff 0's
// sheet 11 draws it: « Plans d'offre » and « Plans d'achat » (B15), « Actualités » and « Boutiques » (Mes boutiques); or a
// form's answer between two, « Un acompte » and « Tout le prix » (M13).
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Icon } from "./Icon.tsx";
import { color, font, radius, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** Narrower than this, in points at the text's size, a label would break inside a word: one view above the other. */
const SIDE_BY_SIDE = 240;

export function Segment<Of extends string>({
  options,
  chosen,
  onChoose,
  testID,
  radio,
}: {
  options: readonly { of: Of; label: string }[];
  /** Null while nothing is: a choice of a form's, with `radio`. */
  chosen: Of | null;
  onChoose: (of: Of) => void;
  /** Each option's is this one, then its name. */
  testID: string;
  /** What's chosen, where it's an answer in a form rather than what the page shows. */
  radio?: string | undefined;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < SIDE_BY_SIDE;
  return (
    <View
      style={[styles.seg, stacked && styles.stacked]}
      accessibilityRole={radio === undefined ? "tablist" : "radiogroup"}
      accessibilityLabel={radio}
    >
      {options.map(({ of, label }) => {
        const on = of === chosen;
        return (
          <Pressable
            key={of}
            onPress={() => {
              onChoose(of);
            }}
            accessibilityRole={radio === undefined ? "tab" : "radio"}
            accessibilityState={radio === undefined ? { selected: on } : { checked: on }}
            accessibilityLabel={label}
            style={[styles.option, !stacked && styles.half, on && styles.on]}
            testID={`${testID}-${of}`}
          >
            {on ? <Icon name="check" size={16} color={color.cream} /> : null}
            <Txt variant="strong" style={[styles.label, { color: on ? color.cream : color.forest }]}>
              {label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  seg: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
    borderRadius: radius.control,
    padding: 3,
    gap: 4,
  },
  stacked: { flexDirection: "column" },
  half: { flex: 1 },
  option: {
    minHeight: touch,
    borderRadius: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 6,
  },
  on: { backgroundColor: color.forest },
  label: { fontFamily: font.semibold, textAlign: "center", flexShrink: 1 },
});
