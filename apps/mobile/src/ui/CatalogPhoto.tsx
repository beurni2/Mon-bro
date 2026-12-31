// A catalog product's photo and head, for the buyer and for Espace Pro (`.catalogphoto`, `.imagekind`,
// `.mediahead` in the style.css of handoff 4's parts): the photo, with « représentative » on a pill when it's of
// a product like it (T71, ADR-091), or « Pas de photo » in a small dashed box (FQ56, ADR-067); the head sets the
// title and its lines beside the photo's column, their tops aligned, the photo under them when the text is large.
// The words come from the screens (src/screens/Find.tsx in tu, src/screens/Products.tsx in vous).
// On a product's own page a press on it opens it large: src/ui/CatalogPhotos.tsx.
// The product stands large and whole with air round it, as the founder's mockup draws it (29 December 2026;
// docs/plans/stage-6-app-bigger-photos.md): the white the server puts round it in its square doesn't count.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, useWindowDimensions, View, type ImageStyle } from "react-native";

import { useInFront } from "../api/focus.ts";
import { useOnline } from "../api/online.ts";
import { BADGE_ROOM, keepShortWords, useStacked } from "./Card.tsx";
import { Icon } from "./Icon.tsx";
import { color, hairline, radius, type } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** At the phone's own text size: the photo's column in a head and among several; the one before a line's words, on a
 * phone as wide as most and on a narrower one; and the box of « Pas de photo », as wide as « représentative » at least. */
const PHOTO_COLUMN = 126;
const ROW_COLUMN = 108;
const NONE_COLUMN = 92;
const OWN_COLUMN = 96;
const NARROW = 360;

/** `card` across a card or a page: over a plan's words (the founder's mockups of 29 December 2026), at the top of a
 * pack's prices and of an offer (ADR-088); `wide` the same, under a head's words at large text; `shop` a shop's own, at
 * the top of its page; `tile` over a price of Accueil or of Le Prix du Jour, beside another; `small` in a head's photo
 * column; `side` beside a plan's words on Accueil, as wide as it's given and as tall as the product needs (ADR-106);
 * `row` before a line's words (handoff 6's B10), one width with a photo or without, so the words of every line
 * start together; of a product's several photos, side by side, `slide` where the photo leads the page and `strip` a small
 * one; `own` a shop's own of a product, small in its card, three side by side. */
export type PhotoSize = "side" | "small" | "wide" | "row" | "strip" | "card" | "slide" | "shop" | "own" | "tile";

/** The room a picture has in its frame, as shares of the frame's width: how wide and how tall it's drawn at most, and
 * the air over and under it. The product stands whole on white with air all round, as the founder's mockup has it: two
 * thirds of its card's width. `least`: the frame's own height leaves a short picture, for the words it may hold. */
type Room = { wide: number; tall: number; least: number; air: number };
const LARGE: Room = { wide: 0.68, tall: 0.56, least: 0.3, air: 0.045 };
/** A frame narrower than the page, so that the edge of the next picture is in view; the picture is as wide as alone. */
const SLIDE: Room = { wide: 0.84, tall: 0.68, least: 0.3, air: 0.05 };
const SMALL: Room = { wide: 0.92, tall: 0.86, least: 0.62, air: 0.04 };
const SIDE: Room = { wide: 0.98, tall: 1.7, least: 0.7, air: 0.02 };
/** The tiles' frames are all alike, so that the words under them start together. */
const TILE: Room = { wide: 0.76, tall: 0.68, least: 0.68, air: 0.08 };
/** What a tile's pill takes under the picture besides that air, at the phone's own text size: a tile keeps its height,
 * so the picture gives it up. Everywhere else the pill is under the photo. */
const TILE_FOOT = 0.09;
const ROOMS: Record<Exclude<PhotoSize, "shop" | "own">, Room> = {
  card: LARGE,
  wide: LARGE,
  slide: SLIDE,
  tile: TILE,
  side: SIDE,
  small: SMALL,
  row: SMALL,
  strip: SMALL,
};

/** How wide a shop's own photo's frame is for its height: the photo reaches its edges, whole. */
const SHOP = 16 / 10;

/** How wide a frame is for its height: as tall as its picture, `shape` times as wide as tall, needs. A picture whose
 * shape isn't known has a square one's. */
export function frameOf(size: PhotoSize, shape = 1): number {
  if (size === "shop") return SHOP;
  if (size === "own") return 1;
  const { wide, tall, least, air } = ROOMS[size];
  return 1 / (Math.min(Math.max(wide / shape, least), tall) + 2 * air);
}

/** The white on each side of a catalog photo's public copy, a square with the picture whole in its middle (the
 * contract's `CatalogImage`), as a share of its side. */
