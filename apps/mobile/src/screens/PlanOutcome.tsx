// B21 · Le résultat d'un Plan d'offre, for a buyer who had a place in it (Stage 6, slice 6; ux §13; spec §12, §13;
// docs/plans/stage-6-app-outcome.md), from the same parts as the founder's mockups of 29 December 2026 (ADR-086):
// - It succeeded: its product, « Prix final », how many pieces made it, what theirs cost when they took several, what was
//   paid, what comes back and what is left to pay at the counter, 0 included (T39); then when to collect, and « Prix fixé
//   le … » with its real hour (D8).
// - It didn't, or was cancelled: that first, what comes back, then its product.
// A refund has its own state's words (T34, T41); « Suivre le remboursement » opens its payment. With none, whatever the
// page doesn't say of the money is one press away too. The words are src/plans/planWords.ts's.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { OutcomeView, PlanView } from "../plans/planWords.ts";
import { Button } from "../ui/Button.tsx";
import { Link } from "../ui/Link.tsx";
import { hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { Fact, MoneyRow, Moved, PagePrice, ProductRow, RowAmount, StateHead } from "./PlanParts.tsx";

export type OutcomeActions = { onPickup: (reservationId: string) => void; onPayment: (paymentId: string) => void };

type Props = OutcomeActions & { view: PlanView; outcome: OutcomeView };

/** The bar at the foot: the pickup once there's one to come, else the money. It never changes from one to the other
 * under a thumb. */
export function OutcomeDock({ outcome, onPickup, onPayment }: Omit<Props, "view">) {
  const { pickup, payment } = outcome;
  if (pickup) {
    const { id } = pickup;
    const soon = id === null ? tb("plan.participation.pickupSoon") : null;
    return (
      <>
        {soon ? (
          <Txt variant="sub" style={styles.waits} testID="plan-pickup-soon">
            {soon}
          </Txt>
        ) : null}
        <Button
          label={tb("plan.participation.pickup")}
          {...(soon ? { hint: soon } : {})}
          disabled={id === null}
          onPress={() => {
            if (id !== null) onPickup(id);
          }}
          testID="plan-pickup"
        />
      </>
    );
  }
  return payment ? (
    <Button
      label={payment.label}
      onPress={() => {
        onPayment(payment.id);
      }}
      testID="plan-payment"
    />
  ) : null;
}

export function Outcome({ view, outcome, onPayment }: Omit<Props, "onPickup">) {
  const { price, status } = view;
  const { pickup, payment } = outcome;
  const product = <ProductRow entry={view.entry} exact={view.exact} shop={view.shop} testID="plan-product" />;
  return (
    <>
      {!price && status ? (
        <StateHead icon={status.icon} title={status.title} line={status.body} testID="plan-status" />
      ) : null}
      {view.simulated ? <Simulated /> : null}
      {price ? (
        <>
          {product}
          <PagePrice price={price}>
            {outcome.reserved ? <Txt testID="plan-reserved">{outcome.reserved}</Txt> : null}
          </PagePrice>
        </>
      ) : null}
      {outcome.rows.length > 0 ? (
        <View style={styles.rows}>
          {outcome.rows.map(({ id, label, amount }) => (
            <MoneyRow key={id} label={label} spoken={amount.spoken} testID={`plan-${id}`}>
              <RowAmount amount={amount} />
            </MoneyRow>
          ))}
        </View>
      ) : null}
      {outcome.notes.map((note) => (
        <Txt key={note} testID="plan-note">
          {note}
        </Txt>
      ))}
      {price ? null : product}
      {pickup ? (
        <View style={styles.lines}>
          <Fact icon="box" said={pickup.said} testID="plan-when" />
          {view.fixed ? (
            <Txt variant="sub" accessibilityLabel={view.fixed.spoken} testID="plan-fixed">
              {view.fixed.text}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {view.moved ? <Moved moved={view.moved} /> : null}
      {pickup && payment ? (
        <Link
          label={payment.label}
          onPress={() => {
            onPayment(payment.id);
          }}
          testID="plan-payment"
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  lines: { gap: 6 },
  rows: { borderTopWidth: 1, borderTopColor: hairline.row },
  waits: { textAlign: "center" },
});
