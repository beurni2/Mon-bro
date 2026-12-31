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

/** `across`: in B10's rows, `half` beside another, or `page` for the only one there, its photo as large as a plan's;
 * without it, one of Accueil's, side by side. */
export function PackTile({
  pack,
  across,
  onOpen,
}: {
  pack: HomePackView;
  across?: "half" | "page";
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
      <EntryPhoto entry={pack.entry} size={across === "page" ? "card" : "tile"} quiet flush />
      <View style={[styles.under, across === "page" && styles.underPage]}>
        <View>
          <Txt variant="strong">
            {pack.entry.title}
            <Room />
          </Txt>
          {pack.detail === "" ? null : <Txt variant="sub">{pack.detail}</Txt>}
        </View>
        <View style={styles.foot} testID={`day-pack-${pack.id}-prices`}>
          {pack.tile || pack.line ? (
            <Txt variant={pack.tile ? "section" : "body"}>
              {pack.tile ? pack.tile.price : pack.line}
              <Room />
            </Txt>
          ) : null}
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
        {pack.line ? <Txt testID={`day-pack-${pack.id}-prices`}>{pack.line}</Txt> : null}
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
          <PackTile pack={left} across={packs.length === 1 ? "page" : "half"} onOpen={onOpen} />
          {right ? (
            <PackTile pack={right} across="half" onOpen={onOpen} />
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
    // The photo's white is the card's, to its corners.
    overflow: "hidden",
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
  },
  narrow: { width: 148 },
  half: { flex: 1 },
  under: { flex: 1, padding: 12, paddingTop: 8, gap: 8 },
  // As on a plan's card.
  underPage: { padding: 16, paddingTop: 0 },
  // The prices at the foot of the cards, whatever the names above.
  foot: { marginTop: "auto" },
  pressed: { opacity: 0.7 },
  // Two cards to a row, as tall as one another; the place of a missing second one has its edge, so that the first
  // is as wide as the others.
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
