// M07 / Recherche guidée (Stage 2A slice 5; ai §3, §4.2, §12.2, §19; cat §5.2;
// docs/plans/stage-2a-app-pro-search.md), from handoff 4's part 1 (F21 to F25; checked against them
// by `app/st2a-frames-pro`):
// - « Votre recherche », the shop's words with the microphone, sent on the keyboard's search key;
// - one question card from the app's own words with the catalog's labels (T47, T67), each choice
//   answering the session at once with no model call, « Je ne sais pas » for a preference;
// - « Ce que Mon Bro a compris », each value the session understood that waits for the shop, with
//   « À confirmer » dashed, « Confirmer » with its tick and « Retirer » (FQ99's default; ai §11.2;
//   T67, T70), as B05's rows (F03) and M06's (F27) draw them; no frame of its own;
// - « Quels produits vendez-vous ? », the session's products as today's result cards, nothing
//   ticked (T65, T67): « Je vends ce produit » opens F06 as a search's result does;
// - the waiting line with « Annuler », the lost answer's « Réessayer », the server's wait;
// - « Chercher moi-même dans le catalogue », today's search by the words, with its subcategories,
//   brands and pages (ai §3, §15.1).
// Nothing here draws a word the session wrote: only keys and ids it gave, through the app's strings
// and the catalog's own titles and labels (T67). The flow (src/pro/ProductsFlow.tsx) holds every
// piece of state; these screens only draw it.
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { MOST_MESSAGE } from "../api/guidance.ts";
import type { SelectionAnswerBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import type { ProPending, ProPendingRow, ProQuestion } from "../pro/guided.ts";
import { counted } from "../pro/productWords.ts";
import { numberOf } from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Dock, RoleLine } from "./Pro.tsx";
import { CardHead, type ResultView } from "./Products.tsx";
import { proVoice, WordsField, type VoiceFrame, type VoiceSlot } from "./Voice.tsx";

/** What M07 shows of the guidance around the products. */
export type ProGuidedStatus =
  /** The session opening: the field alone. */
  | { kind: "opening" }
  /** Nothing searched yet: the field and its hint. */
  | { kind: "describe" }
  /** The session's step: its question, if any, above its products. */
  | { kind: "ready" }
  /** Words or a choice on their way: « Mon Bro lit votre recherche… » with « Annuler ». */
  | { kind: "waiting" }
  /** No answer came: « Réessayer » sends the same words, or the same choice (`tap`), again. */
  | { kind: "interrupted"; offline: boolean; tap: boolean }
  /** RATE_LIMITED: the server's wait, in words (`tooManyPro`). */
  | { kind: "limited"; title: string };

export type ProGuidedProps = {
  header: ReactNode;
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  /** The microphone beside the words, and its line (src/screens/Voice.tsx). */
  voice?: VoiceSlot | null | undefined;
  status: ProGuidedStatus;
  /** The step's question, drawn only while the status is `ready`. */
  question: ProQuestion | null;
  /** The values understood that wait for the shop, drawn while the status is `ready`. */
  pending: readonly ProPendingRow[];
  /** The session's version: a new question starts with nothing typed. */
  turn: number;
  /** The session's products, as today's result cards. */
  results: readonly ResultView[];
  /** No product matches the words (`no_match`). */
  none: boolean;
  onCancel: () => void;
  onRetry: () => void;
  onAnswer: (body: SelectionAnswerBody) => void;
  onTick: (id: string) => void;
  selected: number;
  /** The selection holds the most one registration sends. */
  full: boolean;
  onReview: () => void;
  /** "Mon produit n'est pas dans le catalogue", for a role that may propose one. */
  onNotListed?: (() => void) | undefined;
  /** « Chercher moi-même dans le catalogue »: today's search by the words. */
  onBrowse: () => void;
};

/** The answer for « Je ne sais pas »: no option's value, which are keys (`^[a-z]`), ids or booleans. */
const UNKNOWN = "-unknown";

