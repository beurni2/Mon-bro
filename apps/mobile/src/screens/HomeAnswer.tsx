// B04's line for a shop's answer to one of the buyer's Plans d'achat (Stage 7, slice 3; spec §29;
// docs/design/handoff-9/dessins-acheteur.jpg, page 8): one card that opens the plan.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Icon } from "../ui/Icon.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";

export type HomeAnswerProps = {
  /** « Plan d’achat · Téléviseur 43 pouces ». */
  line: string;
  onOpen: () => void;
};

export function HomeAnswer({ line, onOpen }: HomeAnswerProps) {
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="link"
      accessibilityLabel={`${tb("buying.answered")}. ${line}`}
      testID="home-answer"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.words}>
        <Txt variant="strong">
          {tb("buying.answered")}
          <Room />
        </Txt>
        <Txt variant="sub">{line}</Txt>
      </View>
      <Icon name="forward" color={color.forest} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
  },
  words: { flex: 1 },
  pressed: { opacity: 0.7 },
});
