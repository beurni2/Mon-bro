// A catalog product's photo and head, as every handoff 4 frame draws them for the buyer and for
// Espace Pro (`.catalogphoto`, `.imagekind`, `.mediahead` in the parts' style.css): the photo with its
// kind on a pill, or the labelled dashed box when there's none (FQ56); the head sets the title and its
// lines beside the photo's column, their tops aligned, the photo under them when the text is large.
// The words come from the screens (src/screens/Find.tsx in tu, src/screens/Products.tsx in vous).
import { useState, type ReactNode } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";

import { BADGE_ROOM, keepShortWords, useStacked } from "./Card.tsx";
import { Icon } from "./Icon.tsx";
import { color, radius, type } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** The head's photo column at the phone's own text size (handoff 4's `.mediahead`). */
const PHOTO_COLUMN = 126;

/** `small` in a head's photo column, `wide` across a card, `full` across B08 / Produit ajouté's card
 * (part 4's F28), whose placeholder is as tall as the photo would be (4:3), or taller for large text. */
export type PhotoSize = "small" | "wide" | "full";

/** The photo's kind on its pill (handoff 4's `.imagekind`): the control edge on the surface, in
 * the head's 12 points beside a title, never broken mid-word. */
function KindTag({ label, small }: { label: string; small: boolean }) {
  return (
    <View style={[styles.kind, small && styles.kindSmall]}>
      <Txt variant="fine" tone="ink" style={[styles.centred, small && styles.smallWords]}>
        {keepShortWords(label) + BADGE_ROOM}
      </Txt>
    </View>
  );
}

/** A photo that can't be loaded (offline from a list kept on the phone, or since Studio withdrew it,
 * ADR-046) shows the placeholder too, never an empty box. */
export function CatalogPhoto({
  photo,
  words,
  size,
  testID,
}: {
  /** Where the photo is, and what a screen reader hears for it with its kind; null for none. */
  photo: { uri: string; spoken: string } | null;
  words: {
    /** « Photo du catalogue », over the empty box. */
    label: string;
    /** « exacte », « représentative »; none for a product the catalog doesn't have yet. */
    kind: string | null;
    /** « Visuel non disponible ». */
    none: string;
    /** The empty box as a screen reader hears it. */
    noneSpoken: string;
  };
  size: PhotoSize;
  testID?: string | undefined;
}) {
  const { fontScale } = useWindowDimensions();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const small = size === "small";
  // The column is 126 points at the phone's own text size and grows with it, so the pill's word
  // keeps its line at 130 % (past that the head stacks, `useStacked`).
  const box = [
    styles.photo,
    small ? [styles.photoSmall, { width: Math.round(PHOTO_COLUMN * Math.max(1, fontScale)) }] : styles.photoWide,
  ];
  if (photo && photo.uri !== failedUri)
    return (
      <View style={box} testID={testID}>
        <Image
          source={{ uri: photo.uri }}
          resizeMode="contain"
          style={small ? styles.imageSmall : styles.imageWide}
          onError={() => {
            setFailedUri(photo.uri);
          }}
          accessible
          accessibilityLabel={photo.spoken}
        />
        {/* The photo's label says its kind already: the pill isn't read twice. */}
        {words.kind ? (
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <KindTag label={words.kind} small={small} />
          </View>
        ) : null}
      </View>
    );
  return (
    <View
      style={[box, styles.dashed, size === "full" && fontScale <= 1.3 ? styles.missingFull : null]}
      accessible
      accessibilityLabel={words.noneSpoken}
      testID={testID}
    >
      <Icon name="image" color={color.secondary} size={small ? 24 : 28} />
      <Txt variant="fine" style={[styles.centred, small && styles.smallWords]}>
        {words.label}
      </Txt>
      {words.kind ? <KindTag label={words.kind} small={small} /> : null}
      {/* The caption is 12 points whatever the box (`.missingcaption`). */}
      <Txt variant="sub" style={[styles.centred, styles.smallWords]}>
        {words.none}
      </Txt>
    </View>
  );
}

/** The head's two columns: what it holds beside the photo, or the photo under it, across the card,
 * when the text is large for the screen. `photo` is given the size to draw it at. */
export function HeadLayout({
  photo,
  testID,
  children,
}: {
  photo: (size: PhotoSize) => ReactNode;
  testID?: string | undefined;
  children: ReactNode;
}) {
  const stacked = useStacked();
  return (
    <View style={stacked ? styles.headStacked : styles.headRow} testID={testID}>
      <View style={[styles.stack, !stacked && styles.grow]}>{children}</View>
      {photo(stacked ? "wide" : "small")}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  grow: { flex: 1 },
  centred: { textAlign: "center" },
  // Handoff 4's `.mediahead`: the photo's column beside the words, their tops aligned.
  headRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  headStacked: { gap: 12 },
  // Handoff 4's `.photo.catalogphoto`: the words centred in the secondary ink, 6 points apart.
  photo: { borderRadius: radius.control, alignItems: "center", justifyContent: "center", gap: 6, padding: 6 },
  // The head's column (`.mediahead .catalogphoto`): 126 points (its width is set with the text
  // size), at least 128 tall, 8 points over and 4 beside the words.
  photoSmall: { minHeight: 128, paddingVertical: 8, paddingHorizontal: 4 },
  photoWide: { alignSelf: "stretch", minHeight: 150 },
  missingFull: { aspectRatio: 4 / 3 },
  dashed: { borderWidth: 1, borderStyle: "dashed", borderColor: color.control, backgroundColor: color.cream },
  // In the head, the photo's words are 12 points: the tab label's size (`type.tab`).
  smallWords: { ...type.tab },
  kind: {
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: 99,
    backgroundColor: color.surface,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  kindSmall: { paddingVertical: 1, paddingHorizontal: 4 },
  imageSmall: { width: 92, height: 92, borderRadius: radius.control },
  imageWide: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.control },
});
