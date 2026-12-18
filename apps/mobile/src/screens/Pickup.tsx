// B23 · Mon retrait (ux §15; spec §14; T1, T13, T49, T51; FQ50; docs/plans/stage-2-app-pickup.md,
// part 8a), as handoff 3's part 1 draws it:
// - F44 · Prêt à retirer: the time now, « Prêt à retirer », « Ton achat est prêt » and the product in
//   one line, « À payer au retrait », the branch's card, the deadline, then « Ton code de retrait »:
//   the check of the product and the amount, « Afficher mon code » held until it's ticked (D1), and
//   once chosen the six digits with their validity and what to do at the counter; « Obtenir un
//   nouveau code » (built from components). F44's « Voir la boutique » waits for B31 (slice 9) and
//   « Signaler un problème » for B30 (slice 10).
// - F45 · Expiré, F46 · Déjà remis, F47 · Contesté: the product's head with its catalog photo
//   labelled, the state's card, « Afficher mon code » held, « Voir ma réservation » in the dock; F46's
//   « Voir mon reçu » opens B24 (slice 8c); F47's « Suivre mon dossier » is B30's (slice 10).
// - F48 · Hors connexion: « Hors connexion » with the time of the last refresh, the reservation as
//   last read, « Code de retrait masqué », « Réessayer » in the dock.
// Every word comes from src/requests/pickupWords.ts; this file only draws it.
import type { ComponentRef, Ref } from "react";
import { StyleSheet, View, type Pressable } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { PickupProduct, PickupView } from "../requests/pickupWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { EntryPhoto } from "./Find.tsx";
import { DateLine } from "./Publish.tsx";
import { Deadline, PayCard, PickupCard } from "./Reservation.tsx";

/** The code as B23 shows it, once read: the digits, how a screen reader says them, its validity. */
export type ShownCode = { digits: string; spoken: string; valid: Said };

/** The code's card (F44): the check, « Afficher mon code », the code, and a new one on request. */
export type CodeProps = {
  checked: boolean;
  onCheck: () => void;
  /** Chosen once ticked: the code is read then, never before. */
  onShow: () => void;
  /** Read and shown; null before « Afficher mon code », while it's read, or if it couldn't be. */
  shown: ShownCode | null;
  loading: boolean;
  /** The read failed with nothing shown: why (the wait after too many reads, or the connection) and
   * « Réessayer ». */
  failed: { body: string; retry: () => void } | null;
  /** No connection and no code read yet: « Afficher mon code » held. */
  offline: boolean;
  reissue: {
    asking: boolean;
    busy: boolean;
    notice: string | null;
    onAsk: () => void;
    onConfirm: () => void;
    onKeep: () => void;
  };
};

type PageProps = {
  onBack: () => void;
  view: PickupView | null;
  stopped:
    { kind: "loading" } | { kind: "offline" } | { kind: "failed"; onRetry: () => void } | { kind: "gone" } | null;
  /** F48's notice, with the server's time of the answer shown (null if unknown): offline, or online
   * with the reservation's read failed (the copy kept is shown, labelled, T52). */
  stale: { reason: "offline" | "failed"; refreshedAt: Said | null } | null;
  code: CodeProps;
  /** « Obtenir un nouveau code », for the reader's focus to come back to it when the question closes. */
  openerRef?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
  onReservation: () => void;
  /** F46's « Voir mon reçu »: B24. */
  onReceipt: () => void;
  onRetry: () => void;
};

/** The product's head (F46, F49): its title, the branch, the condition with the quantity, and its
 * catalog photo labelled (T71). */
export function ProductHead({ product }: { product: PickupProduct }) {
  const stacked = useStacked();
  return (
    <View style={stacked ? styles.stack : styles.headRow} testID="pickup-product">
      <View style={[styles.stack, !stacked && styles.grow]}>
        <Txt variant="section">{product.title}</Txt>
        {product.lines.map((line, index) => (
          <Txt key={index} variant="sub" style={index === 1 ? styles.semibold : undefined}>
            {line}
          </Txt>
        ))}
      </View>
      <EntryPhoto entry={product.photo} size={stacked ? "wide" : "small"} />
    </View>
  );
}