/** The question card: each choice answers at once, as F21 draws them; a number is typed, then sent. */
function ProQuestionCard({
  question,
  onAnswer,
}: {
  question: ProQuestion;
  onAnswer: (body: SelectionAnswerBody) => void;
}) {
  const [typed, setTyped] = useState("");
  const [tried, setTried] = useState(false);
  const options: { value: string; label: string }[] =
    question.kind === "category"
      ? question.options.map((one) => ({ value: one.id, label: one.name }))
      : question.kind === "choice"
        ? (question.options ?? [
            { value: "true", label: tp("products.guide.yes") },
            { value: "false", label: tp("products.guide.no") },
          ])
        : question.kind === "condition"
          ? (["new", "used"] as const).map((one) => ({ value: one, label: tp(`products.condition.${one}`) }))
          : [];
  const skippable = question.kind !== "category" && question.skippable;
  const title =
    question.kind === "category"
      ? tp("products.guide.category")
      : question.kind === "condition"
        ? tp("products.guide.condition")
        : tp("products.guide.attribute", { label: question.label });
  const number = numberOf(typed);
  const choose = (value: string) => {
    if (value === UNKNOWN) {
      // A condition has no key: « Je ne sais pas » removes the condition, which the session then
      // doesn't ask again (the api lane's answer of 19 December).
      if (question.kind === "condition") onAnswer({ kind: "clear", field: "condition" });
      else if (question.kind !== "category") onAnswer({ kind: "unknown", key: question.key });
      return;
    }
    switch (question.kind) {
      case "category":
        onAnswer({ kind: "category", category_id: value });
        return;
      case "choice":
        onAnswer({
          kind: "attribute",
          value:
            question.options === null
              ? { type: "boolean", key: question.key, value: value === "true" }
              : { type: "choice", key: question.key, value },
        });
        return;
      case "condition":
        if (value === "new" || value === "used") onAnswer({ kind: "condition", condition: value });
        return;
      case "number":
        return;
    }
  };
  const sendNumber = () => {
    if (question.kind !== "number") return;
    setTried(true);
    if (number === null) return;
    onAnswer({ kind: "attribute", value: { type: "number", key: question.key, value: number } });
  };
  return (
    <Card testID="products-guide-question">
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      {question.kind === "choice" || question.kind === "number" ? (
        <Txt>{tp("products.guide.attributeBody")}</Txt>
      ) : question.kind === "condition" ? (
        <Txt>{tp("products.guide.conditionBody")}</Txt>
      ) : null}
      {question.kind === "number" ? (
        <>
          <TextField
            label={question.label}
            value={typed}
            onChange={setTyped}
            onSubmit={sendNumber}
            keyboardType="decimal-pad"
            returnKeyType="done"
            suffix={question.unit}
            error={tried && number === null ? tp("products.guide.numberInvalid") : undefined}
            maxLength={12}
            testID="products-guide-number"
          />
          <Button
            label={tp("products.guide.send")}
            disabled={typed.trim() === ""}
            onPress={sendNumber}
            testID="products-guide-send"
          />
        </>
      ) : null}
      {options.map((one) => (
        <Button
          key={one.value}
          kind="secondary"
          label={one.label}
          onPress={() => {
            choose(one.value);
          }}
          testID={`products-guide-option-${one.value}`}
        />
      ))}
      {skippable ? (
        <>
          <Button
            kind="secondary"
            label={tp("products.guide.dontKnow")}
            onPress={() => {
              choose(UNKNOWN);
            }}
            testID="products-guide-option-unknown"
          />
          <Txt variant="sub">{tp("products.guide.preference")}</Txt>
        </>
      ) : null}
    </Card>
  );
}

