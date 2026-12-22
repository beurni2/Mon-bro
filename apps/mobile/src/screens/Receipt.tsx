// B24 · Mon reçu (ux §15; spec §14, §20; T47, T49, T51; docs/plans/stage-2-app-receipt.md), as
// handoff 3's part 1 draws it:
// - F49 · Payé en boutique: « Achat vérifié », the heading, the product's head with its catalog photo
//   labelled, the forest card (« Payé au comptoir » and its amount, « Payé en ligne », « Frais » or
//   each fee by its label, « Reste à payer »), the receipt's rows with « Garantie », then « Comment
//   s’est passé ton achat ? »: each of the five aspects with one score from 1 to 5, « Ton
//   commentaire · facultatif », « Publier mon avis ».
// - F50 · Avis déjà donné: the same receipt, then « Ton avis est enregistré » with the review given.
// « Reste à payer » (ux §15's outstanding amount) follows F49's « Frais » in the card; « Obtenir de
// l’aide pour cet achat » opens B30's form (slice 10). Every word comes from
// src/requests/receiptWords.ts; this file only draws it.
// Handoff 4's part 5 (F11 to F22; docs/plans/stage-2a-app-frames.md, "8.5b: what changes") draws
// every state again: the card's rows at the secondary size, « Frais déjà inclus dans ce montant. »
// under the amount (F11); « Ton avis sera public » before « Publier mon avis », whatever the form's
// state (F11 to F14, F20); the form held while a try's answer is unknown (F14); the review given in
// its public card, the author's date outside it (F15, F16); the stops in part 3's notice look.
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { ASPECTS, type Aspect, type Ratings } from "../api/receipt.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import {
  aspectLabel,
  chosenLine,
  scoreSpoken,
  type GivenView,
  type PaidView,
  type ReceiptView,
} from "../requests/receiptWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, nested, Notice, Rows, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, font, hairline, radius, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { ProductHead } from "./Pickup.tsx";

/** The review's form (F49), as its flow holds it. */
export type ReviewFormProps = {
  ratings: Partial<Ratings>;
  onRate: (aspect: Aspect, score: number) => void;
  text: string;
  onText: (text: string) => void;
  /** The text refused (a phone number in it, T13): under the field, which takes the focus. */
  textError: string | null;
  /** The form's count of tries, for the refused field to take the focus again on each. */
  attempt: number;
  /** Why the last try didn't publish: no answer or too many tries (`wait`, the clock), a refusal. */
  notice: { text: string; wait: boolean } | null;
  /** A try's answer didn't come back (F14): the scores and the words held as sent, so « Publier mon
   * avis » sends the same review under the same key (T54) until it's answered. */
  held: boolean;
  busy: boolean;
  offline: boolean;
  onPublish: () => void;
};

export type ReceiptPageProps = {
  onBack: () => void;
  view: ReceiptView | null;
  stopped:
    | { kind: "loading" }
    | { kind: "offline"; onRetry: () => void }
    | { kind: "failed"; onRetry: () => void }
    | { kind: "gone" }
    | null;
  /** The receipt as last read, offline or after a failed read: when it was read (T49), and the way to
   * read it again (F20). */
  stale: { reason: "offline" | "failed"; refreshedAt: Said | null; onRetry: () => void } | null;
  form: ReviewFormProps;
  /** « Obtenir de l’aide pour cet achat »: B30, about this purchase. */
  onHelp?: (() => void) | undefined;
};

const SCORES = [1, 2, 3, 4, 5] as const;

/** The widest gap between the five scores that keeps each its 48 points (T51) on the screen's width:
 * 6 points where there's room (part 5's `.score-boxes`), less on a 320-point screen inside the card. */
function useScoreGap(): number {
  const { width } = useWindowDimensions();
  // The page's padding (16 each side), the card's border and padding (17 each side).
  const room = width - 2 * 16 - 2 * 17;
  return Math.max(0, Math.min(6, Math.floor((room - 5 * touch) / 4)));
}

/** One aspect: its name, its five scores as one choice (a radio group), and the score chosen in words,
 * so the choice never shows by colour alone (T49). */
