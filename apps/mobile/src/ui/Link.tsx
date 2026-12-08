// A text link in forest, semibold, in a 48-point target (handoff 1's `.link`).
import { Pressable, StyleSheet, type ViewStyle } from "react-native";

import { touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

export function Link({
  label,
  onPress,
  testID,
  align = "start",
  accessibilityLabel,
  style,
}: {
  label: string;
  style?: ViewStyle | undefined;
  /** What a screen reader says when the visible words need their context ("Voir tout"). */
  accessibilityLabel?: string | undefined;
  onPress?: (() => void) | undefined;
  testID?: string | undefined;
  align?: "start" | "center";
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole={onPress ? "link" : "text"}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.link, align === "center" && styles.center, style, pressed && styles.pressed]}
    >
      <Txt variant="strong" tone="forest" style={styles.label}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: touch, minWidth: touch, justifyContent: "center", alignSelf: "flex-start" },
  center: { alignSelf: "center" },
  pressed: { opacity: 0.7 },
  label: { fontFamily: "SourceSans3_600SemiBold" },
});
