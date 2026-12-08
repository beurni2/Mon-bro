// Cards and panels as handoff 1's style.css draws them: surface, a forest hairline, radius 16,
// padding 16, gap 8. `neutral` is the status panel's surface with a control-coloured left edge
// (ux §03; handoff 0's answer to its question 1: notices on a neutral surface, never sunshine).
import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { Icon, type IconName } from "./Icon.tsx";
import { color, hairline, radius } from "./theme.ts";
import { Txt } from "./Txt.tsx";

export function Card({
  children,
  tone = "plain",
  style,
  testID,
}: {
  children: ReactNode;
  tone?: "plain" | "neutral" | "hero";
  style?: ViewStyle;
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

/** A neutral panel headed by an icon in a circle and a title (handoff 1's F02, F03, F09, F19). */
export function StatusCard({
  icon,
  title,
  children,
  testID,
}: {
  icon: IconName;
  title: string;
  children?: ReactNode;
  testID?: string | undefined;
}) {
  return (
    <Card tone="neutral" testID={testID}>
      <View style={styles.head}>
        <View style={styles.circle}>
          <Icon name={icon} color={color.forest} />
        </View>
        <Txt variant="strong" accessibilityRole="header" style={styles.headText}>
          {title}
        </Txt>
      </View>
      {children}
    </Card>
  );
}

/** An inline notice: an icon beside body text, on the neutral panel (handoff 1's F08). */
export function Notice({ icon = "info", children }: { icon?: IconName; children: string }) {
  return (
    <Card tone="neutral">
      <View style={styles.inline}>
        <Icon name={icon} color={color.forest} />
        <Txt style={styles.headText}>{children}</Txt>
      </View>
    </Card>
  );
}

/** Why a step couldn't go through when no field is at fault (offline, a wait, the service down), as
 * sheet 12's recoverable error draws it (components-12-retours-d-etat.png): the neutral panel with a
 * critical edge, the warning triangle (or the offline one) in its circle and the words in ink, so
 * the state never rides on colour alone (ux §22, T49); an alert for assistive tech. */
export function FailureNotice({
  icon = "warning",
  children,
  testID,
}: {
  icon?: "warning" | "offline";
  children: string;
  testID?: string | undefined;
}) {
  return (
    <View testID={testID} accessibilityRole="alert" style={[styles.card, styles.neutral, styles.failure]}>
      <View style={styles.head}>
        <View style={styles.circle}>
          <Icon name={icon} color={color.forest} />
        </View>
        <Txt variant="strong" style={styles.headText}>
          {children}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  hero: { backgroundColor: color.forest, borderColor: color.forest, padding: 20 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  headText: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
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
});
