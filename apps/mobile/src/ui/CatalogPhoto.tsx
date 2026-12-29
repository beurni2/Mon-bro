// A catalog product's photo and head, as every handoff 4 frame draws them for the buyer and for
// Espace Pro (`.catalogphoto`, `.imagekind`, `.mediahead` in the parts' style.css): the photo with its
// kind on a pill, or « Pas de photo » in a small dashed box (FQ56, ADR-067); the head sets the title and its
// lines beside the photo's column, their tops aligned, the photo under them when the text is large.
// The words come from the screens (src/screens/Find.tsx in tu, src/screens/Products.tsx in vous).
// On a product's own page a press on it opens it large: src/ui/CatalogPhotos.tsx.
// The picture itself fills its frame (the founder, 29 December 2026: « Products images are small in the cards »;
// docs/plans/stage-6-app-bigger-photos.md), whole: the white the server puts round it in its square is left outside.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, useWindowDimensions, View, type ImageStyle } from "react-native";

import { useOnline } from "../api/online.ts";
import { BADGE_ROOM, keepShortWords, useStacked } from "./Card.tsx";
import { Icon } from "./Icon.tsx";
import { color, radius, type } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** At the phone's own text size: the photo's column in a head and among several; the one before a line's words, on a
 * phone as wide as most and on a narrower one; and the box of « Pas de photo », as wide as « représentative » at least. */
const PHOTO_COLUMN = 126;
const ROW_COLUMN = 108;
const NONE_COLUMN = 92;
const NARROW = 360;

/** `card` across a card or a page: over a plan's words (the founder's mockups of 29 December 2026), at the top of a
 * pack's prices and of an offer (ADR-088); `wide` the same, under a head's words at large text; `tile` over a price of
 * Accueil or of Le Prix du Jour, beside another; `small` in a head's photo column; `row` before a line's words (handoff
 * 6's B10), one width with a photo or without, so the words of every line start together; `strip` one of a product's
 * several photos, side by side. */
export type PhotoSize = "small" | "wide" | "row" | "strip" | "card" | "tile";

/** How wide a frame is for its height: the picture's own shape between these two, so that it fills it; `plain` while
 * its shape isn't known. The tiles' are all alike, so that the words under them start together. */
const LARGE = { from: 4 / 3, to: 16 / 9, plain: 16 / 10 };
const SMALL = { from: 1, to: 4 / 3, plain: 1 };
const FRAMES: Record<PhotoSize, { from: number; to: number; plain: number }> = {
  card: LARGE,
  wide: LARGE,
  tile: { from: 5 / 4, to: 5 / 4, plain: 5 / 4 },
  small: SMALL,
  row: SMALL,
  strip: SMALL,
};
export const frameOf = (size: PhotoSize, shape: number | undefined): number => {
  const { from, to, plain } = FRAMES[size];
  return shape === undefined ? plain : Math.min(Math.max(shape, from), to);
};

/** The white on each side of a public copy, a square with the picture whole in its middle (the contract's
 * `CatalogImage`), as a share of its side; and how much larger than its frame the picture is drawn, so that no line of
 * that white is left at its edge once pixels are rounded. */
const WHITE = 1 / 20;
const OVER = 1.01;
const percent = (share: number): `${number}%` => `${String(Math.round(share * 1e4) / 100) as `${number}`}%`;

/** Where the square goes so that the picture in it, `shape` times as wide as tall, fills a frame `frame` times as wide
 * as tall, and is whole. The square itself, while the shape isn't known. */
export function squareIn(frame: number, shape: number | undefined): ImageStyle {
  if (shape === undefined) return { width: "100%", height: "100%" };
  const held = 1 - 2 * WHITE;
  const across = OVER / Math.max(held * Math.min(1, shape), frame * held * Math.min(1, 1 / shape));
  const down = across * frame;
  return {
    position: "absolute",
    width: percent(across),
    height: percent(down),
    left: percent((1 - across) / 2),
    top: percent((1 - down) / 2),
  };
}

/** How long before a photo that couldn't be loaded is asked for again, each time (ux §22: a weak connection). */
const AGAIN_MS = [2_000, 6_000];

/** A photo that couldn't be loaded is asked for again by itself, twice, then once the network is back; `failed` once
 * nothing more is tried. Offline there's nothing to wait for. */
function useTries(uri: string) {
  const online = useOnline();
  const start = { uri, online, turn: 0, tries: 0, lost: false };
  const [at, setAt] = useState(start);
  if (at.uri !== uri) setAt(start);
  else if (at.online !== online)
    setAt(online && at.lost ? { ...at, online, turn: at.turn + 1, tries: 0, lost: false } : { ...at, online });
  const wait = at.lost && online ? AGAIN_MS[at.tries] : undefined;
  useEffect(() => {
    if (wait === undefined) return;
    const timer = setTimeout(() => {
      setAt((last) => ({ ...last, turn: last.turn + 1, tries: last.tries + 1, lost: false }));
    }, wait);
    return () => {
      clearTimeout(timer);
    };
  }, [wait]);
  return {
    failed: uri === "" || (at.lost && wait === undefined),
    /** A new try is a new image. */
    key: String(at.turn),
    onError: () => {
      setAt((last) => ({ ...last, lost: true }));
    },
  };
}

/** The photo's kind on its pill (handoff 4's `.imagekind`): the control edge on the surface, in
 * the head's 12 points beside a title, never broken mid-word. */
