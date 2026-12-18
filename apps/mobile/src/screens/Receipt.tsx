// B24 · Mon reçu (ux §15; spec §14, §20; T47, T49, T51; docs/plans/stage-2-app-receipt.md), as
// handoff 3's part 1 draws it:
// - F49 · Payé en boutique: « Achat vérifié », the heading, the product's head with its catalog photo
//   labelled, the forest card (« Payé au comptoir » and its amount, « Payé en ligne », « Frais » or
//   each fee by its label, « Reste à payer »), the receipt's rows with « Garantie », then « Comment
//   s’est passé ton achat ? »: each of the five aspects with one score from 1 to 5, « Ton
//   commentaire · facultatif », « Publier mon avis ».
// - F50 · Avis déjà donné: the same receipt, then « Ton avis est enregistré » with the review given.
// « Reste à payer » (ux §15's outstanding amount) follows F49's « Frais » in the card; « Obtenir de
// l’aide pour cet achat » waits for B30 (slice 10). Every word comes from
// src/requests/receiptWords.ts; this file only draws it.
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
import { Badge, Card, FailurePanel, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, font, hairline, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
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
  /** Why the last try didn't publish: no answer, too many tries, a refusal. */
  notice: string | null;
  busy: boolean;
  offline: boolean;
  onPublish: () => void;
};

export type ReceiptPageProps = {
  onBack: () => void;
  view: ReceiptView | null;
  stopped:
    { kind: "loading" } | { kind: "offline" } | { kind: "failed"; onRetry: () => void } | { kind: "gone" } | null;
  /** The receipt as last read, offline or after a failed read: when it was read (T49). */
  stale: { reason: "offline" | "failed"; refreshedAt: Said | null } | null;
  form: ReviewFormProps;
};

const SCORES = [1, 2, 3, 4, 5] as const;

/** The widest gap between the five scores that keeps each its 48 points (T51) on the screen's width:
 * 8 points where there's room, less on a 320-point screen inside the card. */
function useScoreGap(): number {
  const { width } = useWindowDimensions();
  // The page's padding (16 each side), the card's border and padding (17 each side).
  const room = width - 2 * 16 - 2 * 17;
  return Math.max(0, Math.min(8, Math.floor((room - 5 * touch) / 4)));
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
              <Txt variant="strong" tone={checked ? "cream" : "ink"} style={styles.scoreText}>
                {String(one)}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt variant="sub" testID={`receipt-chosen-${aspect}`}>
        {chosenLine(score)}
      </Txt>
    </View>
  );
}

function ReviewForm({ form }: { form: ReviewFormProps }) {
  const complete = ASPECTS.every((aspect) => form.ratings[aspect] !== undefined);
  return (
    <Card testID="receipt-review-form">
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
          disabled={form.busy}
        />
      ))}
      <TextField
        label={tb("receipt.review.commentLabel")}
        value={form.text}
        onChange={form.onText}
        placeholder={tb("receipt.review.commentPlaceholder")}
        multiline
        maxLength={500}
        autoCapitalize="sentences"
        editable={!form.busy}
        error={form.textError ?? undefined}
        attempt={form.attempt}
        testID="receipt-review-text"
      />
      {form.notice ? (
        <StatusCard icon="warning" title={form.notice} edge="warn" testID="receipt-review-notice" />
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
        disabled={!complete || form.offline}
        testID="receipt-review-publish"
      />
    </Card>
  );
}

