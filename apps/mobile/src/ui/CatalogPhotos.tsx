// A catalog product's photos on its own page, 1 to 5 of them, the main one first (ux §03: « tap-to-zoom »;
// docs/plans/stage-6-app-product-photos.md): one stays where the page's frame has it; several are in a row
// that slides sideways, small, so that the price stays in view and a slow connection loads little (T52), with
// how many there are under it. Where the photo leads the page (`card`: a Plan d'offre, a pack's prices, an offer) they're
// large, as the founder's mockup of 29 December 2026 draws the one, side by side: the edge of the next says there are
// more, and each is loaded as the row comes near it (ADR-086, ADR-088). A press opens one large in the sheet the shops' own photos open in
// (src/ui/PrivatePhoto.tsx), where « Photo suivante » goes round them. « représentative » is on its pill, small
// and large (T71). The words come from the screens: src/screens/Find.tsx in tu, src/screens/Products.tsx in vous.
import { useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import { Button } from "./Button.tsx";
import { CatalogPhoto, frameOf, KindTag, type PhotoSize } from "./CatalogPhoto.tsx";
import { WholePhoto, type PhotoWords } from "./PrivatePhoto.tsx";
import { Txt } from "./Txt.tsx";

/** One of them: the copy the page draws and the one that opens, « représentative » when that's its kind (T71), and what
 * a screen reader hears for it. */
export type ShownPhoto = {
  small: string;
  large: string;
  /** How wide the picture is for its height, once known (`squareIn`). */
  shape?: number | undefined;
  kind: string | null;
  spoken: string;
};

export type ProductPhotosWords = Omit<PhotoWords, "label" | "spoken"> & {
  /** The sheet's title over one photo alone. */
  one: string;
  /** « Photo 2 sur 4 »: its title over one of several, and heard before each in the row. */
  nth: (n: number, total: number) => string;
  /** Under the row: how many there are, and that they open; nothing when it's empty. */
  all: (total: number) => string;
  next: string;
};

/** A page's margin, the space between two large photos, and how much of the next one is in view. */
const MARGIN = 16;
const GAP = 8;
const EDGE = 58;
/** For a shop's own, which reach their frames' edges. */
const SHOP_EDGE = 28;

/** What the sheet holds beside a photo: its kind, then « Photo suivante ». */
const KIND_ROOM = 34;
const NEXT_ROOM = 64;

/** The photo last pressed or gone to, by its address: it stays the one shown if another before it is withdrawn, or
 * Studio changes their order. Once it's gone itself, the one in its place. It's kept as the sheet closes, since iOS
 * draws the sheet until it's gone. */
type Looking = { address: string; at: number; open: boolean };
const NONE: Looking = { address: "", at: 0, open: false };

export function ProductPhotos({
  photos,
  size,
  words,
  onOpen,
  testID,
}: {
  /** At least one. */
  photos: readonly ShownPhoto[];
  /** How the page draws a photo alone. */
  size: PhotoSize;
  words: ProductPhotosWords;
  onOpen?: (() => void) | undefined;
  testID: string;
}) {
  const [looking, setLooking] = useState(NONE);
  const opener = useRef<ComponentRef<typeof View>>(null);
  const total = photos.length;
  const several = total > 1;
  const large = several && (size === "card" || size === "shop");
  // A large one's width, and the last one the row has come near: the second is in view from the start.
  const across = useWindowDimensions().width - 2 * MARGIN - (size === "shop" ? SHOP_EDGE : EDGE);
  const [near, setNear] = useState(1);
  const drawnAt = !several || size === "shop" || size === "own" ? size : large ? "slide" : "strip";
  // Side by side they're as tall as one another, by the main one's shape.
  const frame = frameOf(drawnAt, photos[0]?.shape);
  const drawn = photos.map((photo, index) => (
    <CatalogPhoto
      key={photo.large || String(index)}
      later={large && index > near}
      photo={{
        uri: photo.small,
        shape: photo.shape,
        spoken: several ? `${words.nth(index + 1, total)}. ${photo.spoken}` : photo.spoken,
      }}
      words={{ kind: photo.kind, none: words.failed, failed: words.failed }}
      size={drawnAt}
      frame={frame}
      hint={words.hint}
      onPress={(from) => {
        opener.current = from;
        onOpen?.();
        setLooking({ address: photo.large, at: index, open: true });
      }}
      testID={several ? `${testID}-${String(index + 1)}` : testID}
    />
  ));
  const found = photos.findIndex((photo) => photo.large === looking.address);
  return (
    <>
      {several ? (
        <View style={styles.all}>
          {large ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.edges}
              contentContainerStyle={[styles.photos, styles.margins]}
              snapToInterval={across + GAP}
              decelerationRate="fast"
              scrollEventThrottle={100}
              onScroll={({ nativeEvent }) => {
                const shown = Math.round(nativeEvent.contentOffset.x / (across + GAP));
                setNear((last) => Math.max(last, shown + 1));
              }}
              testID={testID}
            >
              {drawn.map((photo) => (
                <View key={photo.key} style={{ width: across }}>
                  {photo}
                </View>
              ))}
            </ScrollView>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.photos}
              testID={testID}
            >
              {drawn}
            </ScrollView>
          )}
          {/* Each photo says it to a reader. */}
          {words.all(total) === "" ? null : (
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Txt variant="sub" testID={`${testID}-all`}>
                {words.all(total)}
              </Txt>
            </View>
          )}
        </View>
      ) : (
        drawn
      )}
      <OpenPhoto
        photos={photos}
        at={found === -1 ? Math.min(looking.at, total - 1) : found}
        open={looking.open}
        words={words}
        onNext={(at) => {
          setLooking({ address: photos[at]?.large ?? "", at, open: true });
        }}
        onClose={() => {
          setLooking((last) => ({ ...last, open: false }));
        }}
        returnTo={opener}
        testID={`${testID}-whole`}
      />
    </>
  );
}