export function KindTag({ label, small }: { label: string; small: boolean }) {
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
  frame,
  flush = false,
  later = false,
  hint,
  onPress,
  testID,
}: {
  /** Where the photo is, how wide the picture is for its height once known, and what a screen reader hears for it
   * with its kind; null for none. */
  photo: { uri: string; shape?: number | undefined; spoken: string } | null;
  words: {
    /** The photo's kind, « exacte » or « représentative » (T71). */
    kind: string | null;
    /** « Pas de photo », all that the box says without one; « Photo non disponible » for one that can't
     * be loaded. */
    none: string;
    failed: string;
  };
  size: PhotoSize;
  /** The frame it shares with the others beside it (`frameOf`); its own without. */
  frame?: number | undefined;
  /** To the edges of the card it's at the top of, which rounds its corners. */
  flush?: boolean | undefined;
  /** Not in view yet: its place is there, and its copy isn't loaded (T52). */
  later?: boolean | undefined;
  /** What a press on it does, on a product's own page, and its words; it's given the photo pressed, for the
   * focus to come back to. None on a line or a card, which has its own press. */
  hint?: string | undefined;
  onPress?: ((from: ComponentRef<typeof View> | null) => void) | undefined;
  testID?: string | undefined;
}) {
  const { fontScale, width } = useWindowDimensions();
  const { failed, key, onError } = useTries(photo?.uri ?? "");
  const pressed = useRef<ComponentRef<typeof View>>(null);
  const large = size === "wide" || size === "card" || size === "tile";
  // A column grows with the text, so the pill's word keeps its line (past 130 % the heads and the lines stack,
  // `useStacked`).
  const least = Math.round(NONE_COLUMN * Math.max(1, fontScale));
  const column = Math.max(size === "row" ? (width < NARROW ? NONE_COLUMN : ROW_COLUMN) : PHOTO_COLUMN, least);
  const ratio = frame ?? frameOf(size, photo?.shape);
  const box = [styles.frame, { aspectRatio: ratio }, flush ? null : styles.rounded];
  const loads = photo !== null && !failed;
  // A photo's place keeps its size when it can't be loaded, and a tile's without one, so that nothing under it moves.
  const framed = photo !== null || size === "tile";
  const missing = photo ? words.failed : words.none;
  const said = (
    <>
      <Icon name="image" color={color.secondary} size={24} />
      {/* 12 points whatever the box (handoff 4's `.missingcaption`), across it. */}
      <Txt variant="sub" style={[styles.centred, styles.smallWords, styles.across]}>
        {missing}
      </Txt>
    </>
  );
  const drawn = loads ? (
    <>
      <View style={box}>
        {/* Mounted only once it's to be loaded: iOS takes an image with no address for one that couldn't be. */}
        {later ? null : (
          <Image
            key={key}
            source={{ uri: photo.uri }}
            resizeMode="contain"
            style={squareIn(ratio, photo.shape)}
            onError={onError}
            accessible={!onPress}
            accessibilityLabel={onPress ? undefined : photo.spoken}
            testID={testID === undefined ? undefined : `${testID}-image`}
          />
        )}
      </View>
      {/* The photo's label says its kind already: the pill isn't read twice. */}
      {words.kind ? (
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={large ? styles.corner : undefined}
        >
          <KindTag label={words.kind} small />
        </View>
      ) : null}
    </>
  ) : framed ? (
    <View style={[box, styles.empty, flush ? null : styles.edge]}>{said}</View>
  ) : (
    said
  );
  const look = framed
    ? [styles.photo, large ? styles.across : { width: column }]
    : [
        styles.photo,
        styles.dashed,
        styles.edge,
        large ? null : { width: size === "row" ? column : least },
        flush ? styles.within : null,
      ];
  // With no photo there's nothing to open.
  if (onPress && photo)
    return (
      <Pressable
        ref={pressed}
        accessibilityRole="imagebutton"
        accessibilityLabel={loads ? photo.spoken : `${photo.spoken}. ${missing}`}
        accessibilityHint={hint}
        onPress={() => {
          onPress(pressed.current);
        }}
        style={(state) => [look, state.pressed ? styles.pressed : null]}
        testID={testID}
      >
        {drawn}
      </Pressable>
    );
  return loads ? (
    <View style={look} testID={testID}>
      {drawn}
    </View>
  ) : (
    <View style={look} accessible accessibilityLabel={missing} testID={testID}>
      {drawn}
    </View>
  );
}

/** The head's two columns: what it holds beside the photo, or the photo under it, across the card,
 * when the text is large for the screen, or when there are `several`. `photo` is given the size to draw it at. */
export function HeadLayout({
  photo,
  several = false,
  testID,
  children,
}: {
  photo: (size: PhotoSize) => ReactNode;
  several?: boolean;
  testID?: string | undefined;
  children: ReactNode;
}) {
  const large = useStacked();
  const stacked = large || several;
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
  pressed: { opacity: 0.6 },
  // Handoff 4's `.mediahead`: the photo's column beside the words, their tops aligned.
  headRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  headStacked: { gap: 12 },
  // Handoff 4's `.photo.catalogphoto`: the words centred in the secondary ink, 6 points apart.
  photo: { alignItems: "center", justifyContent: "center", gap: 6 },
  // On white, as most products are photographed.
  frame: { alignSelf: "stretch", overflow: "hidden", backgroundColor: color.surface },
  rounded: { borderRadius: radius.control },
  empty: { alignItems: "center", justifyContent: "center", gap: 6, padding: 6, backgroundColor: color.cream },
  corner: { position: "absolute", right: 8, bottom: 8 },
  edge: { borderWidth: 1, borderStyle: "dashed", borderColor: color.control },
  dashed: { minHeight: 72, padding: 6, borderRadius: radius.control, backgroundColor: color.cream },
  // At the top of a card whose photo would go to its edges.
  within: { marginTop: 16, marginHorizontal: 16 },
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
});