/** F44's card: the check, then « Afficher mon code », or the code once chosen. */
function CodeCard({ view, code, openerRef }: { view: PickupView; code: CodeProps; openerRef: PageProps["openerRef"] }) {
  const { shown, reissue } = code;
  return (
    <Card testID="pickup-code-card">
      <Txt variant="section" accessibilityRole="header">
        {tb("pickup.codeTitle")}
      </Txt>
      <Txt>{tb("pickup.codeLead")}</Txt>
      {view.check ? (
        <CheckRow
          label={view.check.text}
          spoken={view.check.spoken}
          checked={code.checked}
          onPress={code.onCheck}
          testID="pickup-check"
        />
      ) : null}
      {shown && code.checked ? (
        <View style={styles.stack} testID="pickup-code">
          <Txt variant="fine">{tb("pickup.checked")}</Txt>
          <Txt
            variant="amount"
            tone="forest"
            style={styles.digits}
            accessibilityLabel={shown.spoken}
            testID="pickup-digits"
          >
            {shown.digits}
          </Txt>
          <Txt variant="sub" accessibilityLabel={shown.valid.spoken} testID="pickup-valid">
            {shown.valid.text}
          </Txt>
          <Txt>{tb("pickup.howTo")}</Txt>
          <Txt variant="sub">{tb("pickup.keep")}</Txt>
        </View>
      ) : (
        <>
          {code.loading ? <Txt variant="sub">{tb("pickup.codeLoading")}</Txt> : null}
          {code.failed ? (
            <FailurePanel
              tone="stopped"
              icon="warning"
              title={tb("pickup.codeFailed")}
              retry={{ label: tb("pickup.retry"), onPress: code.failed.retry, testID: "pickup-code-retry" }}
              testID="pickup-code-failed"
            >
              {code.failed.body}
            </FailurePanel>
          ) : null}
          {!code.loading && !code.failed ? (
            <Button
              kind="secondary"
              label={tb("pickup.show")}
              onPress={code.onShow}
              disabled={!code.checked || code.offline}
              testID="pickup-show"
            />
          ) : null}
        </>
      )}
      {reissue.notice ? <StatusCard icon="info" title={reissue.notice} testID="pickup-reissue-notice" /> : null}
      {shown && code.checked && !reissue.asking ? (
        <Button
          kind="text"
          label={tb("pickup.reissue")}
          onPress={reissue.onAsk}
          disabled={code.offline || reissue.busy}
          ref={openerRef}
          testID="pickup-reissue"
        />
      ) : null}
      {code.checked && reissue.asking ? (
        <StatusCard icon="warning" title={tb("pickup.reissueTitle")} edge="warn" testID="pickup-reissue-ask">
          <Txt>{tb("pickup.reissueBody")}</Txt>
          <Button
            label={tb("pickup.reissueConfirm")}
            onPress={reissue.onConfirm}
            busy={reissue.busy}
            busyLabel={tb("pickup.reissuing")}
            disabled={code.offline}
            testID="pickup-reissue-confirm"
          />
          <Button
            kind="text"
            label={tb("pickup.reissueKeep")}
            onPress={reissue.onKeep}
            disabled={reissue.busy}
            testID="pickup-reissue-keep"
          />
        </StatusCard>
      ) : null}
    </Card>
  );
}

/** « Afficher mon code », held: the code can't be shown (F45, F47) or read now (F48). */
function HeldShow() {
  return <Button kind="secondary" label={tb("pickup.show")} onPress={() => undefined} disabled testID="pickup-show" />;
}