/** A value understood, in the app's words or the catalog's. */
function pendingText(row: ProPending): { label: string; value: string } {
  switch (row.field) {
    case "category":
      return { label: tp("products.guide.categoryLabel"), value: row.name };
    case "brand":
      return { label: tp("products.guide.brandLabel"), value: row.brand };
    case "attribute":
      return { label: row.label, value: row.display };
    case "condition":
      return { label: tp("products.guide.conditionLabel"), value: tp(`products.condition.${row.condition}`) };
  }
}

/** « Ce que Mon Bro a compris »: each value waiting for the shop, confirmed or removed by one tap. */
function PendingCard({
  rows,
  onAnswer,
}: {
  rows: readonly ProPendingRow[];
  onAnswer: (body: SelectionAnswerBody) => void;
}) {
  return (
    <Card testID="products-guide-understood">
      <Txt variant="section" accessibilityRole="header">
        {tp("products.guide.understoodTitle")}
      </Txt>
      <Txt>{tp("products.guide.understoodBody")}</Txt>
      {rows.map(({ id, row, confirm, clear }) => {
        const { label, value } = pendingText(row);
        return (
          <View key={id} style={styles.stack} testID={`products-guide-pending-${id}`}>
            <Txt variant="strong">{label}</Txt>
            <Txt>{value}</Txt>
            <View style={styles.badge}>
              <Badge label={tp("products.guide.pending")} dashed testID={`products-guide-tag-${id}`} />
            </View>
            <Button
              kind="secondary"
              icon="check"
              label={tp("products.guide.confirm")}
              spoken={tp("products.guide.confirmSpoken", { value })}
              onPress={() => {
                onAnswer(confirm);
              }}
              testID={`products-guide-confirm-${id}`}
            />
            <Button
              kind="text"
              label={tp("products.guide.remove")}
              spoken={tp("products.guide.removeSpoken", { value })}
              onPress={() => {
                onAnswer(clear);
              }}
              testID={`products-guide-remove-${id}`}
            />
          </View>
        );
      })}
    </Card>
  );
}

/** The selection's count and « Vérifier ma sélection », under the branch, as F05 and F21. */
function SelectionDock({ place, selected, onReview }: { place: string; selected: number; onReview: () => void }) {
  return (
    <Dock place={place}>
      <Txt variant="strong" testID="products-selected">
        {counted("products.search.selectedOne", "products.search.selectedMany", selected)}
      </Txt>
      <Button
        label={tp("products.search.review")}
        onPress={onReview}
        disabled={selected === 0}
        testID="products-review"
      />
      <Txt variant="sub">{tp("products.search.nothingYet")}</Txt>
    </Dock>
  );
}

