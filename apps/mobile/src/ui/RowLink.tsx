// A line that opens a page (handoff 6's F07, F08, F16): its title, a line or two under it when there's something to say,
// the forward chevron, and a rule after it. The whole line is the target, less what stands beside it (`action`:
// the heart of a favourite, F11). Lines that aren't all alike are drawn by the page (`children`: a payment's,
// handoff 7's F02).
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { aloud } from "./aloud.ts";
import { Icon } from "./Icon.tsx";
import { color, hairline, touch } from "./theme.ts";
import { Room, Txt } from "./Txt.tsx";

export function RowLink({
  title,
  detail,
  line,
  more,
  children,
  spoken,
  onPress,
  action,
  alone = false,
  testID,
}: {
  title: string;
  /** What tells it from another line of the same title. */
  detail?: string | null | undefined;
  line?: string | null | undefined;
  more?: string | null | undefined;
  children?: ReactNode;
  /** What a screen reader says, when the words shown leave something out. */
  spoken?: string | undefined;
  onPress: () => void;
  /** Beside the line, a target of its own. */
  action?: ReactNode;
  /** The only line of its card: no rule after it. */
  alone?: boolean;
  testID: string;
}) {
  const link = (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={aloud(spoken ?? [title, detail, line, more].filter(Boolean).join(". "))}
      testID={testID}
      style={({ pressed }) => [styles.row, action ? styles.beside : !alone && styles.rule, pressed && styles.pressed]}
    >
      <View style={styles.words}>
        <Txt variant="strong">
          {title}
          <Room />
        </Txt>
        {[detail, line, more].map((one, index) =>
          one ? (
            <Txt key={index} variant="sub">
              {one}
              <Room />
            </Txt>
          ) : null,
        )}
        {children}
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
  );
  if (!action) return link;
  return (
    <View style={[styles.with, styles.rule]}>
      {link}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: touch,
    paddingVertical: 12,
  },
  rule: { borderBottomWidth: 1, borderBottomColor: hairline.row },
  with: { flexDirection: "row", alignItems: "center", gap: 4 },
  beside: { flex: 1 },
  words: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
});
