// A private photo on a page (the contract's PrivatePhoto; T14; src/api/photos.ts): its small copy, whole in
// its box, never cached, in memory or on disk; its label shows until it has loaded. A press opens the whole
// photo in a sheet, loaded only then (T52, ux §22: « load full photos on demand »), and a press on that one
// shows it larger, to look at a detail (ux §03: « tap-to-zoom »).
// `WholePhoto` opens a catalog product's photos too (src/ui/CatalogPhotos.tsx): public ones, which may stay
// in the phone's cache (`kept`), so that looking twice doesn't load twice (T52).
import { Image } from "expo-image";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useOnline } from "../api/online.ts";
import type { PrivatePhoto as Photo } from "../api/photos.ts";
import { useAnnounce } from "./a11y.ts";
import { Button } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { Sheet } from "./Sheet.tsx";
import { color, hairline, radius } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** The words of the page it's on, to a buyer or to a shop. */
export type PhotoWords = {
  /** In its place until it has loaded. */
  label: string;
  /** The open photo's title, and what a screen reader hears. */
  spoken: string;
  /** What a press on it does, then one on the open photo. */
  hint: string;
  larger: string;
  whole: string;
  loading: string;
  failed: string;
  retry: string;
  close: string;
};

/** Android's own requests for an image never time out: past this, a photo still loading can be tried again. */
const LATE_MS = 30_000;

/** Loads an image from the address it had when it was first drawn, whatever newer ones the answers bring:
 * each signs its own, and an image that isn't cached would load again (T52). One that couldn't be loaded, its
 * address ended or the network cut, is tried again at the newest: at once if that's another, then with the
 * page's next answer (`read`) or when the network is back, and when `again` is called. One that's late goes on
 * loading, and is tried again at the same times. */
function useLoaded(address: string, read: string) {
  const online = useOnline();
  const now = `${read} ${String(online)}`;
  const [from, setFrom] = useState({ uri: address, turn: 0 });
  const [stopped, setStopped] = useState<{ at: string; failed: boolean } | null>(
    address ? null : { at: now, failed: true },
  );
  const [shown, setShown] = useState(false);
  const again = () => {
    setFrom({ uri: address, turn: from.turn + 1 });
    setStopped(null);
  };
  // Something changed since it stopped: tried again if it can be, once.
  if (stopped !== null && stopped.at !== now) {
    if (online) again();
    else setStopped({ ...stopped, at: now });
  }
  const loading = !shown && stopped === null;
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => {
      setStopped({ at: now, failed: false });
    }, LATE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [loading, now, from]);
  const state: "shown" | "failed" | "late" | "loading" = shown
    ? "shown"
    : stopped === null
      ? "loading"
      : stopped.failed
        ? "failed"
        : "late";
  return {
    state,
    uri: from.uri,
    /** A new try is a new image: the late events of the one before aren't taken for its own. */
    key: `${String(from.turn)} ${from.uri}`,
    onLoad: () => {
      setStopped(null);
      setShown(true);
    },
    onError: () => {
      setShown(false);
      if (from.uri === address) setStopped({ at: now, failed: true });
      else again();
    },
    again,
  };
}