/** M07 / Recherche guidée: the words, the step's question and the products to tick. */
export function ProGuidedSearch(props: ProGuidedProps) {
  const { status, results } = props;
  const waiting = status.kind === "waiting";
  const listed = !waiting && results.length > 0;
  return (
    <Screen
      testID="products-guided"
      tabbed
      header={props.header}
      dock={<SelectionDock place={props.place} selected={props.selected} onReview={props.onReview} />}
    >
      <RoleLine role={props.role} />
      <WordsField
        words={props.words}
        onWords={props.onWords}
        onSearch={props.onSearch}
        maxLength={MOST_MESSAGE}
        voice={props.voice}
        label={tp("products.guide.field")}
        w={proVoice}
        testID="products-guide-words"
      />
      {status.kind === "describe" ? (
        <Txt variant="sub" testID="products-guide-describe">
          {tp("products.guide.describe")}
        </Txt>
      ) : status.kind === "waiting" ? (
        <View accessibilityLiveRegion="polite" style={styles.stack} testID="products-guide-waiting">
          <Txt variant="strong">{tp("products.guide.waiting")}</Txt>
          <Txt variant="sub">{tp("products.guide.waitingBody")}</Txt>
          <Button
            kind="secondary"
            label={tp("products.guide.cancel")}
            onPress={props.onCancel}
            testID="products-guide-cancel"
          />
        </View>
      ) : status.kind === "interrupted" ? (
        <FailurePanel
          tone="stopped"
          icon={status.offline ? "offline" : "warning"}
          title={status.tap ? tp("products.guide.tapTitle") : tp("products.guide.interruptedTitle")}
          retry={{ label: tp("products.guide.retry"), onPress: props.onRetry, testID: "products-guide-retry" }}
          testID="products-guide-interrupted"
        >
          {status.offline
            ? tp("products.guide.interruptedOffline")
            : status.tap
              ? tp("products.guide.tapBody")
              : tp("products.guide.interruptedBody")}
        </FailurePanel>
      ) : status.kind === "limited" ? (
        <FailurePanel tone="wait" icon="clock" title={status.title} testID="products-guide-limited">
          {tp("products.guide.limitedBody")}
        </FailurePanel>
      ) : null}
      {status.kind === "ready" && props.pending.length > 0 ? (
        <PendingCard rows={props.pending} onAnswer={props.onAnswer} />
      ) : null}
      {status.kind === "ready" && props.question ? (
        <ProQuestionCard key={props.turn} question={props.question} onAnswer={props.onAnswer} />
      ) : null}
      {listed ? (
        <>
          <Txt variant="title" accessibilityRole="header">
            {tp("products.search.title")}
          </Txt>
          {props.full ? <Notice icon="warning">{tp("products.search.full")}</Notice> : null}
          {results.map((result) => (
            <Card key={result.id} testID={`products-result-${result.id}`}>
              <CardHead card={result} />
              {result.registered.length > 0 ? (
                <Txt variant="sub" testID={`products-registered-${result.id}`}>
                  {tp("products.search.registered", { condition: result.registered.join(", ") })}
                </Txt>
              ) : null}
              <CheckRow
                label={tp("products.search.sell")}
                spoken={tp("products.search.sellOn", { title: result.named })}
                checked={result.picked}
                onPress={() => {
                  props.onTick(result.id);
                }}
                disabled={props.full && !result.picked}
                testID={`products-sell-${result.id}`}
              />
            </Card>
          ))}
        </>
      ) : null}
      {status.kind === "ready" && props.none ? (
        <StatusCard icon="search" title={tp("products.search.noneTitle")} testID="products-guide-none">
          <Txt>{tp("products.search.noneBody")}</Txt>
        </StatusCard>
      ) : null}
      {(listed || (status.kind === "ready" && props.none)) && props.onNotListed ? (
        <Link
          label={tp("products.search.notListed")}
          onPress={props.onNotListed}
          chevron
          testID="products-not-listed"
        />
      ) : null}
      {status.kind !== "opening" ? (
        <Link label={tp("products.guide.browse")} onPress={props.onBrowse} chevron testID="products-guide-browse" />
      ) : null}
    </Screen>
  );
}

/** M07's voice steps (M07 / Consentement, Enregistrement, Transcription and their stops): the
 * Espace Pro header, the person's roles and the branch above the dock, as F22 to F24 draw them,
 * with no title row. A step whose dock has no way back of its own (Enregistrement, Transcription)
 * gets one there, since an iPhone has no back button (T51; ai §11.1): « Abandonner et supprimer cet
 * enregistrement », « Revenir à Mes produits sans envoyer ce texte » (src/requests/dictation.ts). */
export const proVoiceFrame =
  (header: ReactNode, place: string, role: string | undefined): VoiceFrame =>
  ({ testID, onBack, backLabel, dockBack, dock, children }) => (
    <Screen
      testID={testID}
      tabbed
      header={header}
      dock={
        <Dock place={place}>
          {dock}
          {dockBack ? <Button kind="text" label={backLabel} onPress={onBack} testID="voice-back" /> : null}
        </Dock>
      }
    >
      <RoleLine role={role} />
      {children}
    </Screen>
  );

const styles = StyleSheet.create({
  stack: { gap: 8 },
  badge: { flexDirection: "row" },
});
