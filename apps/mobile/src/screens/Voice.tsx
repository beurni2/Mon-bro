// B05's voice (Stage 2A slice 4; ai §11.1; T51, T70; FQ96; docs/plans/stage-2a-app-voice.md), drawn
// after handoff 4's part 1 frames (F10 to F19, arrived on 19 December, brought in by
// `app/st2a-handoff-4-export`), from the brand's components meanwhile:
// - the words' field with the microphone beside it (B05 / Micro), or held (B05 / Voix indisponible),
//   and the one line under it each time: where a recording goes, the phone's refusal with its
//   settings (B05 / Média refusé), or why the microphone is held;
// - B05 / Consentement: the disclosure of the version in force, from the app's own strings (FQ96);
// - B05 / Enregistrement: the time left, counted from 30, and "Arrêter";
// - B05 / Transcription en cours, with "Annuler";
// - B05 / Transcription: the transcript in an editable field, "Continuer" and "Recommencer";
// - B05 / Parole pas claire, Enregistrement interrompu, Transcription impossible.
// The flow (src/requests/dictation.ts) holds every piece of state; these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { Pressable, StyleSheet, View } from "react-native";

import { MOST_MESSAGE } from "../api/guidance.ts";
import { disclosureOf } from "../api/voice.ts";
import { tb } from "../copy/index.ts";
import type { Mic, VoiceView } from "../requests/dictation.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField, TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { color, radius, touch } from "../ui/theme.ts";
import { FindZones } from "./Find.tsx";

/** What B05's field draws of the voice: the microphone, and its line. */
export type VoiceSlot = {
  mic: Mic;
  refused: boolean;
  onMic: () => void;
  onSettings: () => void;
};

/** The microphone beside the words: 48 points, named for a screen reader (T51), held when voice
 * can't be used now. */
