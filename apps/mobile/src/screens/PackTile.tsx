// A pack of Le Prix du Jour on its card, as the founder's mockup of Accueil draws it (29 December 2026; ADR-086, ADR-088):
// its photo, its name, « Dès 14 000 F », when that price was confirmed (T4) and how many shops have one, the whole card
// opening its prices. Accueil (B04, src/screens/HomePrices.tsx) and the list of packs (B10, src/screens/Daily.tsx) draw it
// alike. src/daily/dayWords.ts holds the words.
import { Pressable, StyleSheet, View } from "react-native";

import type { HomePackView } from "../daily/dayWords.ts";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";

/** `across`: beside another in B10's rows, as wide as its half; without it, one of Accueil's, side by side. */
export function PackTile({
  pack,
  across = false,
  onOpen,
}: {
  pack: HomePackView;
  across?: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <Pressable
      onPress={() => {
        onOpen(pack.id);
      }}
      accessibilityRole="button"
      accessibilityLabel={[pack.spoken, entryPhotoSpoken(pack.entry)].filter(Boolean).join(". ")}
      testID={`day-pack-${pack.id}`}
      style={({ pressed }) => [styles.tile, across ? styles.half : styles.narrow, pressed && styles.pressed]}
    >
      <EntryPhoto entry={pack.entry} size="tile" quiet />
      <View>
        <Txt variant="strong">
          {pack.entry.title}
          <Room />
        </Txt>
        {pack.detail === "" ? null : <Txt variant="sub">{pack.detail}</Txt>}
      </View>
      <View style={styles.foot} testID={`day-pack-${pack.id}-prices`}>
        <Txt variant={pack.tile ? "section" : "body"}>
          {pack.tile ? pack.tile.price : pack.line}
          <Room />
        </Txt>
        {/* Right under the price it's the hour of: the other shops may have confirmed at another (T4). */}
        {pack.tile ? <Txt variant="sub">{pack.tile.confirmed}</Txt> : null}
        {pack.tile?.shops ? <Txt variant="sub">{pack.tile.shops}</Txt> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    padding: 12,
    gap: 8,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
  },
  narrow: { width: 148 },
  half: { flex: 1 },
  // The prices at the foot of the cards, whatever the names above.
  foot: { marginTop: "auto" },
  pressed: { opacity: 0.7 },
});
