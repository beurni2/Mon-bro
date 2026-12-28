// Cards and panels as handoff 1's style.css draws them: surface, a forest hairline, radius 16,
// padding 16, gap 8. `neutral` is the status panel's surface with a control-coloured left edge
// (ux §03; handoff 0's answer to its question 1: notices on a neutral surface, never sunshine).
import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";

import { aloud, saying } from "./aloud.ts";
import { Button } from "./Button.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { Link } from "./Link.tsx";
import { color, font, hairline, radius, touch } from "./theme.ts";
import { HANG, Room, ROOM_MARGIN, Txt } from "./Txt.tsx";

export function Card({
  children,
  tone = "plain",
  style,
  testID,
}: {
  children: ReactNode;
  tone?: "plain" | "neutral" | "hero";
  style?: ViewStyle | undefined;
  testID?: string | undefined;
}) {
  return (
    <View
      testID={testID}
      style={[styles.card, tone === "neutral" && styles.neutral, tone === "hero" && styles.hero, style]}
    >
      {children}
    </View>
  );
}

/** A card inside a card, as handoff 4's buyer frames draw it (`.card .card`): smaller corners and padding. */
export const nested: ViewStyle = { borderRadius: radius.control, padding: 12 };

/** A neutral panel headed by an icon in a circle and a title (handoff 1's F02, F03, F09, F19).
 * `edge` is handoff 1's `.confirmed` (a forest edge: F26's approval) or `.warn` (a critical edge:
 * F27, F28); the title always says the state too, never the colour alone (T49). */
export function StatusCard({
  icon,
  title,
  spoken,
  children,
  edge,
  inside,
  testID,
}: {
  icon: IconName;
  title: string;
  /** What a screen reader hears in place of the title ("Numéro finissant par 05" for its bullets). */
  spoken?: string | undefined;
  children?: ReactNode;
  edge?: "confirmed" | "warn" | undefined;
  /** Inside a card (B31's « Fermée aujourd'hui », F58 of handoff 3's part 1): `nested`'s corners and
   * padding. */
  inside?: boolean | undefined;
  testID?: string | undefined;
}) {
  return (
    <Card
      tone="neutral"
      testID={testID}
      style={edge === "confirmed" ? styles.confirmed : edge === "warn" ? styles.failure : inside ? nested : undefined}
    >
      <View style={styles.head}>
        <View style={styles.circle}>
          <Icon name={icon} color={color.forest} />
        </View>
        <Txt
          variant="strong"
          accessibilityRole="header"
          {...(spoken ? { accessibilityLabel: spoken } : saying(title))}
          style={styles.headText}
        >
          {title}
          <Room />
        </Txt>
      </View>
      {children}
    </Card>
  );
}

/** An inline notice: an icon beside body text, on the neutral panel (handoff 1's F08; handoff 4's
 * part 3 F08 with the clock); `edge="confirmed"` on the forest edge with the check (part 5's V01: a
 * new code shown). */
export function Notice({
  icon = "info",
  edge,
  children,
  inside,
  testID,
}: {
  icon?: IconName;
  edge?: "confirmed" | undefined;
  children: string;
  /** Inside a card (B24's review, part 5's F14 and F15): `nested`'s corners and padding. */
  inside?: boolean | undefined;
  testID?: string | undefined;
}) {
  return (
    <Card tone="neutral" testID={testID} style={edge === "confirmed" ? styles.confirmed : inside ? nested : undefined}>
      <View style={styles.inline}>
        <Icon name={icon} color={color.forest} />
        <Txt style={styles.headText}>{children}</Txt>
      </View>
    </Card>
  );
}

