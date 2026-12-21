// Text in Source Sans 3 with tabular figures (ux §02; brand p3), at the token sizes. Every size
// grows with the phone's text setting (T51): nothing here caps font scaling.
import type { ComponentRef, ReactNode, Ref } from "react";
import { StyleSheet, Text, type TextProps, type TextStyle } from "react-native";

import { color, font, type } from "./theme.ts";

export type Variant = "amount" | "title" | "section" | "strong" | "body" | "sub" | "fine" | "tab";

const variants: Record<Variant, TextStyle> = {
  amount: { ...type.amount, fontFamily: font.bold, letterSpacing: -1.1 },
  title: { ...type.title, fontFamily: font.bold, letterSpacing: -0.6 },
  section: { ...type.section, fontFamily: font.bold, letterSpacing: -0.3 },
  strong: { ...type.body, fontFamily: font.bold },
  body: { ...type.body, fontFamily: font.regular },
  sub: { ...type.secondary, fontFamily: font.regular, color: color.secondary },
  fine: { ...type.secondary, fontFamily: font.semibold, color: color.secondary },
  tab: { ...type.tab, fontFamily: font.regular },
};

type Props = TextProps & {
  /** For a screen reader's focus (React 19 passes it as a prop, to the Text). */
  ref?: Ref<ComponentRef<typeof Text>> | undefined;
  variant?: Variant;
  tone?: "ink" | "forest" | "critical" | "secondary" | "cream";
  children: ReactNode;
};

const tones = {
  ink: color.ink,
  forest: color.forest,
  critical: color.critical,
  secondary: color.secondary,
  cream: color.cream,
};

/** A hair space to put after the words of a box only as wide as them (a header's scope, a link).
 * On Android a box laid out a pixel short of its words breaks before the last word, with room to
 * spare ("Aucune / boutique" in the header, "Aperçu public" read "Aperçu" in the shots). The space is
 * measured with the words but hangs past the line's end when it breaks, so the words always fit their
 * box; nothing reads it out. */
export const HANG = "\u200A";

export function Txt({ variant = "body", tone, style, children, ...rest }: Props) {
  const heading = variant === "title" || variant === "section" || variant === "amount";
  return (
    <Text
      accessibilityRole={heading ? "header" : undefined}
      {...rest}
      style={[styles.base, variants[variant], tone ? { color: tones[tone] } : null, style]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: { color: color.ink, fontVariant: ["tabular-nums"] },
});
