// B10's search in the buyer's own words, by voice too (Stage 3; ai §8.1; T47, T51, T67, T69, T70;
// docs/plans/stage-3-app-price-guidance.md): what stands between the field and the packs found, one thing at
// a time.
// - The microphone inside the field, as handoff 6's F02 draws it, and only where it works.
// - « Rechercher », once the packs followed have none of the words typed.
// - « Mon Bro lit ta recherche… » with « Annuler »; then what was understood and waits for a tap, confirmed in
//   one, or one short question whose choices answer at once.
// - A stop, with « Réessayer ».
// Built from components: no frame draws these states. The voice's own steps are B05's (src/screens/Voice.tsx).
// The flow (src/daily/DayFlow.tsx) holds every piece of state and src/daily/dayGuided.ts what's asked.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { DailyPriceAnswerBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import type { DayQuestion, DayTap } from "../daily/dayGuided.ts";
import { numberOf } from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { ClockLine } from "./Voice.tsx";

export type DayHelp =
  /** `hint`: these words couldn't be read, and what may help; no « Rechercher » (`onAsk`) while it can't be used. */
  | { kind: "ask"; hint: string | null; onAsk: (() => void) | null }
  | { kind: "waiting"; onCancel: () => void }
  | {
      kind: "confirm";
      values: readonly DayTap[];
      busy: boolean;
      onConfirm: () => void;
      onAnswer: (body: DailyPriceAnswerBody) => void;
    }
  /** `onChange`, « Changer mon choix », once an earlier choice brought this question. */
  | {
      kind: "question";
      question: DayQuestion;
      busy: boolean;
      onAnswer: (body: DailyPriceAnswerBody) => void;
      onChange: (() => void) | null;
    }
  /** A choice narrowed what's found: « Changer mon choix ». */
  | { kind: "chosen"; onChange: () => void }
  /** `title` and `body` in the buyer's words; `icon` says what stopped it. */
  | {
      kind: "stopped";
      icon: "warning" | "offline" | "clock";
      title: string;
      body: string;
      onRetry: () => void;
    };

/** What the page draws of the voice, beside its steps. */
export type DayMic = {
  /** Null where it can't be used: no account, no connection, or not served. */
  onMic: (() => void) | null;
  /** Its line under the field: on its way, refused by the phone, or not available after all. */
  line: "opening" | "refused" | "off" | null;
  onSettings: () => void;
};

/** The microphone inside the field: 48 points in the field's own height, named for a screen reader (T51). */
export function DayMicButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tb("voice.mic")}
      testID="day-mic"
      style={({ pressed }) => [styles.mic, pressed && styles.pressed]}
    >
      <Icon name="mic" size={26} color={color.forest} />
    </Pressable>
  );
}

export function DayMicLine({ mic }: { mic: DayMic }) {
  useAnnounce(mic.line === "refused" ? "refused" : null, tb("voice.refused"));
  if (mic.line === null) return null;
  if (mic.line === "opening") return <ClockLine testID="day-mic-opening">{tb("daily.micOpening")}</ClockLine>;
  if (mic.line === "off")
    return (
      <Txt variant="sub" testID="day-mic-off">
        {tb("voice.heldOff")}
      </Txt>
    );
  return (
    <View style={styles.stack} testID="day-mic-refused">
      <Txt>{tb("voice.refused")}</Txt>
      <Button kind="secondary" label={tb("voice.settings")} onPress={mic.onSettings} testID="day-mic-settings" />
    </View>
  );
}

/** « C’est bien ça ? »: what was understood, one line each, confirmed together. */
function Confirm({ values, busy, onConfirm, onAnswer }: Extract<DayHelp, { kind: "confirm" }>) {
  return (
    <Card testID="day-confirm">
      <Txt variant="section" accessibilityRole="header">
        {tb("daily.isIt")}
      </Txt>
      {values.map((one) => (
        <View key={one.id} style={styles.stack}>
          <Txt variant="strong">{one.label}</Txt>
          {/* One alone is changed in the field, right above. */}
          {values.length > 1 ? (
            <Button
              kind="text"
              label={tb("guide.remove")}
              spoken={tb("guide.removeSpoken", { label: one.label })}
              disabled={busy}
              onPress={() => {
                onAnswer(one.answer);
              }}
              testID={`day-remove-${one.id}`}
            />
          ) : null}
        </View>
      ))}
      <Button label={tb("guide.confirm")} disabled={busy} onPress={onConfirm} testID="day-confirm-all" />
    </Card>
  );
}