/** Why a step couldn't go through when no field is at fault, as handoff 2's B02 frames draw it.
 * `stopped` (offline, the service down: F02, F04) is sheet 12's recoverable error: the neutral panel
 * with a critical edge, the warning triangle (or the offline one) in its circle, the title in ink,
 * what was kept, the time of the last try, and "Réessayer" inside it. `wait` (a rate limit, F03) is
 * the neutral panel with the clock. The state never rides on colour alone (ux §22, T49); an alert
 * for assistive tech.
 *
 * `look="notice"` is how handoff 4's buyer frames draw the same panel (part 3's F04, F11, F15, F16,
 * F17, F22 to F24, F26, F34, F38): the neutral edge whatever went wrong, the title saying what it was,
 * "Réessayer" an outlined button across the panel with the refresh icon, a wait's clock beside its
 * title without the circle (F17, F20, F24; a try with no answer keeps its clock in the circle, F23),
 * and the time of the last refresh beside the clock (F26). Part 4's edit (F28, F29) heads a stop
 * that only informs with the information icon, and a way that isn't sending again (« Voir ma
 * recherche », « Modifier mes critères ») is the same outlined button without the refresh icon
 * (`retry.plain`).
 *
 * `look="outlined"` is how its Espace Pro frames draw it (part 6's F10, F21, F30, F36, F37, F47): the
 * panel's own edges, critical for what stopped, the time of the last refresh in plain secondary words,
 * and "Réessayer" the same outlined button across it, with the refresh icon. */
export function FailurePanel({
  tone,
  icon,
  title,
  children,
  when,
  retry,
  look = "panel",
  testID,
}: {
  tone: "stopped" | "wait";
  icon: "warning" | "offline" | "clock" | "info";
  title: string;
  children?: string | undefined;
  /** "Dernier essai · 2 décembre à 08:40", and what a screen reader says for it, with the full
   * date (T4: "… mercredi 2 décembre 2026 à 08:40"). */
  when?: { text: string; spoken: string } | undefined;
  /** « Réessayer », held (`disabled`) while what it would send can't go (offline). */
  retry?:
    | {
        label: string;
        onPress: () => void;
        disabled?: boolean | undefined;
        /** A way elsewhere rather than the same try again: no refresh icon. */
        plain?: boolean | undefined;
        testID?: string;
      }
    | undefined;
  /** "panel" (handoff 2's B02, the default), "notice" (handoff 4's buyer frames) or "outlined" (its
   * Espace Pro frames). */
  look?: "panel" | "notice" | "outlined" | undefined;
  testID?: string | undefined;
}) {
  const notice = look === "notice";
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      style={[styles.card, styles.neutral, tone === "stopped" && !notice && styles.failure]}
    >
      <View style={styles.head}>
        <View style={notice && tone === "wait" && icon === "clock" ? styles.bare : styles.circle}>
          <Icon name={icon} color={color.forest} />
        </View>
        <Txt variant="strong" style={styles.headText} {...saying(title)}>
          {title}
          <Room />
        </Txt>
      </View>
      {children ? <Txt>{children}</Txt> : null}
      {when && notice ? (
        <View style={styles.inline} accessible accessibilityLabel={when.spoken}>
          <Icon name="clock" color={color.ink} />
          <Txt variant="sub" style={[styles.headText, styles.semibold]}>
            {when.text}
          </Txt>
        </View>
      ) : when ? (
        <Txt variant="sub" accessibilityLabel={when.spoken}>
          {when.text}
        </Txt>
      ) : null}
      {retry ? (
        look !== "panel" ? (
          <Button
            kind="secondary"
            {...(retry.plain ? {} : { icon: "refresh" as const })}
            label={retry.label}
            onPress={retry.onPress}
            disabled={Boolean(retry.disabled)}
            {...(retry.testID ? { testID: retry.testID } : {})}
          />
        ) : (
          <Link
            label={retry.label}
            onPress={retry.onPress}
            disabled={retry.disabled}
            testID={retry.testID}
            chevron
            role="button"
          />
        )
      ) : null}
    </View>
  );
}

/** A card that leads somewhere: its title and line, the forward chevron at its end (handoff 2's
 * F12, "Actions commerciales"). The whole card is the 48-point target. `tag`, a status in words on
 * its pill between the title and the line (handoff 4's part 4 F08: « Conversation fermée »). */
