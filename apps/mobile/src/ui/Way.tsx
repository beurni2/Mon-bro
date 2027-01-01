// One line of a card that leads somewhere: an icon or how many, then what, the whole line its way there (ADR-088's
// Accueil of Espace Pro; Boutique's menu, ADR-103).
import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Card } from "./Card.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { color, ground, hairline, radius, touch } from "./theme.ts";
import { Room, Txt } from "./Txt.tsx";

/** The width of a screen, at the user's text size, under which how many stands over its words: 390 points at 200 %
 * keep them side by side, 320 don't. */
const UNDER = 180;

/** The card its lines fill to the edges, a rule between them. */
export function WaysCard({ children, testID }: { children: ReactNode; testID: string }) {
  return (
    <Card style={styles.ways} testID={testID}>
      <View>{children}</View>
    </Card>
  );
}

export function Way({
  first,
  label,
  count,
  what = label,
  icon,
  role = "link",
  onPress,
  testID,
}: {
  /** The first of its card has no rule over it. */
  first: boolean;
  label: string;
  count?: string;
  what?: string;
  /** Where there's nothing to count. */
  icon?: IconName;
  /** "button" for a line that opens something on its page. */
  role?: "link" | "button" | undefined;
  onPress: () => void;
  testID: string;
}) {
  // On a narrow phone with large text the words need the whole line: « réservations » would break in two.
  const { width, fontScale } = useWindowDimensions();
  const under = width / fontScale < UNDER;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.way, !first && styles.rule, pressed && styles.pressed]}
      testID={testID}
    >
      <View style={[styles.grow, under ? styles.under : styles.beside]}>
        <View style={styles.many}>
          {count === undefined ? (
            <Icon name={icon ?? "forward"} color={color.forest} />
          ) : (
            <Txt variant="section" tone="forest" accessibilityRole="text">
              {count}
              <Room />
            </Txt>
          )}
        </View>
        <Txt variant="strong" style={under ? undefined : styles.grow}>
          {what}
          <Room />
        </Txt>
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The lines run to the card's edges, a rule between them.
  ways: { padding: 0, overflow: "hidden" },
  way: {
    minHeight: touch + 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rule: { borderTopWidth: 1, borderTopColor: hairline.row },
  pressed: { backgroundColor: ground.panel },
  many: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: radius.control,
    backgroundColor: ground.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  grow: { flex: 1 },
  beside: { flexDirection: "row", alignItems: "center", gap: 14 },
  under: { alignItems: "flex-start", gap: 4 },
});
