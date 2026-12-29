// B05 guided by the buyer's words (Stage 2A slice 3; ai §4, §5.2, §12.2, §13.1;
// docs/plans/stage-2a-app-guidance.md), rebuilt from handoff 4's part 1 frames (F01 to F09, F30 to
// F32; docs/plans/stage-2a-app-frames.md):
// - Analyse en cours: the words kept in the field, one quiet line with the clock, "Annuler" (F01).
// - Question: one focused question from the app's own words with the catalog's labels (T47, T67): a
//   category, an attribute's choices or yes and no, or the condition, each choice a button that
//   answers at once, "Je ne sais pas" last for a preference, never a filter (ai §5.2); a number or
//   the quantity in its field with "Valider" (F02). Reprise draws it where the buyer left it (F08).
// - Corriger l'extraction: what was understood, each value in its card with « À confirmer » until the
//   buyer confirms or removes it, the budget in its private card (T8), the zones under them, and
//   "Continuer" held meanwhile (T67; F03).
// - Analyse interrompue, Guidage · trop d'essais (the server's wait counted down by the flow) and
//   Session expirée (the values it had, without actions): their lines as plain text, the way on in
//   the dock (F04, F07, F09).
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
import { Badge, Card, FailurePanel } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { FindZones, MediaHead } from "./Find.tsx";
import { tooManyTitle } from "./failures.ts";
import { ClockLine, VoiceOfflineNote, WordsField, type VoiceSlot } from "./Voice.tsx";
import { PrivateBudget } from "./Publish.tsx";

/** A question B05 asks. */
export type Question = Extract<Step, { kind: "category" | "choice" | "condition" | "number" | "quantity" }>;

/** What B05 shows of the guidance. */
export type GuidedView =
  /** The session being created or read: the field alone. */
  | { kind: "starting" }
  | { kind: "describe" }
  | { kind: "waiting" }
  /** `turn`: the session's version, so a new question starts with nothing typed. */
  | { kind: "question"; question: Question; turn: number }
  | { kind: "review"; rows: readonly Row[]; ready: boolean }
  | { kind: "interrupted"; offline: boolean }
  /** `wait`: the seconds left of the server's wait, as the flow counts them down; null when the
   * server gave none. */
  | { kind: "limited"; wait: number | null }
  /** `rows`: the values the session had, drawn without actions, when they're enough to go on. */
  | { kind: "expired"; canContinue: boolean; rows: readonly Row[] };

/** A tap that wasn't taken: its answer never came (offline, or lost), or too many tries, with the
 * seconds left of the server's wait as the flow counts them down (null when it gave none) and whether
 * the same tap went before with no answer. It's tried again under its own key. */
export type TapStop = { kind: "offline" | "lost" } | { kind: "limited"; wait: number | null; doubt?: boolean };

