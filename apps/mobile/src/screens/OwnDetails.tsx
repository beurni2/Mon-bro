// What a shop tells the buyers in its own words: a few written ones, and its voice, 30 seconds at most. Both optional,
// both saved by the page's one button. From the pictures the founder approved on 29 December 2026.
// - M07 · about its product (ADR-092; docs/plans/stage-6-app-product-details.md), under its price and its stock.
// - M20 · about itself (docs/plans/stage-6-app-shop-presentation.md), under its photo.
import { useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { useAnnounce, useFocusOnAttempt } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { useStacked } from "../ui/Card.tsx";
import { FillBar } from "../ui/Gently.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { useBroughtUp } from "../ui/News.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { secondsSpoken, VoiceNote, type VoiceNoteView } from "../ui/VoiceNote.tsx";

export type OwnDetailsView = {
  note: {
    value: string;
    onChange: (text: string) => void;
    most: number;
    /** A colleague changed the shop's details since the page was read. */
    moved: boolean;
    /** What's written looks like it holds a phone number: anyone will read it, and it stays as written (FQ157). */
    phone: boolean;
    /** Mon Bro took off what the shop had put: the page starts empty, and says why. */
    takenOff: boolean;
    error?: string | undefined;
  };
  voice: {
    /** The message as it stands on the page: recorded here, or the one buyers hear already. */
    kept: VoiceNoteView | null;
    /** While it records: the seconds gone; null before the microphone opened. */
    recording: { passed: number | null } | null;
    most: number;
    /** The one buyers hear goes with the save. */
    removed: boolean;
    trouble: string | null;
    /** The save this trouble stopped, by its press: it's brought into view, as the button is in the bar. */
    stopped: number | null;
    /** The phone holds the microphone: its settings are the way back. */
    onSettings: (() => void) | null;
    onRecord: () => void;
    onStop: () => void;
    onRemove: () => void;
  };
};

/** What stands under the note: what became of the one before, then the number it seems to hold, both when both are so. */
function hintOf(note: OwnDetailsView["note"], hint: string): string {
  const news = note.takenOff
    ? tp("products.page.details.takenOff")
    : note.moved
      ? tp("products.page.details.moved")
      : null;
  const phone = note.phone ? tp("products.page.details.phone") : null;
  if (news ?? phone) return [news, phone].filter(Boolean).join(" ");
  return note.value.length >= note.most ? tp("products.page.details.most", { count: note.most }) : hint;
}

/** `busy`: while it's sent, nothing changes under it. */
export function OwnDetails({
  note,
  voice,
  busy,
  attempt,
  focusOnError,
  words,
  quiet = false,
}: OwnDetailsView & {
  busy: boolean;
  attempt: number;
  focusOnError: boolean;
  /** The note's label and hint, where it isn't about a product. */
  words?: { label: string; hint: string } | undefined;
  /** The voice's box waits behind a link until it's asked for, or has something to show. */
  quiet?: boolean;
}) {
  const [asked, setAsked] = useState(!quiet);
  // The link that opened the box goes: the reader goes on from its button.
  const record = useRef<ComponentRef<typeof Pressable>>(null);
  useFocusOnAttempt(quiet && asked ? 1 : 0, true, record, null);
  const block = useRef<ComponentRef<typeof View>>(null);
  useBroughtUp(voice.stopped, block);
  // Again by each save it stops.
  useAnnounce(voice.trouble && `${voice.trouble} ${String(voice.stopped)}`, voice.trouble ?? undefined);
  const phone = tp("products.page.details.phone");
  useAnnounce(note.phone ? phone : null, phone);
  return (
    <View style={styles.block} testID="products-details">
      <TextField
        label={words?.label ?? tp("products.page.details.label")}
        value={note.value}
        onChange={note.onChange}
        multiline
        autoCapitalize="sentences"
        maxLength={note.most}
        hint={hintOf(note, words?.hint ?? tp("products.page.details.hint"))}
        error={note.error}
        attempt={attempt}
        focusOnError={focusOnError}
        editable={!busy}
        testID="products-note"
      />
      {voice.recording ? (
        <Recording passed={voice.recording.passed} most={voice.most} onStop={voice.onStop} />
      ) : voice.kept ? (
        <View>
          <VoiceNote {...voice.kept} testID="products-voice" />
          <View style={styles.links}>
            <Link
              role="button"
              label={tp("products.page.details.again")}
              accessibilityLabel={tp("products.page.details.againSpoken")}
              onPress={voice.onRecord}
              disabled={busy}
              testID="products-voice-again"
            />
            <Link
              role="button"
              label={tp("products.page.details.remove")}
              accessibilityLabel={tp("products.page.details.removeSpoken")}
              onPress={voice.onRemove}
              disabled={busy}
              testID="products-voice-remove"
            />
          </View>
        </View>
      ) : !asked && !voice.removed && !voice.trouble ? (
        <Link
          role="button"
          chevron
          expanded={false}
          label={tp("products.page.details.add")}
          onPress={() => {
            setAsked(true);
          }}
          disabled={busy}
          testID="products-voice-open"
        />
      ) : (
        <View style={styles.offer}>
          <Button
            ref={record}
            kind="secondary"
            icon="mic"
            label={tp("products.page.details.record")}
            onPress={voice.onRecord}
            disabled={busy}
            testID="products-voice-record"
          />
          <Txt variant="sub" testID="products-voice-hint">
            {tp(voice.removed ? "products.page.details.removed" : "products.page.details.recordHint")}
          </Txt>
        </View>
      )}
      {voice.trouble ? (
        <View ref={block} collapsable={false}>
          <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="products-voice-trouble">
            {voice.trouble}
          </Txt>
          {voice.onSettings ? (
            <Link
              label={tp("products.page.details.settings")}
              onPress={voice.onSettings}
              chevron
              testID="products-voice-settings"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Recording({ passed, most, onStop }: { passed: number | null; most: number; onStop: () => void }) {
  const at = passed ?? 0;
  const stacked = useStacked();
  return (
    <View style={styles.recording} testID="products-voice-recording">
      <View style={styles.line}>
        <Icon name="mic" size={24} color={color.forest} />
        <View style={[styles.grow, stacked ? undefined : styles.line]} testID="products-voice-recording-line">
          <Txt variant="strong" style={stacked ? undefined : styles.grow}>
            {tp("products.page.details.recording")}
            <Room />
          </Txt>
          {/* Silent while recording: read on demand, never announced each second (T51). */}
          <Txt
            variant="strong"
            accessibilityRole="timer"
            accessibilityLabel={secondsSpoken(at)}
            testID="products-voice-at"
          >
            {tp("products.page.details.recorded", { at, most })}
            <Room />
          </Txt>
        </View>
      </View>
      <FillBar share={at / most} />
      <Button
        kind="secondary"
        icon="stop"
        label={tp("products.page.details.stop")}
        onPress={onStop}
        testID="products-voice-stop"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 16 },
  offer: { gap: 6 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 24 },
  recording: {
    gap: 12,
    padding: 16,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.forest,
    backgroundColor: color.surface,
  },
  // At large text the seconds go under the words (`useStacked`).
  line: { flexDirection: "row", alignItems: "center", columnGap: 10 },
  grow: { flexGrow: 1, flexShrink: 1 },
});
