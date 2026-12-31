// « Gounghin + 2 zones »: the zones what's on the page comes from, and the way to change them. On Accueil (B04), Mes
// zones; in « Les boutiques », the zones of this visit.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { zonesText } from "../daily/dayWords.ts";
import { Icon } from "../ui/Icon.tsx";
import { color, font, hairline, touch } from "../ui/theme.ts";
import { HANG, Room, Txt } from "../ui/Txt.tsx";

/** « Gounghin », « Gounghin + 1 zone », « Gounghin + 2 zones »: the first by its name, the others by their number. */
const scopeWords = (zones: readonly string[]) => {
  const zone = zones[0] ?? "";
  if (zones.length < 2) return zone;
  return zones.length === 2 ? tb("home.zonesTwo", { zone }) : tb("home.zones", { zone, count: zones.length - 1 });
};

export function ZonesPill({
  zones,
  spoken,
  onPress,
  testID,
}: {
  zones: readonly string[];
  /** Every zone by its name, for a screen reader; Mes zones without it. */
  spoken?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={spoken ?? tb("home.zonesSpoken", { zones: zonesText(zones) })}
      testID={testID}
      style={({ pressed }) => [styles.scope, pressed && styles.pressed]}
    >
      <Icon name="pin" color={color.forest} size={20} />
      <Txt style={styles.scopeWords}>
        {scopeWords(zones)}
        <Room />
        {HANG}
      </Txt>
      <View style={styles.down}>
        <Icon name="forward" color={color.forest} size={16} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scope: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: touch,
    maxWidth: "100%",
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: 999,
    backgroundColor: color.surface,
  },
  scopeWords: { fontFamily: font.semibold, flexShrink: 1 },
  down: { transform: [{ rotate: "90deg" }] },
  pressed: { opacity: 0.7 },
});
