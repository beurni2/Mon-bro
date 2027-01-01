// The counter, Espace Pro's Ventes (ux §16; spec §14, §18; docs/plans/stage-2-app-counter.md, part 8b),
// as handoff 3's part 2 and handoff 0 draw it:
// - M17 (F21, F33, F34, F37; ADR-108): the product, the amount to collect on forest with what was paid
//   online, the code the buyer presents (one field, the digits shown as typed), the shop's receipt number
//   when money is due, the acknowledgement unticked, the branch and « Confirmer la remise » in the dock. A refused
//   code: the field marked and « Code non reconnu. Vérifiez les six chiffres et réessayez. », the same
//   for a wrong branch (T25).
// - F35: the recorded receipt; after an attempt that found it, « Aucune nouvelle remise effectuée ».
// - F36: « Remise non confirmée », the last try, the order as last read, « Confirmer la remise » held
//   and « Vérifier la vente » in the dock.
// - Remise suspendue and Réservation introuvable (built from components).
// Ventes itself, where they're opened from, is src/screens/ShopReservations.tsx.
// Every word comes from src/pro/counterWords.ts or the strings; this file only draws it.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { CannotView, HandoverView, OrderView, OverView, ReceiptView, Said } from "../pro/counterWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline } from "./Register.tsx";
import { SaleCards, type SaleCardView } from "./SaleCard.tsx";
import { AmountRow } from "./ShopReservations.tsx";

export type HandoverFormProps = {
  header: ReactNode;
  view: HandoverView;
  code: string;
  onCode: (typed: string) => void;
  /** The code refused: F33's words, the same for every cause (T25). */
  codeError?: string | null | undefined;
  receipt: string;
  onReceipt: (typed: string) => void;
  receiptError?: string | null | undefined;
  acked: boolean;
  onAck: () => void;
  /** Why the last try didn't hand over, besides the code: a changed amount, the shelf, too many tries. */
  notice?: string | null | undefined;
  /** Too many tries, until the server's wait ends (F43): no code can be typed. */
  waiting: boolean;
  busy: boolean;
  /** Six digits, the receipt number when due, the tick, online, no wait: « Confirmer la remise » works. */
  ready: boolean;
  offline: boolean;
  onConfirm: () => void;
  place: string;
  /** « Je ne peux pas fournir ce produit » (F12), for whoever may say so of a plan's; null otherwise. */
  onCannot?: (() => void) | null | undefined;
};

/** Quiet, after everything else: it ends the sale. */
const Cannot = ({ onCannot }: { onCannot?: (() => void) | null | undefined }) =>
  onCannot ? <Link label={tp("counter.cannot.open")} chevron onPress={onCannot} testID="handover-cannot" /> : null;

/** What's still to do before « Confirmer la remise », and nothing else; a code refused is said at its field (T25). */
function waitsOf({ view, code, codeError, receipt, acked }: HandoverFormProps): string | null {
  const noCode = code.length < 6 && !codeError;
  const noReceipt = view.needsReceipt && receipt.trim() === "";
  const what = noCode ? (noReceipt ? "both" : "code") : noReceipt ? "receipt" : null;
  if (what === null) return acked ? null : tp("counter.handover.waits.tick");
  return tp(`counter.handover.waits.${acked ? "only" : "then"}`, { what: tp(`counter.handover.waits.${what}`) });
}

/** M17 / Acquittement (F21, F37), Code invalide (F33), Mauvaise boutique (F34); handoff 4's part 6,
 * Remise impossible (F41) and Trop d'essais (F43). */
