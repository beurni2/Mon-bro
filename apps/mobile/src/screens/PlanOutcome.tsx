// B21 · Le résultat d'un Plan d'offre, for a buyer who had a place in it (Stage 6, slice 6; ux §13; spec §12, §13;
// docs/plans/stage-6-app-outcome.md), as handoff 8's F08 to F10 draw it, its differences in
// docs/design/handoff-8/check.md:
// - It succeeded: « Prix final », how many buyers made it, what was paid, what comes back and what is left to pay at the
//   counter, 0 included (T39); then the shop, when to collect, and « Prix fixé le … » with its real hour (D8).
// - It didn't, or was cancelled: that, and what comes back.
// A refund has its own state's words (T34, T41); « Suivre le remboursement » opens its payment. With none, whatever the
// page doesn't say of the money is one press away too. The words are src/plans/planWords.ts's.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { OutcomeView, PlanView } from "../plans/planWords.ts";
import { Button } from "../ui/Button.tsx";
import { Rows } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { hairline } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";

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
  return (
    <>
      {view.simulated ? <Simulated /> : null}
      <View style={styles.lines}>
        <Txt variant="section" accessibilityRole="header">
          {view.entry.title}
          <Room />
        </Txt>
        {view.exact ? <Txt variant="sub">{view.exact}</Txt> : null}
        {price ? null : <Txt variant="sub">{view.shop}</Txt>}
      </View>
      {price ? (
        <View style={styles.lines}>
          <View accessible accessibilityLabel={`${price.label}, ${price.amount.spoken}`} testID="plan-price">
            <Txt variant="strong">{price.label}</Txt>
            <Txt variant="amount">
              {price.amount.text}
              <Room />
            </Txt>
          </View>
          {outcome.buyers ? (
            <Txt variant="sub" testID="plan-buyers">
              {outcome.buyers}
            </Txt>
          ) : null}
        </View>
      ) : status ? (
        <View style={styles.lines} testID="plan-status">
          <Txt variant="section" accessibilityRole="header">
            {status.title}
            <Room />
          </Txt>
          {status.body ? <Txt>{status.body}</Txt> : null}
        </View>
      ) : null}
      {outcome.rows.length > 0 ? (
        <Rows
          bare
          plain
          rows={outcome.rows.map(({ id, label, amount }) => ({
            label,
            value: amount.text,
            spoken: amount.spoken,
            testID: `plan-${id}`,
          }))}
        />
      ) : null}
      {outcome.notes.map((note) => (
        <Txt key={note} testID="plan-note">
          {note}
        </Txt>
      ))}
      {pickup ? (
        <View style={[styles.lines, styles.shop]}>
          <Txt variant="strong">{view.shop}</Txt>
          <Txt accessibilityLabel={pickup.said.spoken} testID="plan-when">
            {pickup.said.text}
          </Txt>
          {view.fixed ? (
            <Txt variant="sub" accessibilityLabel={view.fixed.spoken} testID="plan-fixed">
              {view.fixed.text}
            </Txt>
          ) : null}
        </View>
      ) : null}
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
  lines: { gap: 4 },
  waits: { textAlign: "center" },
  shop: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 16 },
});