export function ActionCard({
  title,
  line,
  onPress,
  spoken,
  lineSpoken,
  tag,
  testID,
}: {
  title: string;
  line: string;
  onPress: () => void;
  tag?: string | undefined;
  /** What a screen reader says for the line, when its date is shortened on the screen (T4). */
  lineSpoken?: string | undefined;
  /** What a screen reader says for the title, when the title's characters don't read well (M21's
   * "+226 •• •• •• 27" is "Numéro finissant par 27"). */
  spoken?: string | undefined;
  testID?: string | undefined;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={aloud([spoken ?? title, ...(tag ? [tag] : []), lineSpoken ?? line].join(". "))}
      testID={testID}
      style={({ pressed }) => [styles.card, styles.action, pressed && styles.pressed]}
    >
      <View style={styles.actionText}>
        <Txt variant="strong">{title}</Txt>
        {tag ? <Badge label={tag} {...(testID ? { testID: `${testID}-tag` } : {})} /> : null}
        <Txt variant="sub">{line}</Txt>
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
  );
}

/** A card that leads somewhere, as handoff 4's part 6 draws it (F50's invitation, F51's team): its
 * title, the chevron beside it where the frame draws one, what it says, then its way in words,
 * centred in forest. The whole card answers a touch; a screen reader hears its words one by one, then
 * its one way, named in full (`open.spoken`). */
export function WayCard({
  title,
  spoken,
  variant = "strong",
  chevron,
  children,
  open,
  testID,
}: {
  title: string;
  /** What a screen reader hears in place of the title ("Numéro finissant par 05" for its bullets). */
  spoken?: string | undefined;
  variant?: "strong" | "section" | undefined;
  chevron?: boolean | undefined;
  children: ReactNode;
  open: { label: string; spoken: string; onPress: () => void };
  testID: string;
}) {
  return (
    <Pressable
      onPress={open.onPress}
      accessible={false}
      // Android: a pressable is a stop of its own unless it says no; its words and its button are.
      importantForAccessibility="no"
      testID={testID}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.wayHead}>
        <Txt variant={variant} style={styles.headText} {...(spoken ? { accessibilityLabel: spoken } : {})}>
          {title}
        </Txt>
        {chevron ? <Icon name="forward" color={color.ink} /> : null}
      </View>
      {children}
      <Button kind="text" label={open.label} spoken={open.spoken} onPress={open.onPress} testID={`${testID}-open`} />
    </Pressable>
  );
}

/** Label and value in rows, a hairline between them, the value in bold at the row's end (handoff 1's
 * F23 "Entreprise · Maison Awa", F29 "Identité de règlement · En vérification"). Each row is read
 * as one: "Entreprise, Maison Awa". When the text is large for the screen (200 % at 390 points, or
 * 130 % at 320), the value goes under its label instead: half a row was too narrow for one long
 * word, which the emulator broke mid-word ("Alimentatio / n", "Conditionne / ment"). */
