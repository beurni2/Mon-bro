// A line that opens a page (handoff 6's F07, F08): its title, a line under it when there's something to say,
// the forward chevron, and a rule after it. The whole line is the target.
import { Pressable, StyleSheet, View } from "react-native";

import { Icon } from "./Icon.tsx";
import { color, hairline, touch } from "./theme.ts";
import { Txt } from "./Txt.tsx";

export function RowLink({
  title,
  line,
  spoken,
  onPress,
  testID,
}: {
  title: string;
  line?: string | null | undefined;
  /** What a screen reader says, when the words shown leave something out. */
  spoken?: string | undefined;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={spoken ?? [title, line].filter(Boolean).join(". ")}
      testID={testID}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.words}>
        <Txt variant="strong">{title}</Txt>
        {line ? <Txt variant="sub">{line}</Txt> : null}
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: touch,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: hairline.row,
  },
  words: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
});
