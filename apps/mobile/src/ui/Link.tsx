// A text link in forest, semibold, in a 48-point target (handoff 1's `.link`), with the forward
// chevron after its words where the frame draws one (handoff 2's F02, F04, F14: "Réessayer ›").
import type { ComponentRef, Ref } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";

import { saying } from "./aloud.ts";
import { Icon } from "./Icon.tsx";
import { color, touch } from "./theme.ts";
import { HANG, Room, Txt } from "./Txt.tsx";

export function Link({
  label,
  onPress,
  testID,
  accessibilityLabel,
  style,
  chevron,
  role = "link",
  disabled = false,
  expanded,
  ref,
}: {
  label: string;
  /** Shown but not working for now (while something is sent, or offline): said as unavailable. */
  disabled?: boolean | undefined;
  /** Whether what it shows under it is shown (« Changer de succursale »). */
  expanded?: boolean | undefined;
  /** "button" for words styled as a link that act rather than go somewhere ("Réessayer"). */
  role?: "link" | "button";
  /** The forward chevron after the words (decorative: the words say where it goes). */
  chevron?: boolean;
  style?: ViewStyle | undefined;
  /** What a screen reader says when the visible words need their context. */
  accessibilityLabel?: string | undefined;
  onPress?: (() => void) | undefined;
  testID?: string | undefined;
  /** For the reader's focus to come back to it (src/ui/a11y.ts `useFocusOnClose`). */
  ref?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
}) {
  // A box as wide as its words: « Voir mon dossier », by its ink, broke before « dossier » without `Room`.
  const words = (
    <>
      {label}
      <Room />
      {HANG}
    </>
  );
  return (
    <Pressable
      ref={ref}
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={onPress ? role : "text"}
      accessibilityState={disabled || expanded !== undefined ? { disabled, expanded } : undefined}
      {...(accessibilityLabel === undefined ? saying(label) : { accessibilityLabel })}
      style={({ pressed }) => [styles.link, style, pressed && styles.pressed]}
    >
      {chevron ? (
        <View style={styles.inline}>
          <Txt variant="strong" tone="forest" style={[styles.label, styles.shrink]}>
            {words}
          </Txt>
          <Icon name="forward" size={17} color={color.forest} />
        </View>
      ) : (
        <Txt variant="strong" tone="forest" style={styles.label}>
          {words}
        </Txt>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: touch, minWidth: touch, justifyContent: "center", alignSelf: "flex-start" },
  pressed: { opacity: 0.7 },
  label: { fontFamily: "SourceSans3_600SemiBold" },
  // Never wider than its place: words that fit it only without the chevron push it out otherwise
  // (docs/LIMITATIONS.md, 2026-12-22).
  inline: { flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "100%" },
  shrink: { flexShrink: 1 },
});