/** A number to type, in the attribute's own unit: the question names the field. */
function NumberAnswer({
  title,
  number,
  busy,
  onAnswer,
}: {
  title: string;
  number: NonNullable<DayQuestion["number"]>;
  busy: boolean;
  onAnswer: (body: DailyPriceAnswerBody) => void;
}) {
  const [typed, setTyped] = useState("");
  const [tried, setTried] = useState(false);
  const value = numberOf(typed);
  const send = () => {
    setTried(true);
    if (value !== null) onAnswer({ kind: "attribute", value: { type: "number", key: number.key, value } });
  };
  return (
    <>
      <TextField
        label={title}
        value={typed}
        onChange={setTyped}
        onSubmit={send}
        keyboardType="decimal-pad"
        returnKeyType="done"
        suffix={number.unit}
        error={tried && value === null ? tb("guide.numberInvalid") : undefined}
        maxLength={12}
        testID="day-number"
      />
      <Button label={tb("guide.send")} disabled={busy || typed.trim() === ""} onPress={send} testID="day-number-send" />
    </>
  );
}

/** One short question, its choices one under the other as B05's; the packs it's about are listed under it,
 * open to a tap. */
function Question({ question, busy, onAnswer, onChange }: Extract<DayHelp, { kind: "question" }>) {
  const choices = [
    ...question.choices,
    ...(question.skip ? [{ id: "-skip", label: tb("compose.dontKnow"), answer: question.skip }] : []),
  ];
  return (
    <View style={styles.stack} testID="day-question">
      {question.number ? (
        <NumberAnswer title={question.title} number={question.number} busy={busy} onAnswer={onAnswer} />
      ) : (
        <Txt variant="section" accessibilityRole="header">
          {question.title}
        </Txt>
      )}
      {choices.map((one) => (
        <Button
          key={one.id}
          kind="secondary"
          label={one.label}
          disabled={busy}
          onPress={() => {
            onAnswer(one.answer);
          }}
          testID={`day-choice-${one.id}`}
        />
      ))}
      {onChange ? <Change onChange={onChange} /> : null}
    </View>
  );
}

const Change = ({ onChange }: { onChange: () => void }) => (
  <Button kind="text" label={tb("daily.changeChoice")} onPress={onChange} testID="day-change" />
);

function StoppedHelp({ icon, title, body, onRetry }: Extract<DayHelp, { kind: "stopped" }>) {
  return (
    <FailurePanel
      look="notice"
      tone={icon === "clock" ? "wait" : "stopped"}
      icon={icon}
      title={title}
      retry={{ label: tb("guide.retry"), onPress: onRetry, testID: "day-help-retry" }}
      testID="day-help-stopped"
    >
      {body}
    </FailurePanel>
  );
}

export function Help({ help }: { help: DayHelp }) {
  switch (help.kind) {
    case "ask":
      return (
        <View style={styles.stack}>
          {help.hint ? <Txt testID="day-hint">{help.hint}</Txt> : null}
          {help.onAsk ? <Button icon="search" label={tb("find.search")} onPress={help.onAsk} testID="day-ask" /> : null}
        </View>
      );
    case "waiting":
      return (
        <View style={styles.stack} testID="day-help-waiting">
          <ClockLine>{tb("guide.waiting")}</ClockLine>
          <Button kind="secondary" label={tb("guide.cancel")} onPress={help.onCancel} testID="day-help-cancel" />
        </View>
      );
    case "confirm":
      return <Confirm {...help} />;
    case "question":
      return <Question {...help} />;
    case "chosen":
      return <Change onChange={help.onChange} />;
    default:
      return <StoppedHelp {...help} />;
  }
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  mic: {
    width: touch,
    height: touch,
    margin: -12,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { backgroundColor: color.cream },
});