export function HandoverForm(props: HandoverFormProps) {
  const view = props.view;
  // What the button waits for, over it: the fields and the box can be under the bar.
  const waits = props.ready || props.busy || props.waiting || props.offline ? null : waitsOf(props);
  return (
    <Screen
      testID="handover"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          {waits ? (
            <Txt variant="sub" style={styles.waits} testID="handover-waits">
              {waits}
            </Txt>
          ) : null}
          <Button
            label={tp("counter.handover.confirm")}
            {...(waits ? { hint: waits } : {})}
            onPress={props.onConfirm}
            disabled={!props.ready || props.busy}
            busy={props.busy}
            busyLabel={tp("counter.handover.sending")}
            testID="handover-confirm"
          />
        </Dock>
      }
    >
      <Card testID="handover-product">
        <Txt variant="section" accessibilityRole="header" testID="handover-title">
          {view.title}
        </Txt>
        <Txt variant="sub" accessibilityLabel={view.line.spoken} testID="handover-line">
          {view.line.text}
        </Txt>
      </Card>
      {view.simulated ? <Simulated /> : null}
      <View
        style={styles.due}
        accessible
        accessibilityLabel={view.paid ? `${view.due.spoken}. ${view.paid.spoken}` : view.due.spoken}
        testID="handover-due"
      >
        <Txt variant="fine" tone="cream">
          {view.due.label}
        </Txt>
        <Txt variant="amount" tone="cream" testID="handover-due-amount">
          {view.due.text}
        </Txt>
        {view.paid ? (
          <Txt variant="fine" tone="cream" testID="handover-paid">
            {view.paid.text}
          </Txt>
        ) : null}
      </View>
      {view.late ? <Notice testID="handover-late">{view.late}</Notice> : null}
      {props.notice ? <StatusCard icon="warning" title={props.notice} edge="warn" testID="handover-notice" /> : null}
      <TextField
        label={tp("counter.handover.codeLabel")}
        value={props.code}
        onChange={props.onCode}
        error={props.codeError ?? undefined}
        keyboardType="number-pad"
        autoComplete="off"
        textContentType="none"
        editable={!props.busy && !props.waiting}
        testID="handover-code"
      />
      {view.needsReceipt ? (
        <TextField
          label={tp("counter.handover.receiptLabel")}
          value={props.receipt}
          onChange={props.onReceipt}
          error={props.receiptError ?? undefined}
          maxLength={40}
          autoCapitalize="characters"
          autoComplete="off"
          editable={!props.busy}
          testID="handover-receipt"
        />
      ) : null}
      <CheckRow
        label={view.ack.text}
        spoken={view.ack.spoken}
        checked={props.acked}
        onPress={props.onAck}
        disabled={props.busy}
        testID="handover-ack"
      />
      <Offline offline={props.offline} />
      <Cannot onCannot={props.onCannot} />
    </Screen>
  );
}

export type HandoverReceiptProps = {
  header: ReactNode;
  /** Just handed over (« Remise confirmée ») or found handed over (« Cette remise est déjà
   * enregistrée. »). */
  done: boolean;
  receipt: ReceiptView;
  /** An attempt met it handed over: « Aucune nouvelle remise effectuée ». */
  met: boolean;
  onBack: () => void;
  backLabel?: string | undefined;
};

/** M17 / Déjà remis (F35), and the handover's own receipt (built from it). */
export function HandoverReceipt(props: HandoverReceiptProps) {
  const receipt = props.receipt;
  return (
    <Screen
      testID="handover-receipt"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={props.backLabel ?? tp("counter.back")} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header" testID="handover-receipt-title">
        {props.done ? tp("counter.receipt.done") : tp("counter.receipt.already")}
      </Txt>
      {receipt.simulated ? <Simulated /> : null}
      <Card testID="handover-receipt-card">
        <View style={styles.badges}>
          <Badge label={tp("counter.receipt.badge")} />
        </View>
        <Txt variant="section" accessibilityLabel={receipt.title.spoken} testID="handover-receipt-number">
          {receipt.title.text}
        </Txt>
        <Txt>{receipt.line}</Txt>
        <Rows bare rows={receipt.rows} />
      </Card>
      {props.met ? (
        <StatusCard icon="check" title={tp("counter.receipt.noneNew")} edge="confirmed" testID="handover-receipt-met">
          <Txt>{tp("counter.receipt.noneNewBody")}</Txt>
          <Txt variant="sub" accessibilityLabel={receipt.meta.spoken}>
            {receipt.meta.text}
          </Txt>
        </StatusCard>
      ) : null}
    </Screen>
  );
}

