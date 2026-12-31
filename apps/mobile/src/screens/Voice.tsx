// B05's voice (Stage 2A slice 4; ai §11.1; T51, T70; FQ96; docs/plans/stage-2a-app-voice.md), and
// M07's, in vous and in Espace Pro's frame (slice 5; docs/plans/stage-2a-app-pro-search.md), rebuilt
// from handoff 4's part 1 frames (F10 to F19 and F22 to F24; docs/plans/stage-2a-app-frames.md):
// - the words' field, growing with the words, with the microphone beside it (B05 / Micro), or held
//   (B05 / Voix indisponible), and the one line under it each time: where a recording goes, the
//   phone's refusal with "Ouvrir les réglages" (B05 / Média refusé), or why the microphone is held;
// - B05 / Consentement: the disclosure of the version in force, from the app's own strings (FQ96);
// - B05 / Enregistrement: the time left, counted from 30, "Arrêter" and, under it, the way to drop
//   the recording, with no back arrow (F13; an iPhone has no back button, T51);
// - B05 / Transcription en cours, its line with the clock and "Annuler", with no back arrow (F14);
// - B05 / Transcription: the transcript in an editable field, "Continuer" and "Recommencer";
// - B05 / Parole pas claire, Enregistrement interrompu, Transcription impossible: the field, its line
//   and the way on, with no zones (F16 to F18).
// The flow (src/requests/dictation.ts) holds every piece of state; these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { useRef, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { MOST_MESSAGE } from "../api/guidance.ts";
import { disclosureOf, type VoiceKey } from "../api/voice.ts";
import { tb, tp, type Vars } from "../copy/index.ts";
import type { Mic, VoiceView } from "../requests/dictation.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField, WordsBox } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { color, radius, touch } from "../ui/theme.ts";

/** The voice's words in the screen's address: `voice.<key>` from `buyer.json` on B05 (tu), from
 * `pro.json` on M07 (vous). */
export type VoiceWords = (key: VoiceKey, vars?: Vars) => string;
export const buyerVoice: VoiceWords = (key, vars) => tb(`voice.${key}`, vars);
export const proVoice: VoiceWords = (key, vars) => tp(`voice.${key}`, vars);

/** The screen around a voice step: B05's own, or Espace Pro's on M07 (`src/screens/ProGuided.tsx`). */
export type VoiceFrame = (parts: {
  testID: string;
  onBack: () => void;
  backLabel: string;
  /** The step's dock has no way back of its own (Enregistrement, Transcription): a frame with no
   * back row of its own draws `backLabel` there. */
  dockBack: boolean;
  /** No back arrow on screen while recording or waiting for the transcript (F13, F14): the dock's
   * buttons are the way on and back, and Android's Back still leaves the step. A step whose dock has
   * no way back of its own draws `backLabel` there, since an iPhone has no back button (T51). */
  noBack?: boolean | undefined;
  dock: ReactNode;
  children: ReactNode;
}) => ReactNode;
/** A buyer's page around it: B05's, or B10's under its own title. */
export const buyerFrame =
  (title: string): VoiceFrame =>
  ({ testID, onBack, backLabel, dockBack, noBack, dock, children }) => (
    <Screen
      title={title}
      {...(noBack ? {} : { onBack, backLabel })}
      dock={
        noBack && dockBack ? (
          <View style={styles.stack}>
            {dock}
            <Button kind="text" label={backLabel} onPress={onBack} testID="voice-back" />
          </View>
        ) : (
          dock
        )
      }
      testID={testID}
    >
      {children}
    </Screen>
  );

/** What the field draws of the voice: the microphone, and its line. */
export type VoiceSlot = {
  mic: Mic;
  refused: boolean;
  onMic: () => void;
  onSettings: () => void;
};

/** The microphone beside the words: 48 points, named for a screen reader (T51), held when voice
 * can't be used now. */
