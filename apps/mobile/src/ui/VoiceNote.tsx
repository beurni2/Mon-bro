// A shop's own voice about its product (ADR-092; docs/plans/stage-6-app-product-details.md): one line that plays it, and
// stops it when it's pressed again. The sound is loaded at the press only (T52), by src/requests/sound.ts.
import { Pressable, StyleSheet, View } from "react-native";

import { ts } from "../copy/index.ts";
import { useAnnounce } from "./a11y.ts";
import { useStacked } from "./Card.tsx";
import { FillBar } from "./Gently.tsx";
import { Icon } from "./Icon.tsx";
import { color, ground, radius } from "./theme.ts";
import { HANG, Room, Txt } from "./Txt.tsx";

export type VoiceNoteView = {
  /** « Écouter la boutique »; « Votre message » on the shop's own page. */
  label: string;
  /** What a screen reader says of it where several shops' stand on one page. */
  spoken?: string | undefined;
  /** And while it plays: « Arrêter Maison Awa · Gounghin ». */
  stopSpoken: string;
  /** How long it is, in whole seconds. */
  seconds: number;
  /** While it's loaded, then the second it's at; null when it isn't playing. */
  heard: { at: number | null } | null;
  /** Why it couldn't be heard. */
  failed: string | null;
  onPress: () => void;
};

export const secondsSpoken = (seconds: number) =>
  seconds === 1 ? ts("sound.timeSpokenOne") : ts("sound.timeSpoken", { seconds });

export function VoiceNote({
  label,
  spoken = label,
  stopSpoken,
  seconds,
  heard,
  failed,
  onPress,
  testID,
}: VoiceNoteView & { testID: string }) {
  const stacked = useStacked();
  useAnnounce(failed, failed ?? undefined);
  const at = heard?.at == null ? null : Math.min(seconds, Math.floor(heard.at));
  const time =
    heard === null
      ? ts("sound.time", { seconds })
      : at === null
        ? ts("sound.loading")
        : ts("sound.of", { at, seconds });
  return (
    <View style={styles.block}>
      <Pressable
        accessibilityRole="button"
        // The second it's at isn't said: the shop is speaking.
        accessibilityLabel={`${heard === null ? spoken : stopSpoken}, ${secondsSpoken(seconds)}`}
        onPress={onPress}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        testID={testID}
      >
        <View style={styles.disc}>
          <Icon name={heard === null ? "play" : "stop"} size={18} color={color.cream} filled />
        </View>
        <View style={styles.words}>
          <View style={stacked ? undefined : styles.line} testID={`${testID}-line`}>
            <Txt variant="strong" style={stacked ? undefined : styles.label}>
              {label}
              <Room />
              {HANG}
            </Txt>
            <Txt variant="sub">
              {time}
              <Room />
            </Txt>
          </View>
          {heard === null ? null : <FillBar share={Math.min(1, (heard.at ?? 0) / seconds)} />}
        </View>
      </Pressable>
      {failed ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID={`${testID}-failed`}>
          {failed}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 62,
    padding: 10,
    borderRadius: radius.control,
    backgroundColor: ground.panel,
  },
  pressed: { opacity: 0.6 },
  disc: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.forest,
  },
  words: { flex: 1, gap: 6 },
  // At large text the time goes under the words (`useStacked`): Android shares the line rather than wrap it.
  line: { flexDirection: "row", alignItems: "center", columnGap: 8 },
  label: { flexGrow: 1, flexShrink: 1 },
});
