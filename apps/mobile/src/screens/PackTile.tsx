// A pack of Le Prix du Jour on its card, as the founder's mockup of Accueil draws it (29 December 2026; ADR-086, ADR-088):
// its photo, its name, « Dès 14 000 F », when that price was confirmed (T4) and how many shops have one, the whole card
// opening its prices. Accueil (B04, src/screens/HomePrices.tsx) and the list of packs (B10, src/screens/Daily.tsx) draw it
// alike. src/daily/dayWords.ts holds the words.
import { Pressable, StyleSheet, View } from "react-native";

import type { HomePackView } from "../daily/dayWords.ts";
import { useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { color, hairline, radius, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";

/** `across`: beside another in B10's rows, as wide as its half; `alone`: the only one there, across the page, its photo
 * as large as a plan's; without either, one of Accueil's, side by side. */
export function PackTile({
  pack,
  across = false,
  alone = false,
  onOpen,
}: {
  pack: HomePackView;
  across?: boolean;
  alone?: boolean;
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
      style={({ pressed }) => [styles.tile, across || alone ? styles.half : styles.narrow, pressed && styles.pressed]}
    >
      <EntryPhoto entry={pack.entry} size={alone ? "card" : "tile"} quiet flush />
      <View style={[styles.under, alone && styles.underAlone]}>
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
          {pack.press ? <Press label={pack.press} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

/** What a press on the card does, in the card's own words and as a link looks: the card itself is what's pressed. */
const Press = ({ label }: { label: string }) => (
  <Txt variant="strong" tone="forest">
    {label}
    <Room />
  </Txt>
);

/** One pack at large text (B10, B04), where two cards side by side have no room: its words, the whole line its target.
 * B11 has its photo. */
export function PackLine({ pack, onOpen }: { pack: HomePackView; onOpen: (id: string) => void }) {
  return (
    <Pressable
      onPress={() => {
        onOpen(pack.id);
      }}
      accessibilityRole="button"
      accessibilityLabel={pack.spoken}
      testID={`day-pack-${pack.id}`}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      <View style={styles.words}>
        <Txt variant="strong">{pack.entry.title}</Txt>
        {pack.detail === "" ? null : <Txt variant="sub">{pack.detail}</Txt>}
        <Txt testID={`day-pack-${pack.id}-prices`}>{pack.line}</Txt>
        {pack.confirmed ? <Txt variant="sub">{pack.confirmed}</Txt> : null}
        {pack.press ? <Press label={pack.press} /> : null}
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
  );
}

/** Packs, two to a row (ADR-088): B10's, and a shop's own on its page (B31). At large text, one to a line. */
export function Packs({ packs, onOpen }: { packs: readonly HomePackView[]; onOpen: (id: string) => void }) {
  const stacked = useStacked();
  if (stacked)
    return (
      <View>
        {packs.map((pack) => (
          <PackLine key={pack.id} pack={pack} onOpen={onOpen} />
        ))}
      </View>
    );
  const rows = packs.flatMap((pack, index) => (index % 2 === 0 ? [[pack, packs[index + 1]] as const] : []));
  return (
    <View style={styles.stack}>
      {rows.map(([left, right]) => (
        <View key={left.id} style={styles.pair}>
          <PackTile pack={left} across alone={packs.length === 1} onOpen={onOpen} />
          {right ? (
            <PackTile pack={right} across onOpen={onOpen} />
          ) : packs.length === 1 ? null : (
            <View style={[styles.tile, styles.half, styles.rest]} testID="day-row-rest" />
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    // The photo goes to its edges.
    overflow: "hidden",
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
  },
  narrow: { width: 148 },
  half: { flex: 1 },
  under: { flex: 1, padding: 12, gap: 8 },
  underAlone: { padding: 16 },
  // The prices at the foot of the cards, whatever the names above.
  foot: { marginTop: "auto" },
  pressed: { opacity: 0.7 },
  // Two cards to a row, as tall as one another; the place of a missing second one has its padding and its edge, so
  // that the first is as wide as the others.
  pair: { flexDirection: "row", gap: 12 },
  rest: { opacity: 0 },
  stack: { gap: 12 },
  words: { flex: 1, gap: 2 },
  // At large text: handoff 6's lines, a rule after each.
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: touch,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: hairline.row,
  },
});
