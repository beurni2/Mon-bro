// « Partager », in the bar at the top of a plan's page and a shop's: the founder's design rules put sharing there (29
// December 2026). What's sent is src/plans/share.ts's.
import { Pressable, StyleSheet } from "react-native";

import { Icon } from "../ui/Icon.tsx";
import { color, touch } from "../ui/theme.ts";

export const ShareButton = ({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    hitSlop={4}
    style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
    testID={testID}
  >
    <Icon name="share" color={color.forest} />
  </Pressable>
);

const styles = StyleSheet.create({
  hit: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
});
