// Text in Source Sans 3 with tabular figures (ux §02; brand p3), at the token sizes. Every size
// grows with the phone's text setting (T51): nothing here caps font scaling.
import type { ComponentRef, ReactNode, Ref } from "react";
import { StyleSheet, Text, useWindowDimensions, type TextProps, type TextStyle } from "react-native";

import { saying } from "./aloud.ts";
import { color, font, type } from "./theme.ts";

export type Variant = "price" | "amount" | "title" | "section" | "strong" | "body" | "sub" | "fine" | "tab";

const variants: Record<Variant, TextStyle> = {
  price: { ...type.price, fontFamily: font.bold, letterSpacing: -1.4 },
  amount: { ...type.amount, fontFamily: font.bold, letterSpacing: -1.1 },
  title: { ...type.title, fontFamily: font.bold, letterSpacing: -0.6 },
  section: { ...type.section, fontFamily: font.bold, letterSpacing: -0.3 },
  strong: { ...type.body, fontFamily: font.bold },
  body: { ...type.body, fontFamily: font.regular },
  sub: { ...type.secondary, fontFamily: font.regular, color: color.secondary },
  fine: { ...type.secondary, fontFamily: font.semibold, color: color.secondary },
  tab: { ...type.tab, fontFamily: font.regular },
};

/** From this text size on, the letters of an amount or a title keep their own spacing: Android enlarges what draws them
 * together more than the letters, and « 15 000 F CFA » lost the space between its thousands (T48, T51). */
const LARGE = 1.3;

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

/** A narrow no-break space to put after a card's title (« Aucun prix à confirmer » lost its last word at 200 %
 * text) and words from data (a row's value, a fee's label, a name). Android 15 and later break a TextView's
 * lines by the ink of its letters, React Native 0.88 measures them by their advances: a bold « f » leans past
 * its own by 0.03 em, so words ending in « neuf » within that of their box were measured on one line, drawn on
 * two, and the last word was lost (`docs/LIMITATIONS.md`, 2026-12-21). Unlike a space, or HANG, this one counts
 * at a line's end, for both: the ink stays inside the words' own measure. */
export const ROOM = "\u202F";
/** `ROOM` after the words, inside their text, at 6 points whatever theirs: it takes 0.72 of a point
 * (0.12 em in both weights) where a bold « f » needs 0.5 at the body's size, and grows with the
 * phone's text setting as they do. (A bold « ĩ », Mooré's, needs 0.83 if it ends the words: rare, and
 * left.) At the words' own size it took 1.9: « Activation du service », in half a row at 320 points,
 * lost its one line to it. A box only as wide as its words takes `HANG` after it too. */
export const Room = () => <Text style={styles.room}>{ROOM}</Text>;
/** What `Room` takes, given back to a box whose words end at its right edge. */
export const ROOM_MARGIN = -0.72;

export function Txt({ variant = "body", tone, style, children, ...rest }: Props) {
  const large = useWindowDimensions().fontScale >= LARGE;
  const heading = variant === "title" || variant === "section" || variant === "amount" || variant === "price";
  return (
    <Text
      accessibilityRole={heading ? "header" : undefined}
      {...(typeof children === "string" ? saying(children) : {})}
      {...rest}
      style={[
        styles.base,
        variants[variant],
        large ? styles.spaced : null,
        tone ? { color: tones[tone] } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: { color: color.ink, fontVariant: ["tabular-nums"] },
  spaced: { letterSpacing: 0 },
  room: { fontSize: 6 },
});