export function MicButton({ mic, onPress }: { mic: NonNullable<Mic>; onPress: () => void }) {
  const held = mic.kind === "held";
  return (
    <Pressable
      testID="voice-mic"
      onPress={held ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={tb("voice.mic")}
      accessibilityState={{ disabled: held }}
      style={({ pressed }) => [styles.mic, held && styles.micHeld, pressed && !held ? styles.micPressed : null]}
    >
      <Icon name="mic" color={held ? color.secondary : color.forest} />
    </Pressable>
  );
}

/** "Ta recherche", its field and, when B05 is guided, the microphone and its line. */
export function WordsField({
  words,
  onWords,
  onSearch,
  maxLength,
  voice,
}: {
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  maxLength: number;
  voice?: VoiceSlot | null | undefined;
}) {
  const mic = voice?.mic ?? null;
  return (
    <View style={styles.stack}>
      <Txt variant="strong">{tb("find.words")}</Txt>
      <View style={styles.row}>
        <View style={styles.grow}>
          <SearchField
            label={tb("find.words")}
            value={words}
            onChange={onWords}
            onSubmit={onSearch}
            maxLength={maxLength}
            testID="find-words"
          />
        </View>
        {mic && voice ? <MicButton mic={mic} onPress={voice.onMic} /> : null}
      </View>
      {mic && voice ? <VoiceLine mic={mic} refused={voice.refused} onSettings={voice.onSettings} /> : null}
    </View>
  );
}

/** The one line under the field: where a recording goes, or why the microphone can't be used. */
function VoiceLine({ mic, refused, onSettings }: { mic: NonNullable<Mic>; refused: boolean; onSettings: () => void }) {
  // The phone's refusal answers a press of the microphone: said once, on iOS too (T51).
  useAnnounce(refused && mic.kind !== "held" ? "refused" : null, tb("voice.refused"));
  if (mic.kind === "held")
    return (
      <Txt
        variant={mic.why === "offline" ? "body" : "sub"}
        // Offline is said as it comes; voice off is said by the flow when it answers a recording.
        {...(mic.why === "offline" ? { accessibilityLiveRegion: "polite" as const } : {})}
        testID={`voice-held-${mic.why}`}
      >
        {tb(mic.why === "offline" ? "voice.heldOffline" : "voice.heldOff")}
      </Txt>
    );
  if (refused)
    return (
      <View style={styles.stack} testID="voice-refused">
        <Txt>{tb("voice.refused")}</Txt>
        <Link label={tb("voice.settings")} onPress={onSettings} testID="voice-settings" />
      </View>
    );
  return (
    <Txt variant="sub" testID="voice-notice">
      {tb("voice.notice")}
    </Txt>
  );
}

/** B05 / Voix indisponible's second line, offline: under the zones, nothing goes. */
export function VoiceOfflineNote() {
  return (
    <Txt variant="sub" testID="voice-offline-note">
      {tb("voice.offlineNote")}
    </Txt>
  );
}

export type FindVoiceProps = {
  view: Exclude<VoiceView, { kind: "idle" } | { kind: "refused" }>;
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  zones: readonly string[];
  voice: VoiceSlot;
  onAccept: () => void;
  onStop: () => void;
  onWrite: () => void;
  onRetry: () => void;
  onAgain: () => void;
  onEdit: (text: string) => void;
  onGo: () => void;
};

/** B05's voice steps, each over B05 as a screen of its own. */
export function FindVoice(props: FindVoiceProps) {
  const { view } = props;
  // Said once as it appears, on iOS too (a live region speaks only on Android, and only on a change):
  // the consent that didn't go, the transcription on its way, the transcript to check, and each
  // stop's line (T51). Never while recording.
  const said =
    view.kind === "consent"
      ? view.failed
        ? tb("voice.consentFailed")
        : null
      : view.kind === "sending"
        ? tb("voice.sendingBody")
        : view.kind === "transcript"
          ? tb("voice.transcriptTitle")
          : stopLine(view);
  useAnnounce(said === null ? null : `${view.kind}:${said}`, said ?? undefined);
  if (view.kind === "consent") {
    const words = disclosureOf(view.version);
    return (
      <Screen
        title={tb("find.title")}
        onBack={props.onWrite}
        backLabel={tb("voice.writeBack")}
        dock={
          <View style={styles.stack}>
            {view.failed ? (
              <Txt variant="sub" testID="voice-consent-failed">
                {tb("voice.consentFailed")}
              </Txt>
            ) : null}
            {words.length > 0 ? (
              <Button
                label={tb("voice.accept")}
                busy={view.busy}
                busyLabel={tb("voice.acceptBusy")}
                onPress={props.onAccept}
                testID="voice-accept"
              />
            ) : null}
            <Button kind="text" label={tb("voice.write")} onPress={props.onWrite} testID="voice-write" />
          </View>
        }
        testID="voice-consent"
      >
        <Txt variant="title" accessibilityRole="header">
          {tb("voice.consentTitle")}
        </Txt>
        {words.map((key) => (
          <Txt key={key}>{tb(key)}</Txt>
        ))}
      </Screen>
    );
  }
  if (view.kind === "recording") {
    return (
      <Screen
        title={tb("find.title")}
        onBack={props.onWrite}
        backLabel={tb("voice.abandonBack")}
        dock={<Button label={tb("voice.stop")} onPress={props.onStop} testID="voice-stop" />}
        testID="voice-recording"
      >
        <Txt variant="title" accessibilityRole="header">
          {tb("voice.recordingTitle")}
        </Txt>
        <View style={styles.clock}>
          <Icon name="mic" color={color.forest} size={40} />
          <Txt variant="fine">{tb("voice.left")}</Txt>
          {/* Silent while recording: the time is read on demand, never announced each second (T51). */}
          <Txt
            variant="amount"
            tone="forest"
            accessibilityLabel={
              view.left === 1 ? tb("voice.leftSpokenOne") : tb("voice.leftSpoken", { seconds: String(view.left) })
            }
            testID="voice-left"
          >
            {`0:${String(view.left).padStart(2, "0")}`}
          </Txt>
          <Txt variant="sub">{tb("voice.most")}</Txt>
        </View>
      </Screen>
    );
  }
  if (view.kind === "sending") {
    return (
      <Screen
        title={tb("find.title")}
        onBack={props.onWrite}
        backLabel={tb("voice.cancelBack")}
        dock={<Button kind="secondary" label={tb("voice.cancel")} onPress={props.onWrite} testID="voice-cancel" />}
        testID="voice-sending"
      >
        <View style={styles.stack}>
          <Txt variant="title" accessibilityRole="header">
            {tb("voice.sendingTitle")}
          </Txt>
          <Txt>{tb("voice.sendingBody")}</Txt>
        </View>
      </Screen>
    );
  }
  if (view.kind === "transcript") {
    const empty = view.text.trim() === "";
    return (
      <Screen
        title={tb("find.title")}
        onBack={props.onWrite}
        backLabel={tb("voice.transcriptBack")}
        dock={
          <View style={styles.stack}>
            <Button label={tb("voice.go")} disabled={empty} onPress={props.onGo} testID="voice-go" />
            <Button kind="secondary" label={tb("voice.again")} onPress={props.onAgain} testID="voice-again" />
          </View>
        }
        testID="voice-transcript"
      >
        <Txt variant="title" accessibilityRole="header">
          {tb("voice.transcriptTitle")}
        </Txt>
        <TextField
          label={tb("find.words")}
          value={view.text}
          onChange={props.onEdit}
          multiline
          maxLength={MOST_MESSAGE}
          autoCapitalize="none"
          hint={tb("voice.transcriptHint")}
          testID="voice-text"
        />
      </Screen>
    );
  }
  // Parole pas claire, Enregistrement interrompu, Transcription impossible: B05's field, the line,
  // and the way on or back to typing.
  const line = stopLine(view) ?? "";
  const retry = view.kind === "failed" && view.retry;
  return (
    <Screen
      title={tb("find.title")}
      onBack={props.onWrite}
      backLabel={tb("find.back")}
      dock={
        <View style={styles.stack}>
          <Button
            label={retry ? tb("voice.retry") : tb("voice.again")}
            onPress={retry ? props.onRetry : props.onAgain}
            testID={retry ? "voice-retry" : "voice-again"}
          />
          <Button kind="text" label={tb("voice.write")} onPress={props.onWrite} testID="voice-write" />
        </View>
      }
      testID={`voice-${view.kind}`}
    >
      <View style={styles.stack}>
        <Txt variant="strong">{tb("find.words")}</Txt>
        <View style={styles.row}>
          <View style={styles.grow}>
            <SearchField
              label={tb("find.words")}
              value={props.words}
              onChange={props.onWords}
              onSubmit={props.onSearch}
              maxLength={MOST_MESSAGE}
              testID="find-words"
            />
          </View>
          {props.voice.mic ? <MicButton mic={props.voice.mic} onPress={props.voice.onMic} /> : null}
        </View>
        <Txt testID="voice-line">{line}</Txt>
      </View>
      {props.zones.length > 0 ? <FindZones zones={props.zones} /> : null}
    </Screen>
  );
}

/** The line of a stop (Parole pas claire, Enregistrement interrompu, Transcription impossible), or
 * null for the other steps. */
function stopLine(view: FindVoiceProps["view"]): string | null {
  if (view.kind === "unclear") return tb("voice.unclear");
  if (view.kind === "interrupted") return tb("voice.interrupted");
  if (view.kind !== "failed") return null;
  if (view.why === "consent") return tb("voice.consentUnread");
  return view.retry ? tb("voice.failed") : tb("voice.failedAgain");
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  row: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  grow: { flex: 1 },
  mic: {
    width: touch,
    minHeight: touch,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.forest,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  micHeld: { borderStyle: "dashed", borderColor: color.control },
  micPressed: { backgroundColor: color.cream },
  clock: { alignItems: "center", gap: 8, paddingVertical: 48 },
});

/** B29 / Transcription vocale: the account's consent, read from the server (FQ96). */
export type ConsentCard =
  | { kind: "loading" }
  /** Couldn't be read: offline, or the service down. */
  | { kind: "stopped"; offline: boolean }
  /** `earlier`: given for a disclosure no longer in force, so the next recording asks again. */
  | { kind: "given"; at: string | null; earlier: boolean; busy: boolean; offline: boolean; failed: boolean }
  | { kind: "none" };

/** The card in Mes préférences, between Mes zones and the rest: given, with "Retirer mon accord", or
 * none, said once for both modes. `now` writes the date as the app writes others (T48). */
export function VoiceConsentCard({
  card,
  now,
  onWithdraw,
  onRetry,
}: {
  card: ConsentCard;
  now: string;
  onWithdraw: () => void;
  onRetry: () => void;
}) {
  useAnnounce(card.kind === "given" && card.failed ? "withdraw-failed" : null, tb("voice.withdrawFailed"));
  return (
    <Card testID="settings-voice">
      <Txt variant="section">{tb("voice.consentTitle")}</Txt>
      {card.kind === "loading" ? (
        <Txt variant="sub">{tb("voice.prefsLoading")}</Txt>
      ) : card.kind === "stopped" ? (
        <View style={styles.stack} testID="settings-voice-stopped">
          <Txt>{card.offline ? tb("voice.prefsOffline") : tb("voice.prefsFailed")}</Txt>
          {card.offline ? null : <Link label={tb("voice.retry")} onPress={onRetry} testID="settings-voice-retry" />}
        </View>
      ) : card.kind === "given" ? (
        <View style={styles.stack} testID="settings-voice-given">
          <Txt variant="strong">{tb("voice.given")}</Txt>
          {card.at ? (
            <Txt
              variant="sub"
              accessibilityLabel={tb("voice.givenAt", { date: formatFullDateTime(new Date(card.at)) })}
            >
              {tb("voice.givenAt", { date: formatDateTime(new Date(card.at), { now: new Date(now) }) })}
            </Txt>
          ) : null}
          <Txt>{tb("voice.scope")}</Txt>
          {card.earlier ? (
            <Txt variant="sub" testID="settings-voice-earlier">
              {tb("voice.noneBody")}
            </Txt>
          ) : null}
          {card.failed ? (
            <Txt variant="sub" testID="settings-voice-failed">
              {tb("voice.withdrawFailed")}
            </Txt>
          ) : null}
          <Button
            kind="secondary"
            label={tb("voice.withdraw")}
            busy={card.busy}
            busyLabel={tb("voice.withdrawBusy")}
            disabled={card.offline}
            {...(card.offline ? { hint: tb("voice.withdrawOffline") } : {})}
            onPress={onWithdraw}
            testID="settings-voice-withdraw"
          />
          <Txt variant="sub">{tb("voice.withdrawNote")}</Txt>
        </View>
      ) : (
        <View style={styles.stack} testID="settings-voice-none">
          <Txt variant="strong">{tb("voice.none")}</Txt>
          <Txt variant="sub">{tb("voice.noneBody")}</Txt>
        </View>
      )}
    </Card>
  );
}