function AspectChoice({
  aspect,
  score,
  onRate,
  disabled,
}: {
  aspect: Aspect;
  score: number | undefined;
  onRate: (aspect: Aspect, score: number) => void;
  disabled: boolean;
}) {
  const gap = useScoreGap();
  const label = aspectLabel(aspect);
  return (
    <View style={styles.aspect}>
      <Txt variant="strong">{label}</Txt>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.scores, { gap }]}>
        {SCORES.map((one) => {
          const checked = score === one;
          return (
            <Pressable
              key={one}
              onPress={() => {
                onRate(aspect, one);
              }}
              {...(disabled ? { disabled: true } : {})}
              accessibilityRole="radio"
              accessibilityState={disabled ? { checked, disabled: true } : { checked }}
              accessibilityLabel={`${scoreSpoken(one)}, ${label}`}
              testID={`receipt-rate-${aspect}-${String(one)}`}
              style={({ pressed }) => [styles.score, checked && styles.scoreOn, pressed && styles.pressed]}
            >
              <Txt
                variant="strong"
                tone={checked ? "cream" : "ink"}
                style={[styles.digit, !checked && styles.semibold]}
              >
                {String(one)}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt variant="fine" testID={`receipt-chosen-${aspect}`}>
        {chosenLine(score)}
      </Txt>
    </View>
  );
}

/** « Ton avis sera public » (part 5's F11 to F14, F20): what of the review anyone will read, before
 * « Publier mon avis », in the form's every state. */
function PublicCard() {
  return (
    <View style={[styles.public, nested]} testID="receipt-review-public">
      <View style={styles.inline}>
        <Icon name="info" color={color.ink} />
        <Txt variant="strong" accessibilityRole="header" style={styles.grow}>
          {tb("receipt.review.publicTitle")}
        </Txt>
      </View>
      <Txt variant="sub">{tb("receipt.review.publicBody")}</Txt>
    </View>
  );
}

function ReviewForm({ form }: { form: ReviewFormProps }) {
  const complete = ASPECTS.every((aspect) => form.ratings[aspect] !== undefined);
  return (
    <Card testID="receipt-review-form" style={styles.form}>
      <Txt variant="section" accessibilityRole="header">
        {tb("receipt.review.title")}
      </Txt>
      <Txt variant="sub">{tb("receipt.review.lead")}</Txt>
      {ASPECTS.map((aspect) => (
        <AspectChoice
          key={aspect}
          aspect={aspect}
          score={form.ratings[aspect]}
          onRate={form.onRate}
          disabled={form.busy || form.held}
        />
      ))}
      <TextField
        label={tb("receipt.review.commentLabel")}
        value={form.text}
        onChange={form.onText}
        placeholder={tb("receipt.review.commentPlaceholder")}
        multiline
        tall
        maxLength={500}
        autoCapitalize="sentences"
        editable={!form.busy}
        error={form.textError ?? undefined}
        attempt={form.attempt}
        held={form.held}
        testID="receipt-review-text"
      />
      <PublicCard />
      {form.notice ? (
        <Notice inside icon={form.notice.wait ? "clock" : "warning"} testID="receipt-review-notice">
          {form.notice.text}
        </Notice>
      ) : null}
      {form.offline ? (
        <Txt variant="sub" testID="receipt-review-offline">
          {tb("receipt.review.offline")}
        </Txt>
      ) : null}
      <Button
        label={tb("receipt.review.publish")}
        onPress={form.onPublish}
        busy={form.busy}
        busyLabel={tb("receipt.review.publishing")}
        // Held while the refused words stand (F13): changed, they can go, as another review.
        disabled={!complete || form.offline || form.textError !== null}
        testID="receipt-review-publish"
      />
    </Card>
  );
}

/** The review given (F50; part 5's F15, F16): when it was written, the author's alone, then what is
 * public in its own card (the badge with the purchase's month, the five ratings, the text, the
 * branch's response in a card of its own); a review Studio hid says so under it. */
function GivenCard({ given }: { given: GivenView }) {
  return (
    <Card testID="receipt-review-given">
      <Txt variant="section" accessibilityRole="header">
        {tb("receipt.review.savedTitle")}
      </Txt>
      <Txt variant="sub" accessibilityLabel={given.meta.spoken} testID="receipt-review-meta">
        {given.meta.text}
      </Txt>
      <View style={[styles.stored, nested]} testID="receipt-review-stored">
        <View style={styles.badges}>
          <Badge label={tb("receipt.verified")} />
        </View>
        <Txt variant="fine" testID="receipt-review-month">
          {given.month}
        </Txt>
        <Rows bare rows={given.rows} closed={given.text !== null || given.response !== null} />
        {given.text ? <Txt testID="receipt-review-text-given">{given.text}</Txt> : null}
        {given.response ? (
          <View style={[styles.response, nested]} testID="receipt-review-response">
            <Txt variant="strong" accessibilityRole="header" accessibilityLabel={given.response.title.spoken}>
              {given.response.title.text}
            </Txt>
            <Txt>{given.response.text}</Txt>
          </View>
        ) : null}
      </View>
      {given.hidden ? (
        <Notice inside testID="receipt-review-hidden">
          {given.hidden}
        </Notice>
      ) : null}
      <Txt variant="sub">{tb("receipt.review.once")}</Txt>
    </Card>
  );
}

/** F49's forest card: what was paid at the counter, then online, the fees in it and what remains,
 * heard as one. Part 5's F11: the labels at the secondary size, « Frais déjà inclus dans ce montant. »
 * under the amount when there are fees, a fee's long label on more lines beside its amount, which
 * never breaks (V02). */
function PaidCard({ paid }: { paid: PaidView }) {
  const stacked = useStacked();
  return (
    <View style={styles.paid} accessible accessibilityLabel={paid.spoken} testID="receipt-paid">
      <Txt variant="fine" tone="cream">
        {paid.label}
      </Txt>
      <Txt variant="amount" tone="cream" testID="receipt-paid-counter">
        {paid.amount}
      </Txt>
      {paid.included ? (
        <Txt variant="sub" tone="cream" style={styles.included} testID="receipt-paid-included">
          {paid.included}
        </Txt>
      ) : null}
      {paid.rows.map((row, index) => (
        <View
          key={row.testID}
          style={[stacked ? styles.paidStacked : styles.paidRow, index > 0 && styles.paidRule]}
          testID={row.testID}
        >
          <Txt variant="sub" tone="cream" style={stacked ? undefined : styles.grow}>
            {row.label}
            <Room />
          </Txt>
          <Txt variant="strong" tone="cream" style={stacked ? undefined : styles.keep}>
            {row.value}
          </Txt>
        </View>
      ))}
    </View>
  );
}

/** B24 · Mon reçu. */
export function ReceiptPage({ onBack, view, stopped, stale, form, onHelp }: ReceiptPageProps) {
  return (
    <Screen
      title={tb("receipt.pageTitle")}
      onBack={onBack}
      backLabel={tb("receipt.pageTitle")}
      testID={view ? `receipt-${view.review.kind}` : "receipt-waiting"}
    >
      {stale ? (
        <FailurePanel
          look="notice"
          tone="wait"
          icon={stale.reason === "offline" ? "offline" : "warning"}
          title={stale.reason === "offline" ? tb("home.offlineTitle") : tb("receipt.failed")}
          when={stale.refreshedAt ?? undefined}
          retry={{ label: tb("receipt.retry"), onPress: stale.onRetry, testID: "receipt-stale-retry" }}
          testID="receipt-stale"
        >
          {tb("receipt.staleBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "loading" ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="receipt-loading">
          {tb("receipt.loading")}
        </Txt>
      ) : null}
      {stopped?.kind === "gone" ? <Notice testID="receipt-gone">{tb("receipt.gone")}</Notice> : null}
      {stopped?.kind === "offline" ? (
        <FailurePanel
          look="notice"
          tone="stopped"
          icon="offline"
          title={tb("receipt.failed")}
          retry={{ label: tb("receipt.retry"), onPress: stopped.onRetry, testID: "receipt-offline-retry" }}
          testID="receipt-offline"
        >
          {tb("receipt.failedBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "failed" ? (
        // F21: online, a failed read says only that, with « Réessayer » (« Vérifie ta connexion » is
        // the offline stop's, F19).
        <FailurePanel
          look="notice"
          tone="stopped"
          icon="warning"
          title={tb("receipt.failed")}
          retry={{ label: tb("receipt.retry"), onPress: stopped.onRetry, testID: "receipt-failed-retry" }}
          testID="receipt-failed"
        />
      ) : null}
      {view ? (
        <>
          <View style={styles.badges}>
            <Badge label={tb("receipt.verified")} testID="receipt-verified" />
          </View>
          <Txt variant="title" testID="receipt-heading">
            {view.heading}
          </Txt>
          <ProductHead product={view.product} />
          <PaidCard paid={view.paid} />
          <Rows bare wideValues rows={view.rows} testID="receipt-rows" />
          {view.review.kind === "form" ? <ReviewForm form={form} /> : null}
          {view.review.kind === "given" ? <GivenCard given={view.review.given} /> : null}
          {view.review.kind === "none" ? <Notice testID="receipt-review-none">{view.review.line}</Notice> : null}
          {onHelp ? <Link label={tb("support.forPurchase")} chevron onPress={onHelp} testID="receipt-help" /> : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  grow: { flex: 1 },
  keep: { flexShrink: 0 },
  inline: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  // Part 5's `.review-form`: 16 points between its parts.
  form: { gap: 16 },
  aspect: { gap: 8 },
  scores: { flexDirection: "row" },
  score: {
    flex: 1,
    minWidth: touch,
    minHeight: touch,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
  },
  // The score chosen: forest with an ink edge of 3 points (part 5's `.score-choice input:checked`).
  scoreOn: { backgroundColor: color.forest, borderColor: color.ink, borderWidth: 3 },
  digit: { textAlign: "center" },
  semibold: { fontFamily: font.semibold },
  pressed: { opacity: 0.85 },
  // Part 5's `.review-disclosure`: on cream, inside the form.
  public: {
    backgroundColor: color.cream,
    borderWidth: 1,
    borderColor: hairline.card,
    gap: 8,
  },
  // Part 5's `.stored-review`: what is public, on cream; the response on the surface inside it.
  stored: {
    backgroundColor: color.cream,
    borderWidth: 1,
    borderColor: hairline.card,
    gap: 10,
  },
  response: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    gap: 8,
  },
  paid: { backgroundColor: color.forest, borderRadius: radius.card, padding: 16, gap: 8 },
  included: { marginBottom: 4 },
  paidRow: { flexDirection: "row", alignItems: "baseline", gap: 12, paddingTop: 10 },
  paidStacked: { gap: 2, paddingTop: 10 },
  paidRule: { borderTopWidth: 1, borderTopColor: hairline.onForest },
});