export function Rows({
  title,
  rows,
  bare,
  stacked: narrow,
  wideValues,
  closed,
  plain,
  labels,
  testID,
}: {
  title?: string | undefined;
  /** `long`: the side of the row with the longer words, given five sevenths of it, so the hours
   * (« Lundi–samedi · 8 h–18 h ») or a document's name stay on one line where the frame draws them
   * so (handoff 4's part 6, F03). `spoken`: the value as a screen reader says it, when its words
   * alone would be read wrong (a reference, letter by letter). */
  rows: readonly {
    label: string;
    value: string;
    long?: "label" | "value" | undefined;
    spoken?: string;
    testID?: string;
  }[];
  /** Inside a card already (F33's result, F35's summary): the rows alone, without a card of their own. */
  bare?: boolean | undefined;
  /** Each label above its value whatever the text's size: in a card half the screen wide (B05's
   * F03). Otherwise they stack only when the text is large for the screen. */
  stacked?: boolean | undefined;
  /** Short labels, long values (B24's receipt, F49; part 5's F11): the label as wide as its word, the
   * value the rest of the row, so a product's name, its variant or a branch stays on one line where
   * the frame draws it so. */
  wideValues?: boolean | undefined;
  /** A rule under the last row too, before what follows in the same card (part 5's F15 and F16). */
  closed?: boolean | undefined;
  /** A sum's lines (handoff 7): close together, no rule between two. */
  plain?: boolean | undefined;
  /** Labels in ink, or in semibold ink too (handoff 7's F08): what a total is made of, apart from what isn't part of it. */
  labels?: "ink" | "semibold" | undefined;
  testID?: string | undefined;
}) {
  const Frame = bare ? View : Card;
  const large = useStacked();
  const stacked = Boolean(narrow) || large;
  const shareOf = (row: { long?: "label" | "value" | undefined }) => row.long ?? (wideValues ? "tight" : "even");
  return (
    <Frame testID={testID} style={styles.rowsCard}>
      {title ? (
        <Txt variant="section" style={styles.rowsTitle}>
          {title}
        </Txt>
      ) : null}
      {rows.map((row, index) => (
        <View
          key={row.testID ?? row.label}
          accessible
          accessibilityLabel={aloud(`${row.label}, ${row.spoken ?? row.value}`)}
          testID={row.testID}
          style={[
            stacked ? styles.rowStacked : styles.row,
            wideValues && !stacked && styles.rowTight,
            plain ? styles.rowPlain : index > 0 && styles.rowRule,
            closed && index === rows.length - 1 && styles.rowClosed,
            plain && closed && index === rows.length - 1 && styles.rowLast,
          ]}
        >
          <Txt
            variant={labels === "semibold" ? "fine" : "sub"}
            tone={labels ? "ink" : "secondary"}
            style={stacked ? undefined : SHARES[shareOf(row)].label}
          >
            {/* A box as wide as its word: the hair space keeps Android from breaking it (`HANG`). */}
            {row.label}
            {shareOf(row) === "tight" && !stacked ? HANG : <Room />}
          </Txt>
          <Txt variant="strong" style={stacked ? undefined : SHARES[shareOf(row)].value}>
            {row.value}
            <Room />
          </Txt>
        </View>
      ))}
    </Frame>
  );
}

/** The screen's width in points at the user's text size, below which a row stacks: 390 points at
 * 130 % (300) keeps the label and the value side by side, 320 points at 130 % (246) and 390 points
 * at 150 % (260) stack them. */
const STACK_BELOW = 300;

/** Whether the text is large for the screen (see `STACK_BELOW`): what sits side by side stacks. */
export function useStacked(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return width / fontScale < STACK_BELOW;
}

/** A heading and what's granted, each with the check before it (handoff 1's F26, F29 and F32: "Vos
 * activités autorisées"). */
export function Checks({ title, items, testID }: { title: string; items: readonly string[]; testID?: string }) {
  return (
    <Card testID={testID}>
      <Txt variant="section">{title}</Txt>
      {items.map((item) => (
        <View key={item} style={styles.check}>
          <Icon name="check" color={color.forest} />
          <Txt style={styles.headText}>{item}</Txt>
        </View>
      ))}
    </Card>
  );
}

/** A word of one letter keeps to the word after it, as French typography wants: no « À » alone at
 * a line's end when a badge wraps at 320 points or 200 %. */
export function keepShortWords(label: string): string {
  return label.replace(/(^|\s)([A-Za-zÀ-ÖØ-öø-ÿ]) (?=\S)/g, "$1$2\u00A0");
}

/** The room a badge's words get past their measured width. On Android a pill laid out as wide as its
 * words lost its last word or letter: « À reconfirmer » read « À », then « À reconfirme » once « À »
 * kept to the next word, in a box 1.3 pixels wider than the font's own advances, so Android's line
 * breaker counts these words wider than its measure does. HANG's 0.02 em was enough for « Votre
 * produit correspondant », not for this. A space is measured with the words and hangs past the line's
 * end when it breaks, so the words get 0.2 em more than they need; the words are centred, so the
 * room splits on both sides of them. */
