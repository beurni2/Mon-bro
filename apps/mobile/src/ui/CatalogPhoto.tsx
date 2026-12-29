// A catalog product's photo and head, as every handoff 4 frame draws them for the buyer and for
// Espace Pro (`.catalogphoto`, `.imagekind`, `.mediahead` in the parts' style.css): the photo with its
// kind on a pill, or « Pas de photo » in a small dashed box (FQ56, ADR-067); the head sets the title and its
// lines beside the photo's column, their tops aligned, the photo under them when the text is large.
// The words come from the screens (src/screens/Find.tsx in tu, src/screens/Products.tsx in vous).
import { useState, type ReactNode } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";

import { BADGE_ROOM, keepShortWords, useStacked } from "./Card.tsx";
import { Icon } from "./Icon.tsx";
import { color, radius, type } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** The head's photo column at the phone's own text size (handoff 4's `.mediahead`), and the narrower one
 * that « Pas de photo » takes. */
const PHOTO_COLUMN = 126;
const NONE_COLUMN = 92;
/** Accueil's photos of a price, all as tall as one another; « Pas de photo » takes the kind's room too. */
const TILE_HEIGHT = 88;

/** `small` in a head's photo column, `wide` across a card, `row` before a line's words (handoff 6's B10):
 * one width with a photo or without, so the words of every line start together; `card` over a plan's words, on its card
 * and its page (the founder's mockups of 29 December 2026), with its kind in the photo's corner; `tile` smaller,
 * over a price of Accueil, its kind under it: in a corner that small it hid the product. */
export type PhotoSize = "small" | "wide" | "row" | "card" | "tile";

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
 * ADR-046) says so in the same box, never an empty one. */
export function CatalogPhoto({
  photo,
  words,
  size,
  testID,
}: {
  /** Where the photo is, and what a screen reader hears for it with its kind; null for none. */
  photo: { uri: string; spoken: string } | null;
  words: {
    /** The photo's kind, « exacte » or « représentative » (T71). */
    kind: string | null;
    /** « Pas de photo », all that the box says without one; « Photo non disponible » for one that can't
     * be loaded. */
    none: string;
    failed: string;
  };
  size: PhotoSize;
  testID?: string | undefined;
}) {
  const { fontScale } = useWindowDimensions();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const tile = size === "tile";
  const card = size === "card" || tile;
  const small = size !== "wide" && !card;
  const row = size === "row";
  // The column is 126 points at the phone's own text size and grows with it, so the pill's word
  // keeps its line at 130 % (past that the head stacks, `useStacked`).
  const box = [
    styles.photo,
    row
      ? { width: Math.round(NONE_COLUMN * Math.max(1, fontScale)), padding: 0 }
      : small
        ? [styles.photoSmall, { width: Math.round(PHOTO_COLUMN * Math.max(1, fontScale)) }]
        : card
          ? styles.photoCard
          : styles.photoWide,
  ];
  if (photo && photo.uri !== failedUri)
    return (
      <View style={box} testID={testID}>
        <Image
          source={{ uri: photo.uri }}
          resizeMode="contain"
          style={
            row
              ? styles.imageRow
              : small
                ? styles.imageSmall
                : tile
                  ? styles.imageTile
                  : card
                    ? styles.imageCard
                    : styles.imageWide
          }
          onError={() => {
            setFailedUri(photo.uri);
          }}
          accessible
          accessibilityLabel={photo.spoken}
        />
        {/* The photo's label says its kind already: the pill isn't read twice. */}
        {words.kind ? (
          <View
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={card && !tile ? styles.corner : undefined}
          >
            <KindTag label={words.kind} small={small || card} />
          </View>
        ) : null}
      </View>
    );
  const missing = photo ? words.failed : words.none;
  return (
    <View
      style={[
        styles.photo,
        styles.dashed,
        tile && styles.dashedTile,
        small ? { width: Math.round(NONE_COLUMN * Math.max(1, fontScale)) } : null,
      ]}
      accessible
      accessibilityLabel={missing}
      testID={testID}
    >
      <Icon name="image" color={color.secondary} size={24} />
      {/* 12 points whatever the box (handoff 4's `.missingcaption`), across it. */}
      <Txt variant="sub" style={[styles.centred, styles.smallWords, styles.across]}>
        {missing}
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
  across: { alignSelf: "stretch" },
  // Handoff 4's `.mediahead`: the photo's column beside the words, their tops aligned.
  headRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  headStacked: { gap: 12 },
  // Handoff 4's `.photo.catalogphoto`: the words centred in the secondary ink, 6 points apart.
  photo: { borderRadius: radius.control, alignItems: "center", justifyContent: "center", gap: 6, padding: 6 },
  // The head's column (`.mediahead .catalogphoto`): 126 points (its width is set with the text
  // size), at least 128 tall, 8 points over and 4 beside the words.
  photoSmall: { minHeight: 128, paddingVertical: 8, paddingHorizontal: 4 },
  photoWide: { alignSelf: "stretch", minHeight: 150 },
  photoCard: { alignSelf: "stretch", padding: 0 },
  corner: { position: "absolute", right: 0, bottom: 0 },
  dashed: {
    minHeight: 72,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.control,
    backgroundColor: color.cream,
  },
  dashedTile: { minHeight: TILE_HEIGHT + 26 },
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
  imageRow: { width: 80, height: 80, borderRadius: radius.control },
  // As tall as the mockups draw it, whatever the photo's own shape.
  imageCard: { width: "100%", aspectRatio: 16 / 10, borderRadius: radius.control },
  imageTile: { width: "100%", height: TILE_HEIGHT, borderRadius: radius.control },
  imageWide: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.control },
});