const WHITE = 1 / 20;
const percent = (share: number): `${number}%` => `${String(Math.round(share * 1e4) / 100) as `${number}`}%`;

/** Where the square goes in a frame `frame` times as wide as tall, so that the picture in it is as large as its room
 * lets it be, whole. `foot`: what's kept free under it, as a share of the frame's width. */
export function squareIn(size: PhotoSize, frame: number, shape = 1, foot = 0): ImageStyle {
  if (size === "shop" || size === "own")
    return { position: "absolute", width: "100%", height: "100%", left: 0, top: 0 };
  const { wide, air } = ROOMS[size];
  const held = 1 - 2 * WHITE;
  const across = Math.min(wide / Math.min(1, shape), (1 / frame - 2 * air - foot) / Math.min(1, 1 / shape)) / held;
  const down = across * frame;
  return {
    position: "absolute",
    width: percent(across),
    height: percent(down),
    left: percent((1 - across) / 2),
    top: percent((1 - down - foot * frame) / 2),
  };
}

/** How long before a photo that couldn't be loaded is asked for again, each time (ux §22: a weak connection). */
const AGAIN_MS = [2_000, 6_000];

/** A photo that couldn't be loaded is asked for again by itself, twice; then each time the network is back or the app
 * is in front again. `failed` once nothing more is tried, or at once offline, where there's nothing to wait for. */
function useTries(uri: string) {
  const online = useOnline();
  const inFront = useInFront();
  const able = online && inFront;
  const start = { uri, able, turn: 0, tries: 0, lost: false };
  const [at, setAt] = useState(start);
  if (at.uri !== uri) setAt(start);
  else if (at.able !== able)
    setAt(able ? { ...at, able, tries: 0, lost: false, turn: at.turn + (at.lost ? 1 : 0) } : { ...at, able });
  const wait = at.lost && able ? AGAIN_MS[at.tries] : undefined;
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
    failed: uri === "" || (at.lost && (!online || AGAIN_MS[at.tries] === undefined)),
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
 * ADR-046) says so in its own place. */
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
    /** « représentative » on a photo of a product like it (T71); null for one of the product itself, which says
     * nothing of it (ADR-091). */
    kind: string | null;
    /** « Pas de photo », all that the box says without one; « Photo non disponible » for one that can't
     * be loaded. */
    none: string;
    failed: string;
  };
  size: PhotoSize;
  /** The frame it shares with the others beside it (`frameOf`); its own otherwise. */
  frame?: number | undefined;
  /** At the top of a card, whose white it's on, rather than on a page. */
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
  const large = size !== "small" && size !== "row" && size !== "strip" && size !== "own";
  // A column grows with the text, so the pill's word keeps its line (past 130 % the heads and the lines stack,
  // `useStacked`).
  const least = Math.round(NONE_COLUMN * Math.max(1, fontScale));
  const column = Math.max(
    size === "row" ? (width < NARROW ? NONE_COLUMN : ROW_COLUMN) : size === "own" ? OWN_COLUMN : PHOTO_COLUMN,
    least,
  );
  const ratio = frame ?? frameOf(size, photo?.shape);
  const foot = size === "tile" && words.kind ? TILE_FOOT * Math.max(1, fontScale) : 0;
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
      <View style={[box, size === "own" && styles.lined]}>
        {/* Until the photo is there, and under it then. */}
        <Icon name="image" color={color.secondary} size={24} />
        {/* Mounted only once it's to be loaded: iOS takes an image with no address for one that couldn't be. */}
        {later ? null : (
          <Image
            key={key}
            source={{ uri: photo.uri }}
            resizeMode="contain"
            style={squareIn(size, ratio, photo.shape, foot)}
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
          style={size === "tile" ? styles.foot : flush ? styles.last : undefined}
        >
          <KindTag label={words.kind} small />
        </View>
      ) : null}
    </>
  ) : framed ? (
    <View style={[box, styles.empty, flush ? (size === "tile" ? null : styles.last) : styles.edge]}>{said}</View>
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
  // Several small ones side by side on a white card: where each begins.
  lined: { borderWidth: 1, borderColor: hairline.card },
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
  frame: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: color.surface,
  },
  rounded: { borderRadius: radius.control },
  empty: { gap: 6, padding: 6, backgroundColor: color.cream },
  // Under a tile's picture, on its white.
  foot: { position: "absolute", bottom: 4 },
  // Before a card's words, which count on the air under the picture.
  last: { marginBottom: 12 },
  edge: { borderWidth: 1, borderStyle: "dashed", borderColor: color.control },
  dashed: { minHeight: 72, padding: 6, borderRadius: radius.control, backgroundColor: color.cream },
  within: { margin: 16 },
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
