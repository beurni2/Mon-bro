// A buyer's suggestion of a product the catalog lacks (ux §04; cat §6.3; FQ55, FQ80;
// docs/plans/stage-2-app-requests.md, part 4d), as handoff 3's part 1 draws it:
// - B06 / Produit à suggérer (F11): "Suggérer un produit", to Mon Bro's catalog team, the product's
//   name, its brand if known and the details known, then the private draft's card, which no shop
//   sees, and "Envoyer ma suggestion". F11's reference photo waits for the api lane's buyer uploads
//   (slice 3). Built from components: a number in the text, said before it goes (T14).
// - B06 / Suggestion envoyée (F12): sent, with its time; the draft's card; what comes next; and that
//   no shop got anything.
// - B08's drafts (F26): the draft's card, each suggestion's card with its status in words, its time
//   sent and "Voir ma suggestion" (`DraftCard`, `SuggestionCard`, drawn by src/screens/Searches.tsx).
// - B08 / Ma suggestion: in review (handoff 4's part 4 F38), F27 · Informations demandées (Studio's
//   message with its time, "Ta réponse", "Envoyer ma réponse"), F28 · Produit ajouté (the catalog's
//   entry with its photo or the labelled missing state, "Nom officiel du catalogue", its attributes,
//   "Vérifier le produit et reprendre", "Ce n'est pas mon produit") and refused (Studio's reason,
//   "Chercher un autre produit", part 4's F39).
// - Since `app/st2a-frames-suggestions`, handoff 4's part 4 (F38 to F45): a date beside its clock;
//   the product as described with its brand as a row (« Non précisée » when none) and its details
//   under a rule; the exchanges in one card; an answer with no answer back held, and its send held,
//   until « Réessayer »; the offline panel first, in the notice look.
// No shop ever reads a suggestion, and nothing is published for the buyer (T64): these screens say
// so. The flow (src/requests/SuggestFlow.tsx) holds every piece of state; these only draw it.
import { Fragment, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { BuyerEntry } from "../api/requests.ts";
import type { SuggestedFrom, SuggestionStatus } from "../api/suggestions.ts";
import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Rows, StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { tooManyTitle } from "./failures.ts";
import { EntryPhoto } from "./Find.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

/** A time as shown ("2 décembre à 10:10", its year when another) and as a screen reader hears it,
 * with the day of the week and the year (T4). */
export type When = { text: string; spoken: string };

function AtLine({ words, at, testID }: { words: (when: string) => string; at: When; testID?: string }) {
  return (
    <Txt variant="sub" accessibilityLabel={words(at.spoken)} testID={testID}>
      {words(at.text)}
    </Txt>
  );
}

/** A time beside its clock, as part 4's frames draw a date (`.datecontext`): when the suggestion
 * was sent, when a message came. A screen reader hears the full date (T4). */
function DateLine({ at, words, testID }: { at: When; words?: (when: string) => string; testID?: string }) {
  const say = words ?? ((when: string) => when);
  return (
    <View style={styles.date}>
      <Icon name="clock" size={20} color={color.ink} />
      <Txt variant="fine" accessibilityLabel={say(at.spoken)} style={styles.grow} testID={testID}>
        {say(at.text)}
      </Txt>
    </View>
  );
}

/** "Téléviseur 43 pouces · TCL": the product as the buyer named it. */
export const productLine = (name: string, brand?: string) => (brand ? `${name} · ${brand}` : name);

/** The private draft as a suggestion's screens show it: its title, and its condition and quantity
 * once the composer has them. */
export type DraftShown = { title: string; line?: string | undefined };

/** "Brouillon privé" (F11, F12, F26, F27, F28): kept on the phone, seen by no shop. */
export function DraftCard({ draft, testID = "suggest-draft" }: { draft: DraftShown; testID?: string }) {
  return (
    <Card testID={testID}>
      <View>
        <Badge label={tb("suggest.draft.badge")} />
      </View>
      <Txt variant="section">{draft.title}</Txt>
      {draft.line ? <Txt variant="sub">{draft.line}</Txt> : null}
      <View style={styles.inline}>
        <Icon name="lock" color={color.ink} />
        <Txt variant="strong" style={styles.grow}>
          {tb("suggest.draft.none")}
        </Txt>
      </View>
      <Txt variant="sub">{tb("suggest.draft.kept")}</Txt>
    </Card>
  );
}

/** Why the last send went nowhere, or may have gone (`lost`: sent, and no answer came;
 * `rateLimited`: too many tries, with the server's wait, and `held` when a try with no answer before
 * it is still held, so it may have gone). */
export type SuggestStopped =
  { kind: "offline" | "lost" | "failed" } | { kind: "rateLimited"; wait: number | null; held: boolean };
type SendWords = Record<"offline" | "lost" | "failed", { title: string; body: string }>;

/** The send's problem, under the fields: offline, an answer that never came (the next try sends
 * the same key: never twice), or the service. Since `app/st2a-frames-buyer`, handoff 4's part 3
 * (F15 to F17): the neutral edge whatever went wrong, the clock for an answer that never came, and
 * « Réessayer » as a button. */
function SendProblem({
  stopped,
  onRetry,
  words,
  id,
}: {
  stopped: SuggestStopped | null | undefined;
  onRetry: () => void;
  /** The titles and bodies: a suggestion's or an answer's. */
  words: SendWords;
  id: string;
}) {
  if (!stopped) return null;
  if (stopped.kind === "rateLimited")
    // Nothing to press here: the send button sends again once the wait is over.
    return (
      <FailurePanel
        tone="wait"
        look="notice"
        icon="clock"
        title={tooManyTitle(stopped.wait)}
        testID={`${id}-rateLimited`}
      >
        {stopped.held ? words.lost.body : tb("suggest.rateLimitedBody")}
      </FailurePanel>
    );
  const said = words[stopped.kind];
  return (
    <FailurePanel
      tone="stopped"
      look="notice"
      icon={stopped.kind === "offline" ? "offline" : stopped.kind === "lost" ? "clock" : "warning"}
      title={said.title}
      retry={{ label: tb("suggest.retry"), onPress: onRetry, testID: `${id}-retry` }}
      testID={`${id}-${stopped.kind}`}
    >
      {said.body}
    </FailurePanel>
  );
}

const sendWords = (): SendWords => ({
  offline: { title: tb("suggest.offlineTitle"), body: tb("suggest.offlineBody") },
  lost: { title: tb("suggest.lostTitle"), body: tb("suggest.lostBody") },
  failed: { title: tb("suggest.failedTitle"), body: tb("suggest.failedBody") },
});

const answerWords = (): SendWords => ({
  offline: { title: tb("suggest.view.answerOfflineTitle"), body: tb("suggest.offlineBody") },
  lost: { title: tb("suggest.view.answerLostTitle"), body: tb("suggest.view.answerLostBody") },
  failed: { title: tb("suggest.view.answerFailedTitle"), body: tb("suggest.failedBody") },
});

/** A field the phone or the server refused, by the form's field. */
export type SuggestErrors = { name?: string | undefined; brand?: string | undefined; details?: string | undefined };

/** The feature a suggestion is made from names its pages. */
const titleOf = (from: SuggestedFrom | undefined) =>
  tb(from === "prices" ? "daily.title" : from === "plans" ? "buying.title" : "find.title");

export type SuggestFormProps = {
  onBack: () => void;
  name: string;
  brand: string;
  details: string;
  onName: (text: string) => void;
  onBrand: (text: string) => void;
  onDetails: (text: string) => void;
  errors: SuggestErrors;
  /** The count of presses of "Envoyer ma suggestion": the first refused field takes the focus again. */
  attempt: number;
  /** The draft this suggestion is for; none when the phone keeps none. */
  draft: DraftShown | null;
  /** Made from Le Prix du Jour or a Plan d'achat: named by it, with no word of a search (T66). */
  from?: SuggestedFrom | undefined;
  onSend: () => void;
  busy?: boolean | undefined;
  /** A rate limit's `wait` is the seconds still left, counted down by the flow: the send button is
   * held while any are (F17). */
  stopped?: SuggestStopped | null | undefined;
};

/** Whether a send that may have gone holds the form: its fields keep the words it sent, so the
 * next try sends the same key (F15). */
const sentHeld = (stopped: SuggestStopped | null | undefined) =>
  stopped?.kind === "lost" || (stopped?.kind === "rateLimited" && stopped.held);

/** F11 · Produit à suggérer; F15 to F17 under it, from handoff 4's part 3: an answer that never came
 * holds the send button too (« Réessayer » sends again), and a wait holds it until its end. */
export function SuggestForm(props: SuggestFormProps) {
  const { errors } = props;
  const busy = Boolean(props.busy);
  const held = sentHeld(props.stopped);
  const waiting = props.stopped?.kind === "rateLimited" && (props.stopped.wait ?? 0) > 0;
  return (
    <Screen
      title={titleOf(props.from)}
      onBack={props.onBack}
      backLabel={tb(props.from ? "daily.back" : "suggest.back")}
      dock={
        <Button
          label={tb("suggest.send")}
          onPress={props.onSend}
          busy={busy}
          busyLabel={tb("suggest.busy")}
          disabled={props.stopped?.kind === "lost" || waiting}
          testID="suggest-send"
        />
      }
      testID="suggest"
    >
      <View style={styles.tight}>
        <Txt variant="title">{tb("suggest.title")}</Txt>
        <Txt variant="sub">{tb("suggest.to")}</Txt>
      </View>
      <TextField
        label={tb("suggest.name")}
        value={props.name}
        onChange={props.onName}
        error={errors.name}
        attempt={props.attempt}
        editable={!busy}
        held={held}
        maxLength={80}
        autoCapitalize="sentences"
        testID="suggest-name"
      />
      <TextField
        label={tb("suggest.brand")}
        value={props.brand}
        onChange={props.onBrand}
        error={errors.brand}
        focusOnError={!errors.name}
        attempt={props.attempt}
        editable={!busy}
        held={held}
        maxLength={60}
        testID="suggest-brand"
      />
      <TextField
        label={tb("suggest.details")}
        value={props.details}
        onChange={props.onDetails}
        error={errors.details}
        focusOnError={!errors.name && !errors.brand}
        attempt={props.attempt}
        editable={!busy}
        held={held}
        multiline
        maxLength={500}
        autoCapitalize="sentences"
        returnKeyType="default"
        testID="suggest-details"
      />
      <SendProblem stopped={props.stopped} onRetry={props.onSend} words={sendWords()} id="suggest" />
      {props.draft ? <DraftCard draft={props.draft} /> : null}
    </Screen>
  );
}

export type SuggestContactProps = {
  onBack: () => void;
  /** The texts going to the catalog team, each with its field's label; `flagged` when it seems to
   * hold a number; `multiline` for the details and an answer, drawn three lines high (F13). */
  fields: readonly { label: string; text: string; flagged: boolean; multiline?: boolean | undefined }[];
  /** The draft this suggestion is for; none for an answer, or when the phone keeps none. */
  draft?: DraftShown | null | undefined;
  /** As the form's. */
  from?: SuggestedFrom | undefined;
  /** "Modifier ma suggestion" or "Modifier ma réponse". */
  editLabel: string;
  onEdit: () => void;
  onSend: () => void;
  busy?: boolean | undefined;
  testID?: string | undefined;
};

/** A number in what goes to the catalog team, said first (T14, FQ80). The buyer may send it as
 * written ("Envoyer tel quel"): sizes and references read as numbers too. Since
 * `app/st2a-frames-buyer`, F13 of handoff 4's part 3: the warning with the neutral edge, every text
 * as it will go with the ones holding a number edged in red, and the draft card. */
export function SuggestContact(props: SuggestContactProps) {
  const id = props.testID ?? "suggest-contact";
  return (
    <Screen
      title={titleOf(props.from)}
      onBack={props.onBack}
      backLabel={props.editLabel}
      dock={
        <View style={styles.stack}>
          <Button label={props.editLabel} onPress={props.onEdit} testID={`${id}-edit`} />
          <Button
            kind="text"
            label={tb("suggest.contactSend")}
            onPress={props.onSend}
            busy={Boolean(props.busy)}
            busyLabel={tb("suggest.busy")}
            testID={`${id}-send`}
          />
        </View>
      }
      testID={id}
    >
      <View style={styles.tight}>
        <Txt variant="title" accessibilityRole="header">
          {tb("suggest.title")}
        </Txt>
        <Txt variant="sub">{tb("suggest.to")}</Txt>
      </View>
      <StatusCard icon="warning" title={tb("suggest.contactTitle")} testID={`${id}-warning`}>
        <Txt>{tb("suggest.contactBody")}</Txt>
      </StatusCard>
      {props.fields.map((one, index) => (
        <View key={one.label} style={styles.stack} testID={`${id}-field-${String(index)}`}>
          <Txt variant="strong">{one.label}</Txt>
          {/* The red edge isn't alone: a screen reader hears the warning with the text (T49). */}
          <View
            style={[styles.shown, one.multiline && styles.tall, one.flagged && styles.flagged]}
            accessible
            accessibilityLabel={
              one.flagged ? `${one.label}, ${one.text}, ${tb("suggest.contactTitle")}` : `${one.label}, ${one.text}`
            }
            testID={one.flagged ? `${id}-flagged-${String(index)}` : undefined}
          >
            <Txt>{one.text}</Txt>
          </View>
        </View>
      ))}
      {props.draft ? <DraftCard draft={props.draft} /> : null}
    </Screen>
  );
}

export type SuggestSentProps = {
  onBack: () => void;
  sentAt: When;
  draft: DraftShown | null;
  /** As the form's: no search to publish afterwards, and none a shop could have received. */
  from?: SuggestedFrom | undefined;
  /** "Voir dans Recherches". */
  onSee: () => void;
};

/** F12 · Suggestion envoyée. */
export function SuggestSent(props: SuggestSentProps) {
  return (
    <Screen
      title={titleOf(props.from)}
      onBack={props.onBack}
      backLabel={tb("suggest.view.back")}
      dock={<Button label={tb("suggest.sent.see")} onPress={props.onSee} testID="suggest-sent-see" />}
      testID="suggest-sent"
    >
      <Txt variant="title" accessibilityLiveRegion="polite">
        {tb("suggest.sent.title")}
      </Txt>
      <StatusCard icon="check" edge="confirmed" title={tb("suggest.sent.status")} testID="suggest-sent-status">
        <Txt>{tb("suggest.sent.body")}</Txt>
        <AtLine words={(when) => tb("suggest.sent.at", { when })} at={props.sentAt} testID="suggest-sent-at" />
      </StatusCard>
      {props.draft ? <DraftCard draft={props.draft} /> : null}
      {props.from ? null : (
        <>
          <Txt>{tb("suggest.sent.after")}</Txt>
          <Txt variant="sub">{tb("suggest.sent.nothing")}</Txt>
        </>
      )}
    </Screen>
  );
}

/** A suggestion in B08's list, as the phone keeps it. */
export type SuggestionCardView = {
  id: string;
  status: SuggestionStatus;
  product: string;
  sentAt: When;
  /** Suggested from Le Prix du Jour or a Plan d'achat: no search waits on it (T66). */
  from?: SuggestedFrom | undefined;
};

/** What its status means; from either, with no word of a search or its draft (T66). */
const cardWords = ({ from, status }: SuggestionCardView) =>
  from && (status === "submitted" || status === "resolved")
    ? tb(`suggest.${from}.${status}`)
    : tb(`suggest.card.${status}`);

/** F26's card: "Suggestion · En revue", the product, when it was sent, what its status means, and
 * "Voir ma suggestion", its one target, which names the product to a screen reader. */
export function SuggestionCard({
  suggestion,
  onOpen,
}: {
  suggestion: SuggestionCardView;
  onOpen: (id: string) => void;
}) {
  const status = tb(`suggest.status.${suggestion.status}`);
  const sentOn = (date: string) => tb("suggest.card.sentOn", { date });
  return (
    <Card testID={`suggestion-${suggestion.id}`}>
      <View>
        <Badge label={tb("suggest.card.badge", { status })} testID={`suggestion-${suggestion.id}-status`} />
      </View>
      <Txt variant="strong">{suggestion.product}</Txt>
      <View style={styles.inline}>
        <Icon name="clock" size={20} color={color.ink} />
        <Txt variant="fine" accessibilityLabel={sentOn(suggestion.sentAt.spoken)} style={styles.grow}>
          {sentOn(suggestion.sentAt.text)}
        </Txt>
      </View>
      <Txt>{cardWords(suggestion)}</Txt>
      <Link
        label={tb("suggest.card.open")}
        accessibilityLabel={tb("suggest.card.openOn", { product: suggestion.product })}
        onPress={() => {
          onOpen(suggestion.id);
        }}
        chevron
        testID={`suggestion-${suggestion.id}-open`}
      />
    </Card>
  );
}

/** One of Studio's requests or the buyer's answers. */
export type ExchangeView = { kind: "request" | "answer"; message: string; at: When };

/** The exchanges in one card, as F38 draws them: each one's title, its message and its date. */
function Exchanges({ exchanges }: { exchanges: readonly ExchangeView[] }) {
  if (exchanges.length === 0) return null;
  return (
    <Card testID="suggestion-exchanges">
      <Txt variant="section" accessibilityRole="header">
        {tb("suggest.view.exchanges")}
      </Txt>
      {exchanges.map((one, index) => (
        <Fragment key={`${one.kind}-${String(index)}`}>
          <Txt variant="strong" accessibilityRole="header">
            {tb(one.kind === "request" ? "suggest.view.request" : "suggest.view.answer")}
          </Txt>
          <Txt>{one.message}</Txt>
          <DateLine at={one.at} testID={`suggestion-exchange-${String(index)}-at`} />
        </Fragment>
      ))}
    </Card>
  );
}

/** One suggestion as B08 / Ma suggestion draws it. */
export type SuggestionShown = {
  id: string;
  status: SuggestionStatus;
  /** The product as it reads now (the latest correction, else as sent). */
  name: string;
  brand?: string | undefined;
  details?: string | undefined;
  sentAt: When;
  /** Suggested from Le Prix du Jour or a Plan d'achat: its words speak of no search (T66). */
  from?: SuggestedFrom | undefined;
  decidedAt?: When | undefined;
  /** Studio's requests and the buyer's answers, oldest first. */
  exchanges: readonly ExchangeView[];
  /** Once resolved: the catalog's entry. */
  entry?: BuyerEntry | undefined;
  /** Once refused: Studio's reason. */
  reason?: string | undefined;
};

/** F27's answer: the text, its refusal, and the send. */
export type AnswerForm = {
  text: string;
  onText: (text: string) => void;
  error?: string | undefined;
  attempt: number;
  onSend: () => void;
  busy?: boolean | undefined;
  stopped?: SuggestStopped | null | undefined;
};

export type SuggestionViewProps = {
  onBack: () => void;
  suggestion: SuggestionShown;
  /** The draft that waits on this suggestion; none for another, or none kept. */
  draft: DraftShown | null;
  /** It couldn't be read again: shown as last read. */
  stale?: Stale | null | undefined;
  /** What changed under a command ("Ta suggestion a changé entre-temps…"), or the answer sent. */
  /** The last answer's word: sent, or the suggestion moved meanwhile (with what to do, if anything). */
  said?:
    { text: string; tone: "done" } | { text: string; body?: string | undefined; tone: "changed" } | null | undefined;
  /** F27, while the suggestion waits for the buyer's answer. */
  answer?: AnswerForm | undefined;
  /** F28: "Vérifier le produit et reprendre"; from Le Prix du Jour, « Voir Le Prix du Jour »; from a Plan d'achat, « Créer un
   * Plan d'achat ». */
  onResume?: (() => void) | undefined;
  /** F28: "Ce n'est pas mon produit"; a refusal's "Chercher un autre produit". */
  onSearch?: (() => void) | undefined;
};

function Said({ said }: { said: SuggestionViewProps["said"] }) {
  if (!said) return null;
  return said.tone === "done" ? (
    <Card tone="neutral" testID="suggestion-said">
      <View style={styles.inline} accessibilityLiveRegion="polite">
        <Icon name="check" color={color.forest} />
        <Txt style={styles.grow}>{said.text}</Txt>
      </View>
    </Card>
  ) : (
    // A change made elsewhere, not a failure: said as news, as B08 / Recherche changée says it.
    <View accessibilityLiveRegion="polite">
      <StatusCard icon="info" title={said.text} testID="suggestion-said">
        {said.body ? <Txt>{said.body}</Txt> : null}
      </StatusCard>
    </View>
  );
}

/** The product as the buyer described it, as F38 draws it: its name, its brand as a row (« Non
 * précisée » when the buyer gave none), then its details under a rule. */
function Described({ suggestion }: { suggestion: SuggestionShown }) {
  const brand = suggestion.brand ? suggestion.brand : tb("suggest.view.brandNone");
  return (
    <Card testID="suggestion-described">
      <Txt variant="section">{suggestion.name}</Txt>
      <Rows bare rows={[{ label: tb("suggest.view.brand"), value: brand, testID: "suggestion-brand" }]} />
      {suggestion.details ? (
        <View style={[styles.stack, styles.ruled]} testID="suggestion-details">
          <Txt variant="strong" accessibilityRole="header">
            {tb("suggest.view.details")}
          </Txt>
          <Txt>{suggestion.details}</Txt>
        </View>
      ) : null}
    </Card>
  );
}

/** B08 / Ma suggestion, in each of its statuses. */
export function SuggestionView(props: SuggestionViewProps) {
  const { suggestion } = props;
  const product = productLine(suggestion.name, suggestion.brand);
  // Shown as last read, the panel heads the screen, above its title (F44, as F05 heads B08's request).
  const stale = props.stale ? <StalePanel stale={props.stale} id="suggestion" look="notice" /> : null;
  const head = <Said said={props.said} />;
  const draft = props.draft ? <DraftCard draft={props.draft} /> : null;
  const sentAt = (
    <DateLine
      words={(when) => tb("suggest.card.sentOn", { date: when })}
      at={suggestion.sentAt}
      testID="suggestion-sent-at"
    />
  );
  const screen = (testID: string, children: ReactNode, dock?: ReactNode) => (
    <Screen
      title={tb("suggest.view.header")}
      onBack={props.onBack}
      backLabel={tb("suggest.view.back")}
      dock={dock}
      testID={testID}
    >
      {children}
    </Screen>
  );

  if (suggestion.status === "needs_information") {
    const asked = suggestion.exchanges.at(-1);
    const request = asked?.kind === "request" ? asked : null;
    const earlier = request ? suggestion.exchanges.slice(0, -1) : suggestion.exchanges;
    const { answer } = props;
    // An answer that may have gone holds its words and its send: « Réessayer » sends the same (F40);
    // too many tries hold the send until the wait ends (F41).
    const held = sentHeld(answer?.stopped);
    const waiting = answer?.stopped?.kind === "rateLimited" && (answer.stopped.wait ?? 0) > 0;
    return screen(
      "suggestion-asked",
      <>
        {stale}
        <Txt variant="title">{tb("suggest.view.askedTitle")}</Txt>
        <View>
          <Badge label={tb("suggest.status.needs_information")} testID="suggestion-status" />
        </View>
        <Txt variant="sub">{tb("suggest.view.askedOf", { product })}</Txt>
        {head}
        <Exchanges exchanges={earlier} />
        {request ? (
          <Card testID="suggestion-request">
            <Txt variant="section">{tb("suggest.view.from")}</Txt>
            <Txt>{request.message}</Txt>
            <DateLine at={request.at} testID="suggestion-request-at" />
          </Card>
        ) : null}
        {answer ? (
          <>
            <TextField
              label={tb("suggest.view.answerLabel")}
              value={answer.text}
              onChange={answer.onText}
              error={answer.error}
              attempt={answer.attempt}
              editable={!answer.busy}
              held={held}
              multiline
              maxLength={500}
              autoCapitalize="sentences"
              returnKeyType="default"
              testID="suggestion-answer"
            />
            <Txt variant="sub">{tb("suggest.view.answerPrivate")}</Txt>
            <SendProblem
              stopped={answer.stopped}
              onRetry={answer.onSend}
              words={answerWords()}
              id="suggestion-answer"
            />
          </>
        ) : null}
        {draft}
      </>,
      answer ? (
        <Button
          label={tb("suggest.view.answerSend")}
          onPress={answer.onSend}
          busy={Boolean(answer.busy)}
          busyLabel={tb("suggest.view.answerBusy")}
          disabled={answer.stopped?.kind === "lost" || waiting}
          testID="suggestion-answer-send"
        />
      ) : undefined,
    );
  }

  if (suggestion.status === "resolved") {
    const { entry } = suggestion;
    // What B05's card shows of it (F28: "Résolution"): what the family fixes stays off the card.
    const rows =
      entry?.attributes.filter((one) => one.onCard).map((one) => ({ label: one.label, value: one.display })) ?? [];
    return screen(
      "suggestion-added",
      <>
        {stale}
        <Txt variant="title">{tb("suggest.view.addedTitle")}</Txt>
        {head}
        <StatusCard icon="check" edge="confirmed" title={tb("suggest.view.addedStatus")} testID="suggestion-status">
          {suggestion.from ? null : <Txt>{tb("suggest.view.addedBody")}</Txt>}
          {suggestion.decidedAt ? (
            <AtLine
              words={(when) => tb("suggest.view.decidedAt", { when })}
              at={suggestion.decidedAt}
              testID="suggestion-decided-at"
            />
          ) : null}
        </StatusCard>
        {entry ? (
          <Card testID="suggestion-entry">
            <EntryPhoto entry={entry} size="wide" />
            <Txt variant="section">{entry.title}</Txt>
            <Txt variant="sub">{tb("suggest.view.official")}</Txt>
            {rows.length > 0 ? <Rows bare rows={rows} /> : null}
          </Card>
        ) : null}
        {draft}
        <Txt>{tb(suggestion.from ? `suggest.${suggestion.from}.addedAsk` : "suggest.view.addedAsk")}</Txt>
      </>,
      <View style={styles.stack}>
        {entry && props.onResume ? (
          <Button
            label={tb(suggestion.from ? `suggest.${suggestion.from}.see` : "suggest.view.resume")}
            onPress={props.onResume}
            testID="suggestion-resume"
          />
        ) : null}
        {props.onSearch ? (
          <Button
            kind="text"
            label={tb("suggest.view.notMine")}
            onPress={props.onSearch}
            testID="suggestion-not-mine"
          />
        ) : null}
      </View>,
    );
  }

  if (suggestion.status === "rejected") {
    return screen(
      "suggestion-refused",
      <>
        {stale}
        <Txt variant="title">{tb("suggest.view.rejectedTitle")}</Txt>
        {head}
        <StatusCard icon="info" title={tb("suggest.view.rejectedStatus")} testID="suggestion-status">
          {suggestion.decidedAt ? (
            <AtLine
              words={(when) => tb("suggest.view.decidedAt", { when })}
              at={suggestion.decidedAt}
              testID="suggestion-decided-at"
            />
          ) : null}
        </StatusCard>
        {suggestion.reason ? (
          <Card testID="suggestion-reason">
            <Txt variant="section" accessibilityRole="header">
              {tb("suggest.view.reason")}
            </Txt>
            <Txt>{suggestion.reason}</Txt>
          </Card>
        ) : null}
        <Described suggestion={suggestion} />
        {draft}
        {suggestion.from ? null : <Txt>{tb("suggest.view.rejectedBody")}</Txt>}
      </>,
      props.onSearch ? (
        <Button label={tb("suggest.view.searchAgain")} onPress={props.onSearch} testID="suggestion-search" />
      ) : undefined,
    );
  }

  return screen(
    "suggestion-review",
    <>
      {stale}
      <Txt variant="title">{tb("suggest.view.reviewTitle")}</Txt>
      <View>
        <Badge label={tb("suggest.view.reviewStatus")} testID="suggestion-status" />
      </View>
      {sentAt}
      {head}
      <Card tone="neutral">
        <View style={styles.inline}>
          <Icon name="lock" color={color.forest} />
          <Txt style={styles.grow}>
            {tb(suggestion.from ? `suggest.${suggestion.from}.submitted` : "suggest.view.reviewBody")}
          </Txt>
        </View>
      </Card>
      <Described suggestion={suggestion} />
      <Exchanges exchanges={suggestion.exchanges} />
      {draft}
    </>,
  );
}

/** Why one suggestion isn't shown: still read, gone (or another buyer's, T7), offline or failed. */
export type SuggestionStopped = { kind: "loading" | "gone" | "offline" | "failed" };

export function SuggestionWaiting({
  onBack,
  stopped,
  onRetry,
}: {
  onBack: () => void;
  stopped: SuggestionStopped;
  onRetry: () => void;
}) {
  return (
    <Screen
      title={tb("suggest.view.header")}
      onBack={onBack}
      backLabel={tb("suggest.view.back")}
      testID={`suggestion-${stopped.kind}`}
    >
      {stopped.kind === "loading" ? (
        <Txt variant="sub" accessibilityLiveRegion="polite">
          {tb("suggest.view.loading")}
        </Txt>
      ) : stopped.kind === "gone" ? (
        <StatusCard icon="info" title={tb("suggest.view.goneTitle")}>
          <Txt>{tb("suggest.view.goneBody")}</Txt>
        </StatusCard>
      ) : (
        // Part 4's notice look, as B08 / Suggestion hors ligne (F44) and B08's request (F04, F05).
        <FailurePanel
          tone="stopped"
          look="notice"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={tb(stopped.kind === "offline" ? "suggest.view.offlineTitle" : "suggest.view.failedTitle")}
          retry={{ label: tb("suggest.retry"), onPress: onRetry, testID: "suggestion-retry" }}
        >
          {tb(stopped.kind === "offline" ? "suggest.view.offlineBody" : "suggest.view.failedBody")}
        </FailurePanel>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  tight: { gap: 4 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1 },
  // A text as it will go, in a field's box: F13 draws every text so, the one with a number edged
  // in red.
  shown: {
    minHeight: touch,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  tall: { minHeight: 96 },
  flagged: { borderWidth: 2, borderColor: color.critical },
  // A date beside its clock, the clock on the first line when the date wraps (`.datecontext`).
  date: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  // F38's rule under the brand's row, the details below it: drawn at the row's foot.
  ruled: { borderTopWidth: 1, borderTopColor: hairline.row, marginTop: -8, paddingTop: 8 },
});
