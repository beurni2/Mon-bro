// B05 guided by the buyer's words (Stage 2A slice 3; ai §4, §5.2, §12.2, §13.1;
// docs/plans/stage-2a-app-guidance.md), built from components until handoff 4's part 1 brings their
// frames:
// - Analyse en cours: the words kept in the field, a quiet line, "Annuler".
// - Question: one focused question from the app's own words with the catalog's labels (T47, T67): a
//   category, an attribute's choices or yes and no, the condition, a number or the quantity, and "Je
//   ne sais pas" for a preference, never a filter (ai §5.2).
// - Corriger l'extraction: what was understood, each value with "À confirmer" until the buyer
//   confirms or removes it, the budget in its private block (T8), and "Continuer" held meanwhile
//   (T67).
// - Analyse interrompue, Guidage · trop d’essais, Session expirée, and Reprise's line.
// The candidates, B05 / Aucun résultat, Remplir moi-même and Guidage indisponible are FindResults
// (src/screens/Find.tsx) with the guidance's line. Nothing here draws a word the session wrote: only
// keys and ids it gave, through the app's strings and the catalog's own titles and labels (T67). The
// flow (src/requests/FindFlow.tsx) holds every piece of state; these screens only draw it.
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { GuidanceAnswerBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { MOST_MESSAGE } from "../api/guidance.ts";
import { importanceOf, type Row, type Step } from "../requests/guided.ts";
import { countText, numberOf, quantityOf, MOST_QUANTITY } from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { EntryPhoto, FindZones } from "./Find.tsx";
import { tooManyTitle } from "./failures.ts";
import { VoiceOfflineNote, WordsField, type VoiceSlot } from "./Voice.tsx";
import { PrivateBudget } from "./Publish.tsx";

/** A question B05 asks. */
export type Question = Extract<Step, { kind: "category" | "choice" | "condition" | "number" | "quantity" }>;

/** What B05 shows of the guidance. */
export type GuidedView =
  /** The session being created or read: the field alone. */
  | { kind: "starting" }
  | { kind: "describe" }
  | { kind: "waiting" }
  /** `turn`: the session's version, so a new question starts with nothing chosen. */
  | { kind: "question"; question: Question; turn: number }
  | { kind: "review"; rows: readonly Row[]; ready: boolean }
  | { kind: "interrupted"; offline: boolean }
  | { kind: "limited"; wait: number | null }
  | { kind: "expired"; canContinue: boolean };

/** A tap whose answer never came (offline, or lost): it's tried again under its own key. */
export type TapStop = { offline: boolean };

export type FindGuidedProps = {
  onBack: () => void;
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  /** Mes zones, as names. */
  zones: readonly string[];
  view: GuidedView;
  /** B05 / Reprise: the session read again, drawn where the buyer left it. */
  resumed?: boolean | undefined;
  /** A tap on its way: nothing else is pressed meanwhile. */
  busy?: boolean | undefined;
  tapStop?: TapStop | null | undefined;
  onCancel: () => void;
  onRetry: () => void;
  onTapRetry: () => void;
  onAnswer: (body: GuidanceAnswerBody) => void;
  onConfirm: (row: Row) => void;
  onClear: (row: Row) => void;
  onContinue: () => void;
  onManual: () => void;
  onContinueExpired?: (() => void) | undefined;
  /** Slice 4: the microphone beside the words, and its line (src/screens/Voice.tsx). */
  voice?: VoiceSlot | null | undefined;
};

/** The guidance's one line above B05 as today: unavailable, manual, out of messages, or resumed. */
export function GuideNote({ kind }: { kind: "unavailable" | "manual" | "spent" | "resumed" }) {
  return (
    <View testID={`guide-note-${kind}`}>
      <Notice icon="info">{tb(`guide.${kind}`)}</Notice>
    </View>
  );
}

/** A tap whose answer never came: "Réessayer" sends it again under its own key. */
export function GuideTapStop({ stop, onRetry }: { stop: TapStop; onRetry: () => void }) {
  return (
    <FailurePanel
      tone="stopped"
      icon={stop.offline ? "offline" : "warning"}
      title={tb("guide.tapTitle")}
      retry={{ label: tb("guide.retry"), onPress: onRetry, testID: "guide-tap-retry" }}
      testID="guide-tap-stopped"
    >
      {stop.offline ? tb("guide.interruptedOffline") : tb("guide.tapBody")}
    </FailurePanel>
  );
}

/** What a row says: its label and its value, in the catalog's words or the app's. */
function rowText(row: Row): { label: string; value: string } {
  switch (row.field) {
    case "category":
      return { label: tb("guide.categoryLabel"), value: row.name };
    case "product":
      return { label: row.entry.kind === "family" ? tb("find.family") : tb("guide.model"), value: row.entry.title };
    case "requirement":
      return {
        label:
          row.importance === "required"
            ? tb("compose.required", { label: row.label })
            : tb("compose.preference", { label: row.label }),
        value: row.display,
      };
    case "condition":
      return { label: tb("compose.condition"), value: tb(`compose.conditions.${row.value}`) };
    case "quantity":
      return { label: tb("compose.quantity"), value: countText(row.value) };
    case "max_total_xof":
      return { label: tb("compose.budget"), value: "" };
  }
}

const rowId = (row: Row) => (row.field === "requirement" ? `requirement-${row.key}` : row.field);

function ValueRow({
  row,
  quantity,
  busy,
  onConfirm,
  onClear,
}: {
  row: Row;
  quantity: number;
  busy: boolean;
  onConfirm: (row: Row) => void;
  onClear: (row: Row) => void;
}) {
  const { label, value } = rowText(row);
  const id = rowId(row);
  return (
    <Card testID={`guide-row-${id}`}>
      {row.field === "product" ? (
        <View style={styles.headRow}>
          <View style={[styles.stack, styles.grow]}>
            <Badge label={label} />
            <Txt variant="section">{value}</Txt>
          </View>
          <EntryPhoto entry={row.entry} size="small" />
        </View>
      ) : row.field === "max_total_xof" ? (
        <PrivateBudget budget={row.value} quantity={quantity} />
      ) : (
        <View style={styles.stack}>
          <Txt variant="strong">{label}</Txt>
          <Txt>{value}</Txt>
        </View>
      )}
      {row.pending ? (
        <View style={styles.badge}>
          <Badge label={tb("guide.pending")} testID={`guide-pending-${id}`} />
        </View>
      ) : null}
      <View style={styles.actions}>
        {row.pending ? (
          <Button
            kind="secondary"
            label={tb("guide.confirm")}
            spoken={tb("guide.confirmSpoken", { label: value || label })}
            disabled={busy}
            onPress={() => {
              onConfirm(row);
            }}
            testID={`guide-confirm-${id}`}
          />
        ) : null}
        <Button
          kind="text"
          label={tb("guide.remove")}
          spoken={tb("guide.removeSpoken", { label: value || label })}
          disabled={busy}
          onPress={() => {
            onClear(row);
          }}
          testID={`guide-remove-${id}`}
        />
      </View>
    </Card>
  );
}

/** "Je ne sais pas" among a question's options: no option's value, which are keys (`^[a-z]`) or ids. */
const UNKNOWN = "-unknown";

/** The question's answer chosen so far: an option's value, "Je ne sais pas", or a number typed. */
function QuestionCard({
  question,
  busy,
  onAnswer,
}: {
  question: Question;
  busy: boolean;
  onAnswer: (body: GuidanceAnswerBody) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [tried, setTried] = useState(false);
  const options: { value: string; label: string }[] =
    question.kind === "category"
      ? question.options.map((one) => ({ value: one.id, label: one.name }))
      : question.kind === "choice"
        ? (question.options ?? [
            { value: "true", label: tb("compose.yes") },
            { value: "false", label: tb("compose.no") },
          ])
        : question.kind === "condition"
          ? (["new", "used", "either"] as const).map((one) => ({ value: one, label: tb(`compose.conditions.${one}`) }))
          : [];
  const skippable = (question.kind === "choice" || question.kind === "number") && question.skippable;
  const title =
    question.kind === "category"
      ? tb("guide.category")
      : question.kind === "condition"
        ? tb("guide.condition")
        : question.kind === "quantity"
          ? tb("guide.quantity")
          : tb("guide.attribute", { label: question.label });
  const typing = question.kind === "number" || question.kind === "quantity";
  const number = numberOf(typed);
  const quantity = quantityOf(typed);
  const badNumber =
    question.kind === "number"
      ? chosen !== UNKNOWN && number === null
      : question.kind === "quantity" && (quantity === null || quantity < 1 || quantity > MOST_QUANTITY);
  const send = () => {
    if (chosen === UNKNOWN && (question.kind === "choice" || question.kind === "number")) {
      onAnswer({ kind: "unknown", key: question.key });
      return;
    }
    switch (question.kind) {
      case "category":
        if (chosen) onAnswer({ kind: "category", category_id: chosen });
        return;
      case "choice":
        if (chosen === null) return;
        onAnswer({
          kind: "requirement",
          value:
            question.options === null
              ? { type: "boolean", key: question.key, value: chosen === "true" }
              : { type: "choice", key: question.key, value: chosen },
          importance: importanceOf(question.skippable),
        });
        return;
      case "condition":
        if (chosen === "new" || chosen === "used" || chosen === "either")
          onAnswer({ kind: "condition", condition: chosen });
        return;
      case "number":
        setTried(true);
        if (number === null) return;
        onAnswer({
          kind: "requirement",
          value: { type: "number", key: question.key, value: number },
          importance: importanceOf(question.skippable),
        });
        return;
      case "quantity":
        setTried(true);
        if (quantity === null || quantity < 1 || quantity > MOST_QUANTITY) return;
        onAnswer({ kind: "quantity", quantity });
        return;
    }
  };
  return (
    <Card testID="guide-question">
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      {question.kind === "choice" || question.kind === "number" ? <Txt>{tb("guide.attributeBody")}</Txt> : null}
      {typing ? (
        <TextField
          label={question.kind === "number" ? question.label : tb("compose.quantity")}
          value={typed}
          onChange={(text) => {
            setTyped(text);
            if (chosen === UNKNOWN) setChosen(null);
          }}
          onSubmit={send}
          keyboardType="decimal-pad"
          returnKeyType="done"
          suffix={question.kind === "number" ? question.unit : undefined}
          error={
            tried && badNumber
              ? question.kind === "quantity"
                ? tb("guide.quantityInvalid")
                : tb("guide.numberInvalid")
              : undefined
          }
          maxLength={12}
          testID="guide-number"
        />
      ) : null}
      {options.map((one) => (
        <RadioRow
          key={one.value}
          label={one.label}
          checked={chosen === one.value}
          disabled={busy}
          onPress={() => {
            setChosen(one.value);
          }}
          testID={`guide-option-${one.value}`}
        />
      ))}
      {skippable ? (
        <>
          <RadioRow
            label={tb("compose.dontKnow")}
            checked={chosen === UNKNOWN}
            disabled={busy}
            onPress={() => {
              setChosen(UNKNOWN);
            }}
            testID="guide-option-unknown"
          />
          <Txt variant="sub">{tb("guide.preference")}</Txt>
        </>
      ) : null}
      <Button
        label={tb("guide.send")}
        disabled={busy || (!typing && chosen === null) || (typing && typed.trim() === "" && chosen !== UNKNOWN)}
        onPress={send}
        testID="guide-send"
      />
    </Card>
  );
}

/** B05 · Analyse en cours, Question, Corriger l'extraction, Analyse interrompue, Session expirée,
 * Reprise and Guidage · trop d’essais. */
export function FindGuided(props: FindGuidedProps) {
  const { view, busy = false } = props;
  const manual = <Button kind="text" label={tb("guide.manualButton")} onPress={props.onManual} testID="guide-manual" />;
  const quantity =
    view.kind === "review"
      ? (view.rows.find((one): one is Extract<Row, { field: "quantity" }> => one.field === "quantity")?.value ?? 1)
      : 1;
  const hasProduct = view.kind === "review" && view.rows.some((one) => one.field === "product");
  const dock =
    view.kind === "waiting" ? (
      <Button kind="secondary" label={tb("guide.cancel")} onPress={props.onCancel} testID="guide-cancel" />
    ) : view.kind === "review" ? (
      <View style={styles.stack}>
        {view.ready ? null : (
          <Txt variant="sub" testID="guide-hold">
            {hasProduct ? tb("guide.hold") : tb("guide.holdProduct")}
          </Txt>
        )}
        <Button
          label={tb("guide.continue")}
          disabled={!view.ready || busy}
          onPress={props.onContinue}
          testID="guide-continue"
        />
      </View>
    ) : view.kind === "expired" && view.canContinue && props.onContinueExpired ? (
      <Button label={tb("guide.expiredContinue")} onPress={props.onContinueExpired} testID="guide-expired-continue" />
    ) : undefined;
  return (
    <Screen title={tb("find.title")} onBack={props.onBack} backLabel={tb("find.back")} dock={dock} testID="find">
      <WordsField
        words={props.words}
        onWords={props.onWords}
        onSearch={props.onSearch}
        maxLength={MOST_MESSAGE}
        voice={props.voice}
      />
      {props.zones.length > 0 ? <FindZones zones={props.zones} /> : null}
      {props.voice?.mic?.kind === "held" && props.voice.mic.why === "offline" ? <VoiceOfflineNote /> : null}
      {props.resumed && view.kind !== "starting" && view.kind !== "waiting" ? <GuideNote kind="resumed" /> : null}
      {props.tapStop ? <GuideTapStop stop={props.tapStop} onRetry={props.onTapRetry} /> : null}
      {view.kind === "describe" ? (
        <Txt variant="sub" testID="guide-describe">
          {tb("guide.describe")}
        </Txt>
      ) : view.kind === "waiting" ? (
        <View accessibilityLiveRegion="polite" style={styles.stack} testID="guide-waiting">
          <Txt variant="strong">{tb("guide.waiting")}</Txt>
          <Txt variant="sub">{tb("guide.waitingBody")}</Txt>
        </View>
      ) : view.kind === "question" ? (
        <>
          <QuestionCard key={view.turn} question={view.question} busy={busy} onAnswer={props.onAnswer} />
          {manual}
        </>
      ) : view.kind === "review" ? (
        <>
          <Txt variant="title" accessibilityRole="header" accessibilityLiveRegion="polite">
            {tb("guide.reviewTitle")}
          </Txt>
          <Txt>{tb("guide.reviewBody")}</Txt>
          {view.rows.map((row) => (
            <ValueRow
              key={rowId(row)}
              row={row}
              quantity={quantity}
              busy={busy}
              onConfirm={props.onConfirm}
              onClear={props.onClear}
            />
          ))}
          {manual}
        </>
      ) : view.kind === "interrupted" ? (
        <>
          <FailurePanel
            tone="stopped"
            icon={view.offline ? "offline" : "warning"}
            title={tb("guide.interruptedTitle")}
            retry={{ label: tb("guide.retry"), onPress: props.onRetry, testID: "guide-retry" }}
            testID="guide-interrupted"
          >
            {view.offline ? tb("guide.interruptedOffline") : tb("guide.interruptedBody")}
          </FailurePanel>
          {manual}
        </>
      ) : view.kind === "limited" ? (
        <>
          <FailurePanel tone="wait" icon="clock" title={tooManyTitle(view.wait)} testID="guide-limited">
            {tb("guide.limitedBody")}
          </FailurePanel>
          {manual}
        </>
      ) : view.kind === "expired" ? (
        <>
          <StatusCard icon="clock" title={tb("guide.expiredTitle")} testID="guide-expired">
            <Txt>{tb("guide.expiredBody")}</Txt>
          </StatusCard>
          {manual}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  grow: { flex: 1 },
  headRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  badge: { flexDirection: "row" },
  actions: { gap: 4 },
});