function GivenCard({ given }: { given: GivenView }) {
  return (
    <Card testID="receipt-review-given">
      <Txt variant="section" accessibilityRole="header">
        {tb("receipt.review.savedTitle")}
      </Txt>
      <View style={styles.inner}>
        <View style={styles.badges}>
          <Badge label={tb("receipt.verified")} />
        </View>
        <Txt variant="sub" style={styles.semibold} accessibilityLabel={given.meta.spoken} testID="receipt-review-meta">
          {given.meta.text}
        </Txt>
        <Rows bare rows={given.rows} />
        {given.text ? <Txt testID="receipt-review-text-given">{given.text}</Txt> : null}
        {given.hidden ? <StatusCard icon="info" title={given.hidden} testID="receipt-review-hidden" /> : null}
        {given.response ? (
          <View style={styles.response} testID="receipt-review-response">
            <Txt variant="sub" style={styles.semibold} accessibilityLabel={given.response.title.spoken}>
              {given.response.title.text}
            </Txt>
            <Txt>{given.response.text}</Txt>
          </View>
        ) : null}
      </View>
      <Txt variant="sub">{tb("receipt.review.once")}</Txt>
    </Card>
  );
}

/** F49's forest card: what was paid at the counter, then online, the fees in it and what remains,
 * heard as one. */
function PaidCard({ paid }: { paid: PaidView }) {
  const stacked = useStacked();
  return (
    <View style={styles.paid} accessible accessibilityLabel={paid.spoken} testID="receipt-paid">
      <Txt tone="cream">{paid.label}</Txt>
      <Txt variant="amount" tone="cream" testID="receipt-paid-counter">
        {paid.amount}
      </Txt>
      {paid.rows.map((row, index) => (
        <View
          key={row.testID}
          style={[stacked ? styles.paidStacked : styles.paidRow, index > 0 && styles.paidRule]}
          testID={row.testID}
        >
          <Txt tone="cream" style={stacked ? undefined : styles.grow}>
            {row.label}
          </Txt>
          <Txt variant="strong" tone="cream">
            {row.value}
          </Txt>
        </View>
      ))}
    </View>
  );
}

/** B24 · Mon reçu. */
export function ReceiptPage({ onBack, view, stopped, stale, form }: ReceiptPageProps) {
  return (
    <Screen
      title={tb("receipt.pageTitle")}
      onBack={onBack}
      backLabel={tb("receipt.pageTitle")}
      testID={view ? `receipt-${view.review.kind}` : "receipt-waiting"}
    >
      {stale ? (
        <FailurePanel
          tone="wait"
          icon={stale.reason === "offline" ? "offline" : "warning"}
          title={stale.reason === "offline" ? tb("home.offlineTitle") : tb("receipt.failed")}
          when={stale.refreshedAt ?? undefined}
          testID="receipt-stale"
        >
          {tb("receipt.staleBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "loading" ? <Txt variant="sub">{tb("receipt.loading")}</Txt> : null}
      {stopped?.kind === "gone" ? <StatusCard icon="info" title={tb("receipt.gone")} testID="receipt-gone" /> : null}
      {stopped?.kind === "offline" ? (
        <FailurePanel tone="stopped" icon="offline" title={tb("receipt.failed")} testID="receipt-offline">
          {tb("receipt.failedBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tb("receipt.failed")}
          retry={{ label: tb("receipt.retry"), onPress: stopped.onRetry, testID: "receipt-failed-retry" }}
          testID="receipt-failed"
        >
          {tb("receipt.failedBody")}
        </FailurePanel>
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
          {view.review.kind === "none" ? (
            <StatusCard icon="info" title={view.review.line} testID="receipt-review-none" />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  semibold: { fontFamily: font.semibold },
  grow: { flex: 1 },
  aspect: { gap: 6, paddingTop: 8 },
  scores: { flexDirection: "row" },
  score: {
    flex: 1,
    minWidth: touch,
    minHeight: touch + 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
  },
  scoreOn: { backgroundColor: color.forest, borderColor: color.forest, borderWidth: 3 },
  scoreText: { textAlign: "center" },
  pressed: { opacity: 0.85 },
  inner: {
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
    gap: 8,
  },
  response: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 8, gap: 4 },
  paid: { backgroundColor: color.forest, borderRadius: radius.card, padding: 16, gap: 8 },
  paidRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 10 },
  paidStacked: { gap: 2, paddingTop: 10 },
  paidRule: { borderTopWidth: 1, borderTopColor: hairline.onForest },
});
