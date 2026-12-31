// M07 · The shop's own photos of a product, under the catalog's and never among them (T71; ADR-104, ADR-105): small ones
// side by side, each with « Retirer », then the two ways to add one while there's room. Optional, and saved by the page's
// one button.
import { Image } from "expo-image";
import { useRef, useState, type ComponentRef } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { useAnnounceRefusal } from "../ui/a11y.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { useBroughtUp } from "../ui/News.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { photoErrorWords, type AttachError } from "./Attachments.tsx";

export type OwnPhotosView = {
  photos: readonly { key: string; uri: string; onRemove: () => void }[];
  /** Three already: no more can be added. */
  full: boolean;
  /** A photo refused, or more of them than a product takes. */
  error: AttachError | "tooMany" | null;
  /** The save it stopped, by its press. */
  stopped: number | null;
  /** The phone is copying the one just picked. */
  picking: boolean;
  onGallery: () => void;
  onCamera: () => void;
};

/** `held`: while it's sent, or a message is being recorded, nothing changes or opens here. */
export function OwnPhotos({
  photos,
  full,
  error,
  stopped,
  picking,
  onGallery,
  onCamera,
  held: holds,
}: OwnPhotosView & { held: boolean }) {
  const held = holds || picking;
  const problem = useRef<ComponentRef<typeof View>>(null);
  useBroughtUp(stopped, problem);
  const words = error === null ? "" : error === "tooMany" ? tp("products.page.own.tooMany") : photoErrorWords(error);
  useAnnounceRefusal(error, words, stopped ?? 0, true);
  return (
    <View style={styles.block} testID="products-own-photos">
      <Txt variant="strong">
        {tp("products.page.own.title")}
        <Room />
      </Txt>
      <Txt variant="sub" testID="products-own-hint">
        {tp(full ? "products.page.own.full" : "products.page.own.hint")}
        <Room />
      </Txt>
      {photos.length > 0 ? (
        <View style={styles.row}>
          {photos.map((photo, index) => (
            <View key={photo.key} style={styles.one}>
              <Small uri={photo.uri} spoken={tp("products.page.own.nth", { n: index + 1 })} at={index + 1} />
              <Link
                role="button"
                label={tp("attach.remove")}
                accessibilityLabel={tp("products.page.own.remove", { n: index + 1 })}
                onPress={photo.onRemove}
                disabled={held}
                testID={`products-own-remove-${String(index + 1)}`}
              />
            </View>
          ))}
        </View>
      ) : null}
      {full ? null : (
        <View style={styles.ways}>
          <Link
            role="button"
            label={tp("storefront.presentation.choose")}
            onPress={onGallery}
            disabled={held}
            testID="products-own-gallery"
          />
          <Link
            role="button"
            label={tp("attach.camera")}
            onPress={onCamera}
            disabled={held}
            testID="products-own-camera"
          />
        </View>
      )}
      {error === null ? null : (
        <View ref={problem} collapsable={false}>
          <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="products-own-error">
            {words}
          </Txt>
        </View>
      )}
    </View>
  );
}

/** Whole, and kept nowhere on the phone: its owner's copy has a signed address (T14), which changes at each reading, so
 * the first stays until it can't be drawn (T52). */
function Small({ uri, spoken, at }: { uri: string; spoken: string; at: number }) {
  const [from, setFrom] = useState(uri);
  const [broken, setBroken] = useState<string | null>(null);
  if (broken === from && uri !== from) setFrom(uri);
  return (
    <View style={styles.small} accessible accessibilityRole="image" accessibilityLabel={spoken}>
      <Icon name="image" color={color.secondary} size={24} />
      {broken === from ? null : (
        <Image
          source={{ uri: from }}
          cachePolicy="none"
          contentFit="contain"
          style={[StyleSheet.absoluteFill, styles.drawn]}
          onError={() => {
            setBroken(from);
          }}
          testID={`products-own-photo-${String(at)}`}
        />
      )}
    </View>
  );
}

/** Three side by side on a phone as wide as most. */
const SIDE = 104;

const styles = StyleSheet.create({
  block: { gap: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 },
  one: { minWidth: SIDE, alignItems: "center" },
  small: {
    width: SIDE,
    height: SIDE,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: hairline.card,
    backgroundColor: color.surface,
  },
  drawn: { backgroundColor: color.surface },
  ways: { flexDirection: "row", flexWrap: "wrap", columnGap: 24 },
});
