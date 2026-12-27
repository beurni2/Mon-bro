// A buyer's payments (Stage 4, slice 2; ux §13 to §15; docs/plans/stage-4-app-payments.md), as handoff 7's F01 to F07
// draw them, their differences in docs/design/handoff-7/check.md:
// - `PaymentsPage`, B28 / Mes paiements: one line each, the last first; the one Mon Bro is checking in bolder
//   letters; each opens its page, with the chevron such lines have (D3).
// - `PaymentPage`, « Suivi du paiement »: one page whatever became of it. Where the money is, how much, one sentence
//   at most (and, beside another refund, why this one goes back), the sums that are known (D9), then the product, the
//   shop and the payment's own facts, written one way (D4), with no line for what isn't known (D5). « Vérifier le
//   statut » is in the bar at the foot (D6); nothing here pays (T33). While the partner's page has something to do,
//   its button is under that sentence (B18; docs/plans/stage-6-app-pay.md).
// - `PaymentCard`, B04 / Paiement en attente: first on Accueil while a payment is being checked (T53; D2).
// « Simulation — aucun argent réel » is over every amount of the simulated partner's, and only over those (T44).
// Every word comes from src/payments/paymentWords.ts; the flow is src/payments/PaymentsFlow.tsx.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { PaymentCardView, PaymentLineView, PaymentRow, PaymentView } from "../payments/paymentWords.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Notice, Rows, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";

/** T44: over the simulated partner's amounts. */
export const Simulated = () => (
  <Txt variant="sub" testID="simulated">
    {tb("payments.simulated")}
  </Txt>
);

export type PaymentsPageProps = {
  onBack: () => void;
  /** Null until they're read, or when they can't be. */
  items: readonly PaymentLineView[] | null;
  /** Those being checked that the phone knows of, until the list is read (ux §26). */
  kept: readonly PaymentCardView[];
  /** One of them at least is the simulated partner's. */
  simulated: boolean;
  stopped: DayStopped | null;
  stale: DayStale | null;
  onOpen: (paymentId: string) => void;
};