/** B23 · Mon retrait, by the reservation's state as of now. */
export function PickupPage(props: PageProps) {
  const { view, stopped, stale, code, openerRef, onBack, onReservation, onReceipt, onRetry } = props;
  const reference = view ? (
    <Txt variant="sub" accessibilityLabel={view.reference.spoken} testID="pickup-reference">
      {view.reference.text}
    </Txt>
  ) : null;
  const dock = view?.toReceipt ? (
    <Button label={tb("pickup.receipt")} onPress={onReceipt} testID="pickup-receipt" />
  ) : view?.toReservation ? (
    <Button
      kind={view.code === "offer" ? "secondary" : "primary"}
      label={tb("reserve.open")}
      onPress={onReservation}
      testID="pickup-reservation"
    />
  ) : view?.code === "masked" ? (
    <Button label={tb("pickup.retry")} onPress={onRetry} testID="pickup-retry" />
  ) : undefined;
  return (
    <Screen
      title={tb("pickup.pageTitle")}
      onBack={onBack}
      backLabel={tb("pickup.pageTitle")}
      dock={dock}
      testID={view ? `pickup-${view.kind}` : "pickup-waiting"}
    >
      {stale ? (
        <FailurePanel
          tone="wait"
          icon={stale.reason === "offline" ? "offline" : "warning"}
          title={stale.reason === "offline" ? tb("home.offlineTitle") : tb("pickup.failed")}
          when={stale.refreshedAt ?? undefined}
          testID="pickup-stale"
        >
          {tb("pickup.offlineBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "loading" ? <Txt variant="sub">{tb("pickup.loading")}</Txt> : null}
      {stopped?.kind === "gone" ? <StatusCard icon="info" title={tb("reserve.gone")} testID="pickup-gone" /> : null}
      {stopped?.kind === "offline" ? (
        <FailurePanel tone="stopped" icon="offline" title={tb("pickup.failed")} testID="pickup-offline">
          {tb("reserve.failedBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tb("pickup.failed")}
          retry={{ label: tb("pickup.retry"), onPress: stopped.onRetry, testID: "pickup-failed-retry" }}
          testID="pickup-failed"
        >
          {tb("reserve.failedBody")}
        </FailurePanel>
      ) : null}
      {view ? (
        <>
          {view.now ? <DateLine text={view.now.text} spoken={view.now.spoken} testID="pickup-now" /> : null}
          {view.badge ? (
            <View style={styles.badges}>
              <Badge label={view.badge} testID="pickup-state" />
            </View>
          ) : null}
          <Txt variant="title" testID="pickup-heading">
            {view.heading}
          </Txt>
          {view.inline ? <Txt variant="sub">{view.inline}</Txt> : null}
          {view.product ? <ProductHead product={view.product} /> : null}
          {view.collectedOn ? (
            <DateLine text={view.collectedOn.text} spoken={view.collectedOn.spoken} testID="pickup-collected-on" />
          ) : null}
          {view.pay ? <PayCard pay={view.pay} /> : null}
          {view.status ? (
            <StatusCard
              icon={view.status.icon}
              title={view.status.title}
              edge={view.status.warn ? "warn" : view.status.icon === "check" ? "confirmed" : undefined}
              testID="pickup-status"
            >
              {view.status.body ? <Txt>{view.status.body}</Txt> : null}
              {view.status.line ? (
                <Txt variant="sub" accessibilityLabel={view.status.line.spoken}>
                  {view.status.line.text}
                </Txt>
              ) : null}
            </StatusCard>
          ) : null}
          {view.pickup ? <PickupCard pickup={view.pickup} /> : null}
          {view.deadline ? <Deadline deadline={view.deadline} lines={[tb("reserve.deadlineEnds")]} /> : null}
          {view.code === "offer" ? <CodeCard view={view} code={code} openerRef={openerRef} /> : null}
          {view.code === "masked" ? (
            <Card testID="pickup-masked">
              <Txt variant="section" accessibilityRole="header">
                {tb("pickup.maskedTitle")}
              </Txt>
              <Txt>{stale?.reason === "failed" ? tb("pickup.maskedRetryBody") : tb("pickup.maskedBody")}</Txt>
              <HeldShow />
            </Card>
          ) : null}
          {view.code === "held" && view.kind !== "expired" ? <HeldShow /> : null}
          {reference}
          {view.code === "held" && view.kind === "expired" ? <HeldShow /> : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  stack: { gap: 4 },
  grow: { flex: 1 },
  headRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  semibold: { fontWeight: "600" },
  digits: { letterSpacing: 8, color: color.forest },
});