export function MicButton({
  mic,
  onPress,
  w = buyerVoice,
}: {
  mic: NonNullable<Mic>;
  onPress: () => void;
  w?: VoiceWords | undefined;
}) {
  const held = mic.kind === "held";
  return (
    <Pressable
      testID="voice-mic"
      onPress={held ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={w("mic")}
      accessibilityState={{ disabled: held }}
      style={({ pressed }) => [styles.mic, held && styles.micHeld, pressed && !held ? styles.micPressed : null]}
    >
      <Icon name="mic" color={held ? color.secondary : color.forest} />
    </Pressable>
  );
}

/** "Ta recherche" ("Votre recherche" on M07), its field and, when the screen is guided, the
 * microphone and its line. Without the microphone, B05's catalog search draws « Rechercher » beside
 * the field (handoff 4's part 3, F01 to F04): the same send as the keyboard's key, both held while a
 * search is read (F03; part 3's decision 1: « neutralisés ensemble pendant la lecture »). */
export function WordsField({
  words,
  onWords,
  onSearch,
  maxLength,
  voice,
  search,
  label = tb("find.words"),
  w = buyerVoice,
  autoFocus,
  example,
  error,
  attempt,
  testID = "find-words",
}: {
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  maxLength: number;
  voice?: VoiceSlot | null | undefined;
  /** « Rechercher », and whether a search is being read: the button and the keyboard's key are
   * held then. */
  search?: { held: boolean } | undefined;
  label?: string | undefined;
  w?: VoiceWords | undefined;
  autoFocus?: boolean | undefined;
  example?: string | undefined;
  /** Why the words were refused, under them. */
  error?: string | undefined;
  attempt?: number | undefined;
  testID?: string | undefined;
}) {
  const block = useRef<ComponentRef<typeof View>>(null);
  const mic = voice?.mic ?? null;
  // At large text « Rechercher » goes under the field, across it: beside it, it left the words no room.
  const stacked = useStacked() && !mic && Boolean(search);
  return (
    <View ref={block} collapsable={false} style={styles.stack}>
      <Txt variant="strong">{label}</Txt>
      <View style={stacked ? styles.stack : styles.row}>
        <View style={styles.grow}>
          <WordsBox
            label={label}
            value={words}
            onChange={onWords}
            onSubmit={search?.held ? undefined : onSearch}
            maxLength={maxLength}
            autoFocus={autoFocus}
            example={example}
            error={error}
            attempt={attempt}
            block={block}
            testID={testID}
          />
        </View>
        {mic && voice ? (
          <MicButton mic={mic} onPress={voice.onMic} w={w} />
        ) : search ? (
          <View style={stacked ? undefined : styles.searchButton}>
            <Button
              kind="secondary"
              icon="search"
              label={tb("find.search")}
              onPress={onSearch}
              disabled={search.held}
              testID={`${testID}-search`}
            />
          </View>
        ) : null}
      </View>
      {error ? (
        <Txt variant="sub" tone="critical" testID={`${testID}-error`}>
          {error}
        </Txt>
      ) : null}
      {mic && voice ? <VoiceLine mic={mic} refused={voice.refused} onSettings={voice.onSettings} w={w} /> : null}
    </View>
  );
}

/** The one line under the field: where a recording goes, or why the microphone can't be used. */
export function VoiceLine({
  mic,
  refused,
  onSettings,
  w,
}: {
  mic: NonNullable<Mic>;
  refused: boolean;
  onSettings: () => void;
  w: VoiceWords;
}) {
  // The phone's refusal answers a press of the microphone: said once, on iOS too (T51).
  useAnnounce(refused && mic.kind !== "held" ? "refused" : null, w("refused"));
  if (mic.kind === "held")
    return (
      <Txt
        variant={mic.why === "offline" ? "body" : "sub"}
        // Offline is said as it comes; voice off is said by the flow when it answers a recording.
        {...(mic.why === "offline" ? { accessibilityLiveRegion: "polite" as const } : {})}
        testID={`voice-held-${mic.why}`}
      >
        {w(mic.why === "offline" ? "heldOffline" : "heldOff")}
      </Txt>
    );
  if (refused)
    return (
      <View style={styles.stack} testID="voice-refused">
        <Txt>{w("refused")}</Txt>
        <Button kind="secondary" label={w("settings")} onPress={onSettings} testID="voice-settings" />
      </View>
    );
  return (
    <Txt variant="sub" testID="voice-notice">
      {w("notice")}
    </Txt>
  );
}

/** B05 / Voix indisponible's second line, offline: under the zones, nothing goes. */
export function VoiceOfflineNote({ w = buyerVoice }: { w?: VoiceWords | undefined }) {
  return (
    <Txt variant="sub" testID="voice-offline-note">
      {w("offlineNote")}
    </Txt>
  );
}

export type FindVoiceProps = {
  view: Exclude<VoiceView, { kind: "idle" } | { kind: "refused" }>;
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  voice: VoiceSlot;
  onAccept: () => void;
  onStop: () => void;
  onWrite: () => void;
  onRetry: () => void;
  onAgain: () => void;
  onEdit: (text: string) => void;
  onGo: () => void;
  /** The words, in the screen's address: B05's by default. */
  w?: VoiceWords | undefined;
  /** The screen around each step: B05's by default. */
  frame?: VoiceFrame | undefined;
  /** The field's label: "Ta recherche" by default. */
  label?: string | undefined;
  /** "Retour" from a stop: back to the search. */
  backLabel?: string | undefined;
};

/** The voice's steps, each over the search as a screen of its own: B05's, or M07's in vous. */
export function FindVoice(props: FindVoiceProps) {
  const { view } = props;
  const w = props.w ?? buyerVoice;
  const frame = props.frame ?? buyerFrame(tb("find.title"));
  const label = props.label ?? tb("find.words");
  // Said once as it appears, on iOS too (a live region speaks only on Android, and only on a change):
  // the consent that didn't go, the transcription on its way, the transcript to check, and each
  // stop's line (T51). Never while recording.
  const said =
    view.kind === "consent"
      ? view.failed
        ? w("consentFailed")
        : null
      : view.kind === "sending"
        ? w("sendingBody")
        : view.kind === "transcript"
          ? w("transcriptTitle")
          : stopLine(view, w);
  useAnnounce(said === null ? null : `${view.kind}:${said}`, said ?? undefined);
  if (view.kind === "consent") {
    const paragraphs = disclosureOf(view.version);
    return frame({
      testID: "voice-consent",
      onBack: props.onWrite,
      backLabel: w("writeBack"),
      dockBack: false,
      dock: (
        <View style={styles.stack}>
          {view.failed ? (
            <Txt variant="sub" testID="voice-consent-failed">
              {w("consentFailed")}
            </Txt>
          ) : null}
          {paragraphs.length > 0 ? (
            <Button
              label={w("accept")}
              busy={view.busy}
              busyLabel={w("acceptBusy")}
              onPress={props.onAccept}
              testID="voice-accept"
            />
          ) : null}
          <Button kind="text" label={w("write")} onPress={props.onWrite} testID="voice-write" />
        </View>
      ),
      children: (
        <>
          <Txt variant="title" accessibilityRole="header">
            {w("consentTitle")}
          </Txt>
          {paragraphs.map((key) => (
            <Txt key={key}>{w(key)}</Txt>
          ))}
        </>
      ),
    });
  }
  if (view.kind === "recording") {
    return frame({
      testID: "voice-recording",
      onBack: props.onWrite,
      backLabel: w("abandonBack"),
      dockBack: true,
      noBack: true,
      dock: <Button label={w("stop")} onPress={props.onStop} testID="voice-stop" />,
      children: (
        <>
          <Txt variant="title" accessibilityRole="header">
            {w("recordingTitle")}
          </Txt>
          <View style={styles.clock}>
            <Icon name="mic" color={color.forest} size={44} />
            <Txt variant="fine">{w("left")}</Txt>
            {/* Silent while recording: the time is read on demand, never announced each second (T51). */}
            <Txt
              variant="amount"
              tone="forest"
              accessibilityLabel={
                view.left === 1 ? w("leftSpokenOne") : w("leftSpoken", { seconds: String(view.left) })
              }
              accessibilityRole="timer"
              style={styles.left}
              testID="voice-left"
            >
              {`0:${String(view.left).padStart(2, "0")}`}
            </Txt>
            <Txt variant="sub">{w("most")}</Txt>
          </View>
        </>
      ),
    });
  }
  if (view.kind === "sending") {
    return frame({
      testID: "voice-sending",
      onBack: props.onWrite,
      backLabel: w("cancelBack"),
      dockBack: false,
      noBack: true,
      dock: <Button kind="secondary" label={w("cancel")} onPress={props.onWrite} testID="voice-cancel" />,
      children: (
        <View style={styles.stack}>
          <Txt variant="title" accessibilityRole="header">
            {w("sendingTitle")}
          </Txt>
          <ClockLine>{w("sendingBody")}</ClockLine>
        </View>
      ),
    });
  }
  if (view.kind === "transcript") {
    const empty = view.text.trim() === "";
    return frame({
      testID: "voice-transcript",
      onBack: props.onWrite,
      backLabel: w("transcriptBack"),
      dockBack: true,
      dock: (
        <View style={styles.stack}>
          <Button label={w("go")} disabled={empty} onPress={props.onGo} testID="voice-go" />
          <Button kind="text" label={w("again")} onPress={props.onAgain} testID="voice-again" />
        </View>
      ),
      children: (
        <>
          <Txt variant="title" accessibilityRole="header">
            {w("transcriptTitle")}
          </Txt>
          <TextField
            label={label}
            value={view.text}
            onChange={props.onEdit}
            multiline
            maxLength={MOST_MESSAGE}
            autoCapitalize="none"
            hint={w("transcriptHint")}
            testID="voice-text"
          />
        </>
      ),
    });
  }
  // Parole pas claire, Enregistrement interrompu, Transcription impossible: the search's field, the
  // line, and the way on or back to typing; no zones (F16 to F18).
  const line = stopLine(view, w) ?? "";
  const retry = view.kind === "failed" && view.retry;
  return frame({
    testID: `voice-${view.kind}`,
    onBack: props.onWrite,
    backLabel: props.backLabel ?? tb("find.back"),
    dockBack: false,
    dock: (
      <View style={styles.stack}>
        <Button
          label={retry ? w("retry") : w("again")}
          onPress={retry ? props.onRetry : props.onAgain}
          testID={retry ? "voice-retry" : "voice-again"}
        />
        <Button kind="text" label={w("write")} onPress={props.onWrite} testID="voice-write" />
      </View>
    ),
    children: (
      <View style={styles.stack}>
        <Txt variant="strong">{label}</Txt>
        <View style={styles.row}>
          <View style={styles.grow}>
            <WordsBox
              label={label}
              value={props.words}
              onChange={props.onWords}
              onSubmit={props.onSearch}
              maxLength={MOST_MESSAGE}
              testID="find-words"
            />
          </View>
          {props.voice.mic ? <MicButton mic={props.voice.mic} onPress={props.voice.onMic} w={w} /> : null}
        </View>
        <Txt testID="voice-line">{line}</Txt>
      </View>
    ),
  });
}

/** A wait's one line, after the clock (F01, F14). */
export function ClockLine({ children, testID }: { children: string; testID?: string | undefined }) {
  return (
    <View style={styles.clockLine} testID={testID}>
      <Icon name="clock" color={color.secondary} />
      <Txt variant="sub" style={styles.grow}>
        {children}
      </Txt>
    </View>
  );
}

/** The line of a stop (Parole pas claire, Enregistrement interrompu, Transcription impossible), or
 * null for the other steps. */
function stopLine(view: FindVoiceProps["view"], w: VoiceWords): string | null {
  if (view.kind === "unclear") return w("unclear");
  if (view.kind === "interrupted") return w("interrupted");
  if (view.kind !== "failed") return null;
  if (view.why === "consent") return w("consentUnread");
  if (view.why === "start") return w("notStarted");
  return view.retry ? w("failed") : w("failedAgain");
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  row: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  grow: { flex: 1 },
  // « Rechercher » keeps its words whole beside the field (F01).
  searchButton: { flexShrink: 0 },
  mic: {
    width: touch,
    minHeight: touch,
    borderRadius: radius.control,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: color.forest,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  micHeld: { borderStyle: "dashed", borderColor: color.control },
  micPressed: { backgroundColor: color.cream },
  // Part 1's F13: the time in the middle of the space the dock leaves, 48 points high.
  clock: { flexGrow: 1, minHeight: 340, alignItems: "center", justifyContent: "center", gap: 16, paddingVertical: 24 },
  left: { fontSize: 48, lineHeight: 58 },
  clockLine: { flexDirection: "row", gap: 8, alignItems: "center" },
});

/** B29 / Transcription vocale: the account's consent, read from the server (FQ96), « Accord donné » as a
 * tag with its date under it (handoff 4's part 1 F20). */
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
          <Badge label={tb("voice.given")} testID="settings-voice-given-tag" />
          {card.at ? (
            <Txt accessibilityLabel={tb("voice.givenAt", { date: formatFullDateTime(new Date(card.at)) })}>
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