/** B28 · Mes paiements. */
export function PaymentsPage({ onBack, items, kept, simulated, stopped, stale, onOpen }: PaymentsPageProps) {
  return (
    <Screen
      title={tb("payments.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      testID={items ? "payments" : "payments-waiting"}
    >
      {stale ? <Stale stale={stale} failed={tb("payments.failed")} body={null} /> : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("payments.loading")} failed={tb("payments.failed")} /> : null}
      {simulated ? <Simulated /> : null}
      {kept.length > 0 ? (
        <View>
          {kept.map((one) => (
            <RowLink
              key={one.id}
              title={tb("payments.states.checking")}
              line={one.line.text}
              spoken={[tb("payments.states.checking"), one.line.spoken].join(". ")}
              onPress={() => {
                onOpen(one.id);
              }}
              testID={`payment-kept-${one.id}`}
            />
          ))}
        </View>
      ) : null}
      {items?.length === 0 ? <Txt testID="payments-empty">{tb("payments.empty")}</Txt> : null}
      {items && items.length > 0 ? (
        <View>
          {items.map((one) => (
            <RowLink
              key={one.id}
              title={one.title}
              detail={one.detail}
              line={one.shop}
              spoken={[one.title, one.detail, one.shop, one.paid.spoken, one.state.spoken].filter(Boolean).join(". ")}
              onPress={() => {
                onOpen(one.id);
              }}
              testID={`payment-${one.id}`}
            >
              <Txt variant="sub" tone="ink">
                {one.paid.text}
              </Txt>
              <Txt variant={one.stands ? "strong" : "sub"}>
                {one.state.text}
                <Room />
              </Txt>
            </RowLink>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

export type PaymentPageProps = {
  onBack: () => void;
  /** Null until it's read, or when it can't be. */
  view: PaymentView | null;
  /** What the phone keeps of it, until it's read (ux §26). */
  kept: { simulated: boolean; reference: PaymentRow } | null;
  /** « Suivre mon dossier » while a case about it stands, « Obtenir de l’aide » otherwise. `onShop`: beside that
   * case, a problem with the shop may still be reported (FQ130). */
  help: { follows: boolean; onPress: () => void; onShop: (() => void) | null } | null;
  /** Not this buyer's, or not there: said alike (T7). */
  gone: boolean;
  stopped: DayStopped | null;
  stale: DayStale | null;
  /** « Vérifier le statut », while its outcome isn't known. */
  check: {
    onPress: () => void;
    busy: boolean;
    offline: boolean;
    /** What came of the last press: over the button, always in view. */
    said: string | null;
  } | null;
  /** The partner's page (B18). `opening`: it's on its way, for a payment just started; `busy`: for a press. */
  partner:
    { opening: true } | { opening: false; onOpen: () => void; busy: boolean; failed: boolean; offline: boolean } | null;
  /** « Voir le plan », of the Plan d'offre it was made for. */
  onPlan: (() => void) | null;
};

function Kept({ kept, stopped }: { kept: NonNullable<PaymentPageProps["kept"]>; stopped: DayStopped }) {
  const offline = stopped.kind === "offline";
  if (stopped.kind === "loading")
    return (
      <>
        {kept.simulated ? <Simulated /> : null}
        <Stopped stopped={stopped} loading={tb("payments.loadingOne")} />
        <Txt testID="payment-kept">{tb("payments.once")}</Txt>
        <Rows bare rows={[kept.reference]} />
      </>
    );
  return (
    <>
      {kept.simulated ? <Simulated /> : null}
      <FailurePanel
        look="notice"
        tone="stopped"
        icon={offline ? "offline" : "warning"}
        title={tb(offline ? "payments.offline" : "payments.failedOne")}
        {...("onRetry" in stopped
          ? { retry: { label: tb("receipt.retry"), onPress: stopped.onRetry, testID: "payment-kept-retry" } }
          : {})}
        testID="payment-kept"
      >
        {tb("payments.once")}
      </FailurePanel>
      <Rows bare rows={[kept.reference]} />
    </>
  );
}

function Partner({ partner }: { partner: NonNullable<PaymentPageProps["partner"]> }) {
  if (partner.opening) return <Txt testID="payment-opening">{tb("payments.opening")}</Txt>;
  return (
    <>
      <Button
        kind="secondary"
        label={tb("payments.open")}
        onPress={partner.onOpen}
        busy={partner.busy}
        busyLabel={tb("payments.opening")}
        disabled={partner.offline}
        testID="payment-open"
      />
      {partner.failed ? <Txt testID="payment-not-opened">{tb("payments.notOpened")}</Txt> : null}
    </>
  );
}

function Body({ view, partner }: { view: PaymentView; partner: PaymentPageProps["partner"] }) {
  // « Remboursement », at the title's size and 200 % text, is wider than a phone.
  const large = useStacked();
  const reason = view.reason ? (
    <Txt variant="strong" testID="payment-reason">
      {view.reason}
      <Room />
    </Txt>
  ) : null;
  return (
    <>
      {view.simulated ? <Simulated /> : null}
      <View style={styles.head}>
        <View style={large ? styles.stacked : styles.title}>
          {view.icon ? <Icon name={view.icon} color={color.forest} /> : null}
          <Txt variant={large ? "section" : "title"} style={large ? null : styles.words} testID="payment-title">
            {view.title}
          </Txt>
        </View>
        <Txt
          variant={view.when ? (large ? "section" : "title") : "amount"}
          accessibilityRole="text"
          accessibilityLabel={view.amount.spoken}
          testID="payment-amount"
        >
          {view.amount.text}
          <Room />
        </Txt>
        {view.when ? (
          <Txt variant="sub" accessibilityLabel={view.when.spoken} testID="payment-when">
            {view.when.text}
          </Txt>
        ) : null}
        {view.reasonFirst ? reason : null}
        {partner?.opening ? null : view.body ? <Txt testID="payment-body">{view.body}</Txt> : null}
        {partner ? <Partner partner={partner} /> : null}
      </View>
      {view.sums.length > 0 ? <Rows bare plain rows={view.sums} testID="payment-sums" /> : null}
      {view.reasonFirst ? null : reason}
      <View style={styles.about} testID="payment-about">
        <Txt variant="strong">
          {view.product}
          <Room />
        </Txt>
        {view.detail === "" ? null : <Txt variant="sub">{view.detail}</Txt>}
        <Txt variant="sub">{view.shop}</Txt>
        {view.kind ? <Txt testID="payment-kind">{view.kind}</Txt> : null}
        <Txt variant="sub" accessibilityLabel={view.startedAt.spoken} testID="payment-started">
          {view.startedAt.text}
        </Txt>
        <Rows bare plain rows={view.facts} testID="payment-facts" />
      </View>
    </>
  );
}

/** B28 · « Suivi du paiement ». */
export function PaymentPage({
  onBack,
  view,
  kept,
  help,
  gone,
  stopped,
  stale,
  check,
  partner,
  onPlan,
}: PaymentPageProps) {
  // One filled button: the case takes its place once there's nothing to check (F07).
  const helpDocked = help !== null && help.follows && check === null;
  const helpLabel = tb(help?.follows ? "support.follow" : "payments.help");
  return (
    <Screen
      title={tb("payments.pageTitle")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      dock={
        check ? (
          <>
            {check.offline || check.said ? (
              <Txt variant="sub" testID="payment-check-said">
                {check.offline ? tb("payments.offline") : check.said}
              </Txt>
            ) : null}
            <Button
              label={tb("payments.check")}
              onPress={check.onPress}
              busy={check.busy}
              busyLabel={tb("payments.checking")}
              disabled={check.offline}
              testID="payment-check"
            />
          </>
        ) : helpDocked ? (
          <Button label={helpLabel} onPress={help.onPress} testID="payment-help" />
        ) : undefined
      }
      testID={view ? "payment" : "payment-waiting"}
    >
      {stale ? <Stale stale={stale} failed={tb("payments.failedOne")} body={null} /> : null}
      {gone ? <Notice testID="payment-gone">{tb("payments.gone")}</Notice> : null}
      {kept && stopped ? (
        <Kept kept={kept} stopped={stopped} />
      ) : stopped ? (
        <Stopped stopped={stopped} loading={tb("payments.loadingOne")} failed={tb("payments.failedOne")} />
      ) : null}
      {view ? <Body view={view} partner={partner} /> : null}
      {view && onPlan ? <Link label={tb("payments.plan")} onPress={onPlan} testID="payment-plan" /> : null}
      {help && !helpDocked ? <Link label={helpLabel} onPress={help.onPress} testID="payment-help" /> : null}
      {help?.onShop ? <Link label={tb("payments.withShop")} onPress={help.onShop} testID="payment-shop" /> : null}
    </Screen>
  );
}

export type PaymentCardProps = {
  card: PaymentCardView;
  /** Others are being checked too. */
  onAll: (() => void) | null;
  onOpen: (paymentId: string) => void;
};

/** B04 / Paiement en attente. */
export function PaymentCard({ card, onAll, onOpen }: PaymentCardProps) {
  return (
    <View style={styles.home} testID="home-payment">
      {card.simulated ? <Simulated /> : null}
      <Card>
        <Txt variant="section">{tb("payments.states.checking")}</Txt>
        <Txt variant="strong" accessibilityLabel={card.line.spoken}>
          {card.line.text}
          <Room />
        </Txt>
        <Txt variant="sub">{tb("payments.once")}</Txt>
        <Link
          label={tb("payments.follow")}
          chevron
          onPress={() => {
            onOpen(card.id);
          }}
          testID="home-payment-open"
        />
        {onAll ? <Link label={tb("payments.all")} chevron onPress={onAll} testID="home-payment-all" /> : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: 8 },
  title: { flexDirection: "row", alignItems: "center", gap: 10 },
  stacked: { gap: 4 },
  words: { flex: 1 },
  // The payment's own facts, under the thin line that closes the sums (F03 to F07).
  about: { gap: 4, borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12 },
  home: { gap: 8 },
});