/** F36's order card, and Remise suspendue's: the order as last read. */
function OrderCard({ order }: { order: OrderView }) {
  return (
    <Card testID="handover-order">
      <Txt variant="section" accessibilityLabel={order.reference.spoken}>
        {order.reference.text}
      </Txt>
      <Txt>{order.line}</Txt>
      <View accessible accessibilityLabel={order.due.spoken}>
        <AmountRow label={order.due.label} amount={order.due.text} testID="handover-order-due" />
      </View>
      <View style={styles.rule} accessible accessibilityLabel={order.paidOnline.spoken}>
        <AmountRow label={order.paidOnline.label} amount={order.paidOnline.text} testID="handover-order-online" />
      </View>
      {order.final ? (
        <View style={styles.rule} accessible accessibilityLabel={order.final.spoken}>
          <AmountRow label={order.final.label} amount={order.final.text} testID="handover-order-final" />
        </View>
      ) : null}
    </Card>
  );
}

export type HandoverUnconfirmedProps = {
  header: ReactNode;
  order: OrderView;
  last: Said;
  checking: boolean;
  offline: boolean;
  onCheck: () => void;
  place: string;
};

/** M17 / Remise non confirmée (F36). */
export function HandoverUnconfirmed(props: HandoverUnconfirmedProps) {
  return (
    <Screen
      testID="handover-unconfirmed"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("counter.unconfirmed.check")}
            onPress={props.onCheck}
            busy={props.checking}
            busyLabel={tp("counter.unconfirmed.checking")}
            disabled={props.checking}
            testID="handover-check"
          />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.unconfirmed.title")}
      </Txt>
      {props.order.simulated ? <Simulated /> : null}
      <FailurePanel
        tone="stopped"
        icon="clock"
        title={tp("counter.unconfirmed.lead")}
        when={props.last}
        testID="handover-unconfirmed-panel"
      >
        {props.offline ? tp("stopped.offlineBody") : tp("counter.unconfirmed.body")}
      </FailurePanel>
      <OrderCard order={props.order} />
      <Button kind="secondary" label={tp("counter.handover.confirm")} disabled testID="handover-confirm-held" />
    </Screen>
  );
}

/** M17 / Remise suspendue: a case holds it; nothing to confirm until it's decided (spec §17). */
export function HandoverSuspended(props: {
  header: ReactNode;
  order: OrderView;
  onBack: () => void;
  backLabel?: string | undefined;
  onCannot?: (() => void) | null | undefined;
}) {
  return (
    <Screen
      testID="handover-suspended"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={props.backLabel ?? tp("counter.back")} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.suspended.title")}
      </Txt>
      {props.order.simulated ? <Simulated /> : null}
      <StatusCard icon="warning" title={tp("counter.badges.held")} edge="warn" testID="handover-suspended-panel">
        <Txt>{tp("reservations.held")}</Txt>
      </StatusCard>
      <OrderCard order={props.order} />
      <Cannot onCannot={props.onCannot} />
    </Screen>
  );
}

/** One a plan made, for whoever publishes plans and doesn't hold the counter: to read, never to hand over (T20). */
export function HandoverToRead(props: {
  header: ReactNode;
  order: OrderView;
  late: string | null;
  onCannot: (() => void) | null;
  onBack: () => void;
  backLabel: string;
}) {
  return (
    <Screen
      testID="handover-to-read"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={props.backLabel} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.order.title")}
      </Txt>
      {props.order.simulated ? <Simulated /> : null}
      <OrderCard order={props.order} />
      {props.late ? <Notice testID="handover-late">{props.late}</Notice> : null}
      <Cannot onCannot={props.onCannot} />
    </Screen>
  );
}

/** A plan's sale that's over with nothing handed over (F12, F10): why, as far as this person may read it. */
export function HandoverOver(props: {
  header: ReactNode;
  over: OverView;
  /** The product's stock, to correct when its piece is broken or lost. */
  onStock: (() => void) | null;
  onBack: () => void;
  backLabel: string;
}) {
  return (
    <Screen
      testID="handover-over"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={props.backLabel} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.over.title")}
      </Txt>
      {props.over.simulated ? <Simulated /> : null}
      <Card testID="handover-over-card">
        <Txt variant="section" accessibilityLabel={props.over.reference.spoken}>
          {props.over.reference.text}
        </Txt>
        <Txt>{props.over.line}</Txt>
      </Card>
      <Txt accessibilityLabel={props.over.why.spoken} testID="handover-over-why">
        {props.over.why.text}
      </Txt>
      {props.onStock ? (
        <>
          <Txt variant="sub">{tp("counter.cannot.stock")}</Txt>
          <Link
            label={tp("reservations.released.movement")}
            chevron
            onPress={props.onStock}
            testID="handover-over-stock"
          />
        </>
      ) : null}
    </Screen>
  );
}