/** The sheet over the page with the photo at `at`, while it's `open`. */
export function OpenPhoto({
  photos,
  at,
  open,
  words,
  onNext,
  onClose,
  returnTo,
  testID,
}: {
  photos: readonly ShownPhoto[];
  at: number;
  open: boolean;
  words: ProductPhotosWords;
  onNext: (at: number) => void;
  onClose: () => void;
  returnTo?: { current: ComponentRef<typeof View> | null } | undefined;
  testID: string;
}) {
  const total = photos.length;
  const several = total > 1;
  const photo = photos[at];
  if (!photo) return null;
  return (
    <WholePhoto
      open={open}
      photo={{ id: photo.large, small: photo.small, url: photo.large, read: "" }}
      words={{ ...words, label: words.one, spoken: photo.spoken }}
      title={several ? words.nth(at + 1, total) : words.one}
      kept
      beside={KIND_ROOM + (several ? NEXT_ROOM : 0)}
      onRetry={nothing}
      onClose={onClose}
      returnTo={returnTo}
      testID={testID}
    >
      {/* Heard with the photo already. */}
      {photo.kind ? (
        <View style={styles.kind} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <KindTag label={photo.kind} small={false} />
        </View>
      ) : null}
      {several ? (
        <Button
          kind="secondary"
          label={words.next}
          onPress={() => {
            const next = (at + 1) % total;
            // Its title, at once: what it shows is said when it's there.
            AccessibilityInfo.announceForAccessibility(words.nth(next + 1, total));
            onNext(next);
          }}
          testID={`${testID}-next`}
        />
      ) : null}
    </WholePhoto>
  );
}

/** A public photo keeps its address: trying it again needs no new answer. One withdrawn goes with the page's next. */
const nothing = () => undefined;

const styles = StyleSheet.create({
  all: { alignSelf: "stretch", gap: 4 },
  photos: { gap: GAP },
  // The large ones slide to the edges of the screen.
  edges: { marginHorizontal: -MARGIN },
  margins: { paddingHorizontal: MARGIN },
  kind: { alignItems: "center" },
});