export const BADGE_ROOM = " ";

/** A label on a pill (handoff 1's F30 "Boutique active", F32's role): words, never colour alone. */
export function Badge({
  label,
  spoken,
  dashed = false,
  testID,
}: {
  label: string;
  spoken?: string;
  /** A value still to confirm (handoff 4's « À confirmer », part 1's F03): a dashed edge, never
   * colour alone. */
  dashed?: boolean;
  testID?: string;
}) {
  return (
    <View
      style={[styles.badge, dashed && styles.badgeDashed]}
      {...(spoken === undefined ? {} : { accessible: true, accessibilityLabel: spoken })}
      testID={testID}
    >
      <Txt variant="fine" tone="ink" style={styles.badgeText}>
        {keepShortWords(label) + BADGE_ROOM}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  rowsCard: { gap: 0 },
  rowsTitle: { marginBottom: 4 },
  // The label and the value share the row in two boxes of their own: a value set in a box only as
  // wide as its words broke before its last word on the emulator ("À / renseigner"), and each grows
  // onto more lines at 200 % rather than leaving the row.
  row: {
    minHeight: touch,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  rowStacked: { minHeight: touch, justifyContent: "center", gap: 2, paddingVertical: 10 },
  rowRule: { borderTopWidth: 1, borderTopColor: hairline.row },
  rowClosed: { borderBottomWidth: 1, borderBottomColor: hairline.row },
  rowPlain: { minHeight: 0, paddingVertical: 4 },
  rowLast: { paddingBottom: 12 },
  rowLabel: { flex: 1 },
  rowValue: { flex: 1, textAlign: "right", marginRight: ROOM_MARGIN },
  // Closer than the other rows' 12: F11's « 43 pouces · Smart TV · Wi-Fi · Full HD · neuf » and its
  // `Room` keep to one line at 390 points, as the frame draws them.
  rowTight: { gap: 8 },
  rowLabelTight: { flexShrink: 0 },
  rowValueRest: { flex: 1, textAlign: "right", marginRight: ROOM_MARGIN },
  rowLabelShort: { flex: 2 },
  rowValueWide: { flex: 5, textAlign: "right", marginRight: ROOM_MARGIN },
  rowLabelWide: { flex: 5 },
  rowValueShort: { flex: 2, textAlign: "right", marginRight: ROOM_MARGIN },
  check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 32 },
  badge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: hairline.card,
    backgroundColor: color.cream,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeDashed: { borderStyle: "dashed", borderColor: color.control },
  badgeText: { textAlign: "center" },
  card: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
    gap: 8,
  },
  neutral: { borderLeftWidth: 3, borderLeftColor: color.control },
  failure: { borderLeftColor: color.critical },
  confirmed: { borderLeftColor: color.forest },
  hero: { backgroundColor: color.forest, borderColor: color.forest, padding: 20 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  headText: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  semibold: { fontFamily: font.semibold },
  wayHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: touch },
  actionText: { flex: 1, gap: 4 },
  pressed: { opacity: 0.7 },
  circle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: color.cream,
    borderWidth: 1,
    borderColor: color.control,
    alignItems: "center",
    justifyContent: "center",
  },
  // A wait's clock in handoff 4's notices: beside the title, no circle (part 3's F17, F20, F24).
  bare: { alignItems: "center", justifyContent: "center" },
});

/** How a row shares its width between its label and its value. */
const SHARES = {
  even: { label: styles.rowLabel, value: styles.rowValue },
  tight: { label: styles.rowLabelTight, value: styles.rowValueRest },
  value: { label: styles.rowLabelShort, value: styles.rowValueWide },
  label: { label: styles.rowLabelWide, value: styles.rowValueShort },
} as const;