export type FindGuidedProps = {
  onBack: () => void;
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  /** Mes zones, as names. */
  zones: readonly string[];
  view: GuidedView;
  /** The field is ready to type in as the page opens, with nothing kept from before. */
  autoFocus?: boolean | undefined;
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

/** The guidance's one line above B05's results: unavailable, manual, out of messages, or resumed,
 * as plain text (part 1's F05 and F06). */
export function GuideNote({ kind }: { kind: "unavailable" | "manual" | "spent" | "resumed" }) {
  return <Txt testID={`guide-note-${kind}`}>{tb(`guide.${kind}`)}</Txt>;
}

/** A tap that wasn't taken: "Réessayer" sends it again under its own key, once the server's wait has
 * ended after too many tries. Said once as it appears, never again as its wait counts down. */
export function GuideTapStop({ stop, onRetry }: { stop: TapStop; onRetry: () => void }) {
  const limited = stop.kind === "limited" ? stop : null;
  const title = limited ? tooManyTitle(limited.wait) : tb("guide.tapTitle");
  const body = limited
    ? tb(limited.doubt ? "guide.tapBody" : "manage.rateLimitedBody")
    : stop.kind === "offline"
      ? tb("guide.interruptedOffline")
      : tb("guide.tapBody");
  useAnnounce(stop.kind, `${title}${limited ? "" : "."} ${body}`);
  return (
    <FailurePanel
      tone={limited ? "wait" : "stopped"}
      look="notice"
      icon={limited ? "clock" : stop.kind === "offline" ? "offline" : "warning"}
      title={title}
      retry={{
        label: tb("guide.retry"),
        onPress: onRetry,
        disabled: limited !== null && limited.wait !== null && limited.wait > 0,
        testID: "guide-tap-retry",
      }}
      testID="guide-tap-stopped"
    >
      {body}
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

/** One value in its card (part 1's F03): its label above, the value, the product's photo at the side,
 * the budget in its private card; while it waits, « À confirmer » with "Confirmer" and "Retirer".
 * `still`: drawn without a tag or an action (Session expirée, F07). */
function ValueRow({
  row,
  quantity,
  busy,
  still = false,
  onConfirm,
  onClear,
}: {
  row: Row;
  quantity: number;
  busy: boolean;
  still?: boolean;
  onConfirm: (row: Row) => void;
  onClear: (row: Row) => void;
}) {
  const { label, value } = rowText(row);
  const id = rowId(row);
  const after = still ? null : (
    <>
      {row.pending ? <Badge label={tb("guide.pending")} dashed testID={`guide-pending-${id}`} /> : null}
      <View style={styles.actions}>
        {row.pending ? (
          <Button
            kind="secondary"
            icon="check"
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
    </>
  );
  if (row.field === "max_total_xof")
    return (
      <View testID={`guide-row-${id}`}>
        <PrivateBudget budget={row.value} quantity={quantity}>
          {after}
        </PrivateBudget>
      </View>
    );
  return (
    <Card testID={`guide-row-${id}`}>
      {row.field === "product" ? (
        // Part 1's F03: the field's label above the head, the product beside its photo (the head as
        // parts 3 to 5 draw it: part 1's column was 103 points, centred).
        <View style={styles.stack}>
          <Txt variant="strong">{label}</Txt>
          <MediaHead photo={row.entry} testID="guide-head-product">
            <Txt variant="section">{value}</Txt>
          </MediaHead>
        </View>
      ) : (
        <View style={styles.stack}>
          <Txt variant="strong">{label}</Txt>
          <Txt variant="strong">{value}</Txt>
        </View>
      )}
      {after}
    </Card>
  );
}

/** The question, its choices answering at once, or its field with "Valider" (part 1's F02). */
function QuestionCard({
  question,
  busy,
  onAnswer,
}: {
  question: Question;
  busy: boolean;
  onAnswer: (body: GuidanceAnswerBody) => void;
}) {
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
      ? number === null
      : question.kind === "quantity" && (quantity === null || quantity < 1 || quantity > MOST_QUANTITY);
  /** A choice's answer, sent at once. */
  const choose = (chosen: string) => {
    switch (question.kind) {
      case "category":
        onAnswer({ kind: "category", category_id: chosen });
        return;
      case "choice":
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
      default:
        return;
    }
  };
  /** The number or the quantity typed, sent by "Valider". */
  const send = () => {
    setTried(true);
    if (question.kind === "number" && number !== null)
      onAnswer({
        kind: "requirement",
        value: { type: "number", key: question.key, value: number },
        importance: importanceOf(question.skippable),
      });
    else if (question.kind === "quantity" && quantity !== null && quantity >= 1 && quantity <= MOST_QUANTITY)
      onAnswer({ kind: "quantity", quantity });
  };
  return (
    <Card testID="guide-question">
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      {question.kind === "choice" || question.kind === "number" ? (
        <Txt variant="sub">{tb("guide.attributeBody")}</Txt>
      ) : null}
      {typing ? (
        <>
          <TextField
            label={question.kind === "number" ? question.label : tb("compose.quantity")}
            value={typed}
            onChange={setTyped}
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
          <Button label={tb("guide.send")} disabled={busy || typed.trim() === ""} onPress={send} testID="guide-send" />
        </>
      ) : null}
      {options.map((one) => (
        <Button
          key={one.value}
          kind="secondary"
          label={one.label}
          disabled={busy}
          onPress={() => {
            choose(one.value);
          }}
          testID={`guide-option-${one.value}`}
        />
      ))}
      {skippable ? (
        <>
          <Button
            kind="secondary"
            label={tb("compose.dontKnow")}
            disabled={busy}
            onPress={() => {
              onAnswer({ kind: "unknown", key: question.key });
            }}
            testID="guide-option-unknown"
          />
          <Txt variant="sub">{tb("guide.preference")}</Txt>
        </>
      ) : null}
    </Card>
  );
}

/** A stop's words as plain text (part 1's F04, F07): the app's title, then its line. */
function StopLines({ title, body, testID }: { title: string; body: string; testID: string }) {
  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.lines} testID={testID}>
      <Txt variant="strong">{title}</Txt>
      <Txt>{body}</Txt>
    </View>
  );
}

/** Guidage · trop d'essais (part 1's F09): the server's wait as it runs down, said once when it
 * starts rather than at every second, then what was kept; at zero, only what was kept. */
function LimitedLines({ wait }: { wait: number | null }) {
  const waiting = wait === null || wait > 0;
  const [first] = useState(() => tooManyTitle(wait));
  useAnnounce("limited", `${first} ${tb("guide.limitedBody")}`);
  return (
    <View style={styles.lines} testID="guide-limited">
      {waiting ? <Txt testID="guide-limited-wait">{tooManyTitle(wait)}</Txt> : null}
      <Txt variant={waiting ? "sub" : "body"}>{tb("guide.limitedBody")}</Txt>
    </View>
  );
}

/** B05 · Analyse en cours, Question, Corriger l'extraction, Analyse interrompue, Session expirée,
 * Reprise and Guidage · trop d'essais. */
export function FindGuided(props: FindGuidedProps) {
  const { view, busy = false } = props;
  const manual = <Button kind="text" label={tb("guide.manualButton")} onPress={props.onManual} testID="guide-manual" />;
  const rows = view.kind === "review" || view.kind === "expired" ? view.rows : [];
  const quantity = rows.find((one): one is Extract<Row, { field: "quantity" }> => one.field === "quantity")?.value ?? 1;
  const hasProduct = rows.some((one) => one.field === "product");
  const retry = (disabled: boolean) => (
    <View style={styles.stack}>
      <Button label={tb("guide.retry")} disabled={disabled} onPress={props.onRetry} testID="guide-retry" />
      {manual}
    </View>
  );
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
    ) : view.kind === "interrupted" ? (
      retry(false)
    ) : view.kind === "limited" ? (
      retry(view.wait !== null && view.wait > 0)
    ) : view.kind === "expired" && view.canContinue && props.onContinueExpired ? (
      <Button label={tb("guide.expiredContinue")} onPress={props.onContinueExpired} testID="guide-expired-continue" />
    ) : undefined;
  // The zones sit under the values where there are values (F03, F07), under the words otherwise.
  const zones = props.zones.length > 0 ? <FindZones zones={props.zones} /> : null;
  const zonesLast = rows.length > 0;
  const mic = props.voice?.mic ?? null;
  // The hint gives way to the microphone's own line: its refusal (F11) or being offline (F19).
  const hint = !props.voice?.refused && !(mic?.kind === "held" && mic.why === "offline");
  return (
    <Screen title={tb("find.title")} onBack={props.onBack} backLabel={tb("find.back")} dock={dock} testID="find">
      <WordsField
        words={props.words}
        onWords={props.onWords}
        onSearch={props.onSearch}
        maxLength={MOST_MESSAGE}
        voice={props.voice}
        autoFocus={props.autoFocus}
      />
      {zonesLast ? null : zones}
      {mic?.kind === "held" && mic.why === "offline" ? <VoiceOfflineNote /> : null}
      {props.tapStop ? <GuideTapStop stop={props.tapStop} onRetry={props.onTapRetry} /> : null}
      {view.kind === "describe" ? (
        hint ? (
          <Txt variant="sub" testID="guide-describe">
            {tb("guide.describe")}
          </Txt>
        ) : null
      ) : view.kind === "waiting" ? (
        <View accessibilityLiveRegion="polite" style={styles.lines} testID="guide-waiting">
          <ClockLine>{tb("guide.waiting")}</ClockLine>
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
          {zonesLast ? zones : null}
          {manual}
        </>
      ) : view.kind === "interrupted" ? (
        <StopLines
          title={tb("guide.interruptedTitle")}
          body={view.offline ? tb("guide.interruptedOffline") : tb("guide.interruptedBody")}
          testID="guide-interrupted"
        />
      ) : view.kind === "limited" ? (
        <LimitedLines wait={view.wait} />
      ) : view.kind === "expired" ? (
        <>
          <StopLines title={tb("guide.expiredTitle")} body={tb("guide.expiredBody")} testID="guide-expired" />
          {view.rows.map((row) => (
            <ValueRow
              key={rowId(row)}
              row={row}
              quantity={quantity}
              busy={busy}
              still
              onConfirm={props.onConfirm}
              onClear={props.onClear}
            />
          ))}
          {zonesLast ? zones : null}
          {view.canContinue && props.onContinueExpired ? null : manual}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  lines: { gap: 4 },
  actions: { gap: 4 },
});