export function PrivatePhoto({
  photo,
  words,
  onRetry,
  testID,
}: {
  photo: Photo;
  words: PhotoWords;
  /** Reads the page again: a photo that can't be opened may have an address that ended. */
  onRetry: () => void;
  testID: string;
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<ComponentRef<typeof View>>(null);
  const { state, uri, key, onLoad, onError } = useLoaded(photo.small, photo.read);
  return (
    <>
      <Pressable
        ref={opener}
        accessibilityRole="imagebutton"
        accessibilityLabel={state === "failed" ? `${words.spoken}. ${words.failed}` : words.spoken}
        accessibilityHint={words.hint}
        onPress={() => {
          setOpen(true);
        }}
        style={({ pressed }) => [styles.box, styles.small, pressed ? styles.pressed : null]}
        testID={`${testID}-open`}
      >
        {state === "shown" ? null : (
          <>
            <Icon name="image" color={color.ink} size={24} />
            <Txt variant="fine" tone="ink">
              {words.label}
            </Txt>
          </>
        )}
        {state === "failed" ? (
          <Txt variant="fine">{words.failed}</Txt>
        ) : (
          <Image
            key={key}
            source={{ uri }}
            cachePolicy="none"
            contentFit="contain"
            style={StyleSheet.absoluteFill}
            onLoad={onLoad}
            onError={onError}
            testID={testID}
          />
        )}
      </Pressable>
      <WholePhoto
        open={open}
        photo={photo}
        words={words}
        onRetry={onRetry}
        onClose={() => {
          setOpen(false);
        }}
        returnTo={opener}
        testID={`${testID}-whole`}
      />
    </>
  );
}

/** The whole photo, as large as the screen allows, and « Fermer ». */
export function WholePhoto({
  open,
  photo,
  words,
  title = words.spoken,
  kept = false,
  beside = 0,
  children,
  onRetry,
  onClose,
  returnTo,
  testID,
}: {
  open: boolean;
  photo: Photo;
  words: PhotoWords;
  /** Over it, when that isn't all that a screen reader hears of it. */
  title?: string;
  /** A public photo: it may stay in the phone's cache. A private one never does (T14). */
  kept?: boolean;
  /** What's under the photo, over « Fermer », and the height it takes. */
  children?: ReactNode;
  beside?: number;
  onRetry: () => void;
  onClose: () => void;
  returnTo?: { current: ComponentRef<typeof View> | null } | undefined;
  testID: string;
}) {
  return (
    <Sheet open={open} title={title} onClose={onClose} returnTo={returnTo} testID={testID}>
      {/* A sheet draws what it holds only while it's open: nothing of the photo loads before, or stays after.
          Another photo in the same sheet starts again, whole. */}
      <Loaded
        key={photo.id}
        photo={photo}
        words={words}
        kept={kept}
        beside={beside}
        onRetry={onRetry}
        testID={testID}
      />
      {children}
      <Button kind="secondary" label={words.close} onPress={onClose} testID={`${testID}-close`} />
    </Sheet>
  );
}

/** How much larger a press shows it. The image is laid out at this size from the start and drawn smaller, so
 * that it's loaded and decoded once. */
const LARGER = 2.5;
/** What the sheet holds beside the photo at the usual text size: its handle, its title and « Fermer ». */
const AROUND = 200;
/** The least the photo gets, and all its place takes while there's none to show, so that « Réessayer » and
 * « Fermer » are both in view. */
const LEAST = 220;

function Loaded({
  photo,
  words,
  kept,
  beside,
  onRetry,
  testID,
}: {
  photo: Photo;
  words: PhotoWords;
  kept: boolean;
  beside: number;
  onRetry: () => void;
  testID: string;
}) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const height = Math.max(LEAST, Math.round(window.height * 0.9) - AROUND - beside - insets.bottom);
  const [width, setWidth] = useState(0);
  const { state, uri, key, onLoad, onError, again } = useLoaded(photo.url, photo.read);
  /** « Réessayer » stays while it's tried again: a reader's focus is on it. */
  const [retried, setRetried] = useState(false);
  /** Where it was pressed, which the larger photo is centred on. */
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const across = useRef<ComponentRef<typeof ScrollView>>(null);
  const down = useRef<ComponentRef<typeof ScrollView>>(null);
  const times = at ? LARGER : 1;
  const loading = state === "loading" || state === "late";
  /** It didn't come, or is slow to: « Réessayer » is there until it does, in the same place under the finger. */
  const none = state === "failed" || state === "late" || (retried && state === "loading");
  useAnnounce(loading ? null : state, state === "failed" ? words.failed : words.spoken);
  return (
    <>
      <View
        style={[styles.box, { height: none ? LEAST : height }]}
        onLayout={(event) => {
          setWidth(event.nativeEvent.layout.width - 2 * EDGE);
        }}
        testID={`${testID}-box`}
      >
        {state === "shown" ? null : <Txt variant="fine">{loading ? words.loading : words.failed}</Txt>}
        {state === "failed" || width === 0 ? null : (
          <ScrollView
            horizontal
            ref={across}
            testID={`${testID}-across`}
            style={StyleSheet.absoluteFill}
            scrollEnabled={at !== null}
            bounces={false}
            showsHorizontalScrollIndicator={false}
            onContentSizeChange={() => {
              across.current?.scrollTo({ x: at ? at.x * LARGER - width / 2 : 0, animated: false });
            }}
          >
            <ScrollView
              ref={down}
              testID={`${testID}-down`}
              style={{ width: width * times, height: height - 2 * EDGE }}
              nestedScrollEnabled
              scrollEnabled={at !== null}
              bounces={false}
              showsVerticalScrollIndicator={false}
              onContentSizeChange={() => {
                down.current?.scrollTo({ y: at ? at.y * LARGER - height / 2 : 0, animated: false });
              }}
            >
              <Pressable
                disabled={state !== "shown"}
                accessibilityRole="imagebutton"
                accessibilityLabel={state === "shown" ? words.spoken : words.loading}
                accessibilityHint={at ? words.whole : words.larger}
                onPress={({ nativeEvent }) => {
                  // A screen reader's press has no place: the middle.
                  const { locationX, locationY } = nativeEvent as { locationX?: number; locationY?: number };
                  setAt((now) => (now ? null : { x: locationX ?? width / 2, y: locationY ?? height / 2 }));
                }}
                style={{ width: width * times, height: (height - 2 * EDGE) * times }}
                testID={`${testID}-larger`}
              >
                {/* The image itself never changes: a new size or style could load it again. */}
                <View
                  pointerEvents="none"
                  style={{
                    width: width * LARGER,
                    height: (height - 2 * EDGE) * LARGER,
                    transformOrigin: "top left",
                    transform: [{ scale: times / LARGER }],
                  }}
                >
                  <Image
                    key={key}
                    source={{ uri }}
                    cachePolicy={kept ? "disk" : "none"}
                    contentFit="contain"
                    style={StyleSheet.absoluteFill}
                    onLoad={onLoad}
                    onError={onError}
                    testID={`${testID}-image`}
                  />
                </View>
              </Pressable>
            </ScrollView>
          </ScrollView>
        )}
      </View>
      {state === "shown" ? <Txt variant="sub">{at ? words.whole : words.larger}</Txt> : null}
      {none ? (
        <Button
          label={words.retry}
          busy={state === "loading"}
          busyLabel={words.loading}
          onPress={() => {
            setRetried(true);
            setAt(null);
            again();
            onRetry();
          }}
          testID={`${testID}-retry`}
        />
      ) : null}
    </>
  );
}

/** The box's edge on each side. */
const EDGE = 1.5;

const styles = StyleSheet.create({
  box: {
    alignSelf: "stretch",
    borderRadius: radius.control,
    borderWidth: EDGE,
    borderStyle: "dashed",
    borderColor: hairline.card,
    overflow: "hidden",
    backgroundColor: color.cream,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  small: { minHeight: 180, padding: 8 },
  pressed: { opacity: 0.6 },
});
