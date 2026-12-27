// B24 (ux §15; spec §14, §20; T47, T49, T51; docs/plans/simple-reservation.md), on two pages since the
// founder's words of 23 December: « The receipt stays short, and « Donner mon avis » opens on its own
// page. »
// - `ReceiptPage`, « Mon reçu »: the product, the forest card (« Payé au comptoir » and its amount, or a
//   plan's « Prix final » with its two payments; the fees where there were any; « Reste à payer »), what
//   comes back of a plan's payment, the receipt's rows, « Voir mon paiement » for a plan's, « Obtenir de
//   l’aide pour cet achat » (B30), and « Donner mon avis », or « Voir mon avis » once given.
// - `ReviewPage`, « Mon avis »: « Comment s’est passé ton achat ? », the five aspects with one score from
//   1 to 5 each, « Ton commentaire · facultatif », « Ton avis sera public », « Publier mon avis »; or the
//   review given, in its public card, the author's date outside it (handoff 4's part 5, F15, F16). A
//   try's answer unknown holds the form as sent (F14).
// Handoff 4's part 5 (F11 to F22) draws these parts. Every word comes from src/requests/receiptWords.ts;
// this file only draws it.
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { ASPECTS, type Aspect, type Ratings } from "../api/receipt.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { aspectLabel, scoreSpoken, type GivenView, type PaidView, type ReceiptView } from "../requests/receiptWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, nested, Notice, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, font, hairline, radius, touch } from "../ui/theme.ts";
import { HANG, Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { ProductHead } from "./Reservation.tsx";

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

/** What stops B24's pages before the purchase is read, or since. */
export type PurchaseRead = {
  stopped:
    | { kind: "loading" }
    | { kind: "offline"; onRetry: () => void }
    | { kind: "failed"; onRetry: () => void }
    | { kind: "gone" }
    | null;
  /** The purchase as last read, offline or after a failed read: when it was read (T49), and the way to
   * read it again (F20). */
  stale: { reason: "offline" | "failed"; refreshedAt: Said | null; onRetry: () => void } | null;
};

export type ReceiptPageProps = PurchaseRead & {
  onBack: () => void;
  view: ReceiptView | null;
  /** « Donner mon avis », or « Voir mon avis »: the review's page. */
  onReview: () => void;
  /** « Obtenir de l’aide pour cet achat »: B30, about this purchase, or a plan's payment. */
  onHelp: () => void;
  /** « Voir mon paiement » (B28): a plan's alone. */
  onPayment: (() => void) | null;
  /** That payment is the simulated partner's (T44). */
  simulated: boolean;
};

export type ReviewPageProps = PurchaseRead & {
  onBack: () => void;
  view: ReceiptView | null;
  form: ReviewFormProps;
};

const SCORES = [1, 2, 3, 4, 5] as const;

/** The widest gap between the five scores that keeps each its 48 points (T51) on the screen's width:
 * 6 points where there's room (part 5's `.score-boxes`). */
function useScoreGap(): number {
  const { width } = useWindowDimensions();
  // The page's padding, 16 each side.
  const room = width - 2 * 16;
  return Math.max(0, Math.min(6, Math.floor((room - 5 * touch) / 4)));
}

/** One aspect: its name with the score chosen in words beside it, so the choice never shows by colour
 * alone (T49), and its five scores as one choice (a radio group). */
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
      <View style={styles.named}>
        <Txt variant="strong" style={styles.grow}>
          {label}
        </Txt>
        {score === undefined ? null : (
          <Txt variant="sub" testID={`receipt-chosen-${aspect}`}>
            {scoreSpoken(score) + HANG}
          </Txt>
        )}
      </View>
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
    </View>
  );
}

function ReviewForm({ form }: { form: ReviewFormProps }) {
  return (
    <View testID="receipt-review-form" style={styles.form}>
      <View style={styles.aspect}>
        <Txt variant="title" accessibilityRole="header">
          {tb("receipt.review.title")}
        </Txt>
        <Txt variant="sub">{tb("receipt.review.lead")}</Txt>
      </View>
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
      {/* What of the review anyone will read, before « Publier mon avis », in the form's every state. */}
      <StatusCard icon="info" title={tb("receipt.review.publicTitle")} testID="receipt-review-public">
        <Txt variant="sub">{tb("receipt.review.publicBody")}</Txt>
      </StatusCard>
      {form.notice ? (
        <Notice icon={form.notice.wait ? "clock" : "warning"} testID="receipt-review-notice">
          {form.notice.text}
        </Notice>
      ) : null}
      {form.offline ? (
        <Txt variant="sub" testID="receipt-review-offline">
          {tb("receipt.review.offline")}
        </Txt>
      ) : null}
    </View>
  );
}

/** The review given (F50; part 5's F15, F16): when it was written, the author's alone, then what is
 * public in its own card (the badge with the purchase's month, the five ratings, the text, the
 * branch's response in a card of its own); a review Studio hid says so under it. */
