// M07 · The shop's own photos of a product, under the catalog's and never among them (T71; ADR-104, ADR-105). Made to be
// understood at a glance, as the founder asked: one box to press, « Ajouter une photo », then the camera or the phone's
// photos; each photo stands beside the last with a cross to take it away, and the box goes once there are three. Optional,
// and saved by the page's one button.
import { Image } from "expo-image";
import { useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { tp } from "../copy/index.ts";
import { useAnnounceRefusal } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useBroughtUp } from "../ui/News.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { color, hairline, radius, touch } from "../ui/theme.ts";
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
  /** The choice is open already: the Lab's. */
  asking?: boolean | undefined;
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
  asking: opened = false,
  held: holds,
}: OwnPhotosView & { held: boolean }) {
  const held = holds || picking;
  const [asking, setAsking] = useState(opened);
  const box = useRef<ComponentRef<typeof Pressable>>(null);
  const problem = useRef<ComponentRef<typeof View>>(null);
  useBroughtUp(stopped, problem);
  const words = error === null ? "" : error === "tooMany" ? tp("products.page.own.tooMany") : photoErrorWords(error);
  useAnnounceRefusal(error, words, stopped ?? 0, true);
  const from = (way: () => void) => () => {
    setAsking(false);
    way();
  };
  const first = photos.length === 0;
  // Past this, « Ajouter » is wider than a small box on a narrow phone: the plus says it, and a screen reader the words.
  const plusAlone = useWindowDimensions().fontScale > 1.5 && !first;
  const lively = held ? color.secondary : color.forest;
  return (
    <View style={styles.block} testID="products-own-photos">
      <Txt variant="strong">
        {tp("products.page.own.title")}
        <Room />
      </Txt>
      <Txt variant="sub" testID="products-own-hint">
        {tp("products.page.own.hint")}
        <Room />
      </Txt>
      <View style={styles.row}>
        {photos.map((photo, index) => (
          <View key={photo.key} style={styles.one}>
            <Small uri={photo.uri} spoken={tp("products.page.own.nth", { n: index + 1 })} at={index + 1} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tp("products.page.own.remove", { n: index + 1 })}
              accessibilityState={{ disabled: held }}
              disabled={held}
              onPress={photo.onRemove}
              style={styles.corner}
              testID={`products-own-remove-${String(index + 1)}`}
            >
              {({ pressed }) => (
                <View style={[styles.cross, held && styles.off, pressed && styles.pressed]}>
                  <Icon name="plus" size={16} color={held ? color.secondary : color.ink} />
                </View>
              )}
            </Pressable>
          </View>
        ))}
        {full ? null : (
          <Pressable
            ref={box}
            accessibilityRole="button"
            accessibilityLabel={tp("attach.gallery")}
            accessibilityState={{ disabled: held }}
            disabled={held}
            onPress={() => {
              setAsking(true);
            }}
            style={({ pressed }) => [
              styles.add,
              first ? styles.wide : styles.one,
              held && styles.off,
              pressed && styles.pressed,
            ]}
            testID="products-own-add"
          >
            <Icon name="plus" size={24} color={lively} />
            {plusAlone ? null : (
              <Txt variant={first ? "strong" : "sub"} style={[styles.addWords, { color: lively }]}>
                {tp(first ? "attach.gallery" : "products.page.own.more")}
                <Room />
              </Txt>
            )}
          </Pressable>
        )}
      </View>
      {error === null ? null : (
        <View ref={problem} collapsable={false}>
          <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="products-own-error">
            {words}
          </Txt>
        </View>
      )}
      <Sheet
        open={asking}
        title={tp("attach.gallery")}
        onClose={() => {
          setAsking(false);
        }}
        returnTo={box}
        testID="products-own-ways"
      >
        <Button label={tp("attach.camera")} onPress={from(onCamera)} testID="products-own-camera" />
        <Button
          kind="secondary"
          label={tp("storefront.presentation.choose")}
          onPress={from(onGallery)}
          testID="products-own-gallery"
        />
      </Sheet>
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

const styles = StyleSheet.create({
  block: { gap: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 },
  // Three side by side, whatever the phone's width.
  one: { width: "30%", aspectRatio: 1 },
  small: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: hairline.card,
    backgroundColor: color.surface,
  },
  drawn: { backgroundColor: color.surface },
  // The cross is small and what answers it isn't (T51).
  corner: { position: "absolute", top: 0, right: 0, width: touch, height: touch, alignItems: "flex-end", padding: 4 },
  cross: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
    transform: [{ rotate: "45deg" }],
  },
  add: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: radius.control,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.forest,
    backgroundColor: color.surface,
  },
  wide: { width: "100%", minHeight: 88, padding: 12 },
  addWords: { textAlign: "center" },
  off: { backgroundColor: color.cream, borderColor: color.control },
  pressed: { backgroundColor: color.cream },
});