export type CannotSupplyProps = {
  header: ReactNode;
  view: CannotView;
  reason: string;
  onReason: (typed: string) => void;
  /** The most it may hold. */
  most: number;
  notice: string | null;
  busy: boolean;
  offline: boolean;
  onConfirm: () => void;
  onKeep: () => void;
  place: string;
};

/** « Je ne peux pas fournir ce produit » (F12): what goes back, then why, then the press. */
export function CannotSupply(props: CannotSupplyProps) {
  return (
    <Screen
      testID="cannot-supply"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("counter.cannot.confirm")}
            onPress={props.onConfirm}
            disabled={props.busy || props.offline || props.reason.trim() === ""}
            busy={props.busy}
            busyLabel={tp("counter.cannot.sending")}
            testID="cannot-confirm"
          />
          <Button
            kind="secondary"
            label={tp("counter.cannot.keep")}
            onPress={props.onKeep}
            disabled={props.busy}
            testID="cannot-keep"
          />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.cannot.title")}
      </Txt>
      {props.view.simulated ? <Simulated /> : null}
      <Card testID="cannot-order">
        <Txt variant="section" accessibilityLabel={props.view.reference.spoken}>
          {props.view.reference.text}
        </Txt>
        <Txt>{props.view.line}</Txt>
      </Card>
      <Txt accessibilityLabel={props.view.back.spoken} testID="cannot-back">
        {props.view.back.text}
      </Txt>
      <TextField
        label={tp("counter.cannot.reason")}
        value={props.reason}
        onChange={props.onReason}
        hint={tp("counter.cannot.reasonHint")}
        maxLength={props.most}
        autoCapitalize="sentences"
        multiline
        editable={!props.busy}
        testID="cannot-reason"
      />
      {props.notice ? <StatusCard icon="warning" title={props.notice} edge="warn" testID="cannot-notice" /> : null}
      {props.offline ? (
        <Txt variant="sub" testID="cannot-offline">
          {tp("stopped.offlineReason")}
        </Txt>
      ) : null}
    </Screen>
  );
}

export type PlanSalesListProps = {
  header: ReactNode;
  cards: readonly SaleCardView[];
  stale: ProStale | null;
  onOpen: (card: SaleCardView) => void;
  onBack: () => void;
};

/** What's left to hand over of one plan (M15's « Voir les réservations à remettre »). */
export function PlanSalesList(props: PlanSalesListProps) {
  return (
    <Screen
      testID="plan-sales"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button kind="secondary" label={tp("counter.ofPlan.back")} onPress={props.onBack} testID="plan-sales-back" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.ofPlan.title")}
      </Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="plan-sales" /> : null}
      {props.cards.length === 0 ? (
        <Txt variant="sub" testID="plan-sales-none">
          {tp("sales.none.ready")}
        </Txt>
      ) : null}
      <SaleCards cards={props.cards} onOpen={props.onOpen} />
    </Screen>
  );
}

/** Another branch's purchase, or one that isn't there (T7): said the same (F44). */
export function HandoverMissing(props: { header: ReactNode; onBack: () => void; backLabel?: string | undefined }) {
  return (
    <Screen
      testID="handover-missing"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={props.backLabel ?? tp("counter.back")} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.missing.title")}
      </Txt>
      <Txt>{tp("counter.missing.body")}</Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start", marginBottom: 4 },
  rule: { borderTopWidth: 1, borderTopColor: hairline.row },
  due: { backgroundColor: color.forest, borderRadius: radius.card, padding: 16, gap: 4 },
  waits: { textAlign: "center" },
});