function GivenReview({ given }: { given: GivenView }) {
  return (
    <>
      <Txt variant="title" accessibilityRole="header">
        {tb("receipt.review.savedTitle")}
      </Txt>
      <Txt variant="sub" accessibilityLabel={given.meta.spoken} testID="receipt-review-meta">
        {given.meta.text}
      </Txt>
      <Card testID="receipt-review-stored">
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
      </Card>
      {given.hidden ? <Notice testID="receipt-review-hidden">{given.hidden}</Notice> : null}
      <Txt variant="sub">{tb("receipt.review.once")}</Txt>
    </>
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

/** The purchase not read yet, or as last read (F18 to F22). */
function Read({ stopped, stale }: PurchaseRead) {
  return (
    <>
      {stale ? (
        <FailurePanel
          look="notice"
          tone="wait"
          icon={stale.reason === "offline" ? "offline" : "warning"}
          title={stale.reason === "offline" ? tb("home.offlineTitle") : tb("receipt.failed")}
          when={stale.refreshedAt ?? undefined}
          retry={{ label: tb("receipt.retry"), onPress: stale.onRetry, testID: "receipt-stale-retry" }}
          testID="receipt-stale"
        />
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
    </>
  );
}

/** « Mon reçu ». */
export function ReceiptPage({
  onBack,
  view,
  stopped,
  stale,
  onReview,
  onHelp,
  onPayment,
  simulated,
}: ReceiptPageProps) {
  return (
    <Screen
      title={tb("receipt.pageTitle")}
      onBack={onBack}
      backLabel={tb("receipt.pageTitle")}
      dock={
        view?.review.kind === "form" ? (
          <Button label={tb("receipt.review.give")} onPress={onReview} testID="receipt-review-open" />
        ) : undefined
      }
      testID={view ? "receipt" : "receipt-waiting"}
    >
      <Read stopped={stopped} stale={stale} />
      {view ? (
        <>
          {simulated ? <Simulated /> : null}
          <ProductHead product={view.product} testID="receipt-product" />
          <PaidCard paid={view.paid} />
          {view.refunds.map(({ text, spoken, why }, index) => (
            <View key={`${String(index)}:${text}`}>
              <Txt variant="strong" accessibilityLabel={spoken} testID={`receipt-refund-${String(index)}`}>
                {text}
                <Room />
              </Txt>
              {why ? (
                <Txt variant="sub" testID={`receipt-refund-${String(index)}-why`}>
                  {why}
                  <Room />
                </Txt>
              ) : null}
            </View>
          ))}
          <Rows bare wideValues rows={view.rows} testID="receipt-rows" />
          {onPayment ? (
            <Link label={tb("plan.participation.payment")} chevron onPress={onPayment} testID="receipt-payment" />
          ) : null}
          {view.review.kind === "given" ? (
            <Link label={tb("receipt.review.see")} chevron onPress={onReview} testID="receipt-review-open" />
          ) : null}
          <Link label={tb("support.forPurchase")} chevron onPress={onHelp} testID="receipt-help" />
        </>
      ) : null}
    </Screen>
  );
}

/** « Mon avis »: the form, or the review given; one per purchase (spec §20). */
export function ReviewPage({ onBack, view, stopped, stale, form }: ReviewPageProps) {
  const complete = ASPECTS.every((aspect) => form.ratings[aspect] !== undefined);
  return (
    <Screen
      title={tb("receipt.review.pageTitle")}
      onBack={onBack}
      backLabel={tb("receipt.review.pageTitle")}
      dock={
        view?.review.kind === "form" ? (
          <Button
            label={tb("receipt.review.publish")}
            onPress={form.onPublish}
            busy={form.busy}
            busyLabel={tb("receipt.review.publishing")}
            // Held while the refused words stand (F13): changed, they can go, as another review.
            disabled={!complete || form.offline || form.textError !== null}
            testID="receipt-review-publish"
          />
        ) : undefined
      }
      testID={view ? `review-${view.review.kind}` : "review-waiting"}
    >
      <Read stopped={stopped} stale={stale} />
      {view ? (
        <View style={styles.about} testID="review-about">
          <Txt variant="strong">{view.product.title}</Txt>
          <Txt variant="sub">{view.shop}</Txt>
        </View>
      ) : null}
      {view?.review.kind === "form" ? <ReviewForm form={form} /> : null}
      {view?.review.kind === "given" ? <GivenReview given={view.review.given} /> : null}
      {view?.review.kind === "none" ? <Notice testID="receipt-review-none">{view.review.line}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  grow: { flex: 1 },
  keep: { flexShrink: 0 },
  // Part 5's `.review-form`: 16 points between its parts.
  form: { gap: 16 },
  aspect: { gap: 8 },
  about: { gap: 2 },
  // The aspect, on more lines when the text is large, and its score in words.
  named: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 12 },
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
  // The branch's response, on cream inside the review's card.
  response: {
    backgroundColor: color.cream,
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
