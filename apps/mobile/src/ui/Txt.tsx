// Text in Source Sans 3 with tabular figures (ux §02; brand p3), at the token sizes. Every size
// grows with the phone's text setting (T51): nothing here caps font scaling.
import type { ReactNode } from "react";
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
