// B23 · Mon retrait (ux §15; spec §14; T1, T13, T49, T51; FQ50; docs/plans/stage-2-app-pickup.md,
// part 8a), as handoff 3's part 1 draws it:
// - F44 · Prêt à retirer: the time now, « Prêt à retirer », « Ton achat est prêt » and the product in
//   one line, « À payer au retrait », the branch's card, the deadline, then « Ton code de retrait »:
//   the check of the product and the amount, « Afficher mon code » held until it's ticked (D1), and
//   once chosen the six digits with their validity and what to do at the counter; « Obtenir un
//   nouveau code » (built from components). « Signaler un problème » opens B30's form (slice 10);
//   F44's « Voir la boutique » is in the branch's card (B31, slice 9).
// - F45 · Expiré, F46 · Déjà remis, F47 · Contesté: the product's head with its catalog photo
//   labelled, the state's card, « Afficher mon code » held, « Voir ma réservation » in the dock; F46's
//   « Voir mon reçu » opens B24 (slice 8c); F47's « Suivre mon dossier » opens the case that holds
//   it, named with its date in the state's card (slice 10).
// - F48 · Hors connexion: « Hors connexion » with the time of the last refresh, the reservation as
//   last read, « Code de retrait masqué », « Réessayer » in the dock.
// Part 5 of handoff 4 (docs/plans/stage-2a-app-frames.md, 8.5a) draws the ready state again (F07, F08,
// V01): the badge, « Ton achat est prêt », the product's head, the amount, the branch, the deadline,
// then the code's card on the forest edge: once the code shows, « Produit et montant vérifiés » in
// place of the box, the code and its validity in their own area, the counter's two lines in the small
// type, and « Obtenir un nouveau code ? » a card inside it. « Remplacer mon code » hides the code at
// once; with no answer back it stays hidden (F08: « Code de retrait masqué », the notice, and
// « Réessayer », which sends the replacement again under its key, T54); answered, the new code alone
// and « Ton nouveau code est affiché. L’ancien ne fonctionne plus. » (V01). F04's and F10's « not
// there » is the notice's body, not a title.
// Every word comes from src/requests/pickupWords.ts; this file only draws it.
import { useEffect, useRef, type ComponentRef, type Ref } from "react";
import { AccessibilityInfo, StyleSheet, View, type Pressable } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { PickupProduct, PickupView } from "../requests/pickupWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, font, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { MediaHead } from "./Find.tsx";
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
    /** The replacement sent and not yet answered: the code is hidden at once. */
    busy: boolean;
    /** Sent with no answer back (F08): the code stays hidden until « Réessayer » settles it. */
    unconfirmed: boolean;
    /** What became of the last replacement: `done`, the new code shown (V01). */
    notice: { text: string; done: boolean } | null;
    onAsk: () => void;
    onConfirm: () => void;
    onKeep: () => void;
    /** F08's « Réessayer »: the replacement again, under its key. */
    onRetry: () => void;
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
  /** B30's ways in: « Signaler un problème » while it can be collected (F44); « Suivre mon dossier »,
   * with the case's reference and date, while one holds it (F47). */
  support?: { onReport: (() => void) | null; follow: { line: Said; onPress: () => void } | null } | undefined;
  /** « Obtenir un nouveau code », for the reader's focus to come back to it when the question closes. */
  openerRef?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
  onReservation: () => void;
  /** F46's « Voir mon reçu »: B24. */
  onReceipt: () => void;
  /** « Voir la boutique » (B31), where the reservation names its branch's public page. */
  onShop?: (() => void) | undefined;
  onRetry: () => void;
};

/** The product's head (F46, F49; part 5's F07, F11): its title, the branch, the condition with the
 * quantity, and its catalog photo labelled (T71). */
export function ProductHead({ product }: { product: PickupProduct }) {
  return (
    <MediaHead photo={product.photo} testID="pickup-product">
      <Txt variant="section">{product.title}</Txt>
      {product.lines.map((line, index) => (
        <Txt key={index} variant="sub" style={index === 1 ? styles.semibold : undefined}>
          {line}
        </Txt>
      ))}
    </MediaHead>
  );
}

type Focusable = Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];

/** The code's card (F44; part 5's F07, F08, V01): the check, then « Afficher mon code », or once the
 * code shows « Produit et montant vérifiés » and the code in its area; hidden while a replacement is
 * under way or unconfirmed. For a screen reader (T51), a replacement with no answer back gives the
 * focus to « Réessayer », and a new code shown takes it (the question's opener is gone by then). */
function CodeCard({ view, code, openerRef }: { view: PickupView; code: CodeProps; openerRef: PageProps["openerRef"] }) {
  const { shown, reissue } = code;
  const retry = useRef<Focusable | null>(null);
  const digits = useRef<Focusable | null>(null);
  const done = reissue.notice?.done === true;
  useEffect(() => {
    if (reissue.unconfirmed && retry.current) AccessibilityInfo.sendAccessibilityEvent(retry.current, "focus");
  }, [reissue.unconfirmed]);
  useEffect(() => {
    if (done && digits.current) AccessibilityInfo.sendAccessibilityEvent(digits.current, "focus");
  }, [done]);
  const hidden = reissue.busy || reissue.unconfirmed;
  // The code shown, or hidden in its place by a replacement: the check is behind (F07's note: no box
  // beside a code shown).
  const past = code.checked && (shown !== null || hidden);
  return (
    <Card testID="pickup-code-card" style={styles.codeCard}>
      <Txt variant="section" accessibilityRole="header">
        {tb("pickup.codeTitle")}
      </Txt>
      <Txt variant="sub">{tb("pickup.codeLead")}</Txt>
      {view.check && !past ? (
        <CheckRow
          label={view.check.text}
          spoken={view.check.spoken}
          checked={code.checked}
          onPress={code.onCheck}
          testID="pickup-check"
        />
      ) : null}
      {past ? (
        <View style={styles.inline} testID="pickup-checked">
          <Icon name="check" size={20} color={color.forest} />
          <Txt variant="fine" style={styles.grow}>
            {tb("pickup.checked")}
          </Txt>
        </View>
      ) : null}
      {past && hidden ? (
        <View style={[styles.codeArea, styles.masked]} testID="pickup-code-masked">
          <Txt variant="strong" accessibilityRole="header">
            {tb("pickup.maskedTitle")}
          </Txt>
          {reissue.unconfirmed ? <Txt variant="sub">{tb("pickup.maskedRetryBody")}</Txt> : null}
        </View>
      ) : null}
      {past && shown && !hidden ? (
        <View style={styles.codeArea} testID="pickup-code">
          <Txt
            variant="amount"
            style={styles.digits}
            accessibilityLabel={shown.spoken}
            ref={digits}
            testID="pickup-digits"
          >
            {shown.digits}
          </Txt>
          <Txt variant="fine" accessibilityLabel={shown.valid.spoken} testID="pickup-valid">
            {shown.valid.text}
          </Txt>
        </View>
      ) : null}
      {past ? (
        <>
          <Txt variant="sub">{tb("pickup.howTo")}</Txt>
          <Txt variant="sub">{tb("pickup.keep")}</Txt>
        </>
      ) : (
        <>
          {code.loading ? <Txt variant="sub">{tb("pickup.codeLoading")}</Txt> : null}
          {code.failed ? (
            <FailurePanel
              look="notice"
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
      {reissue.notice ? (
        <Notice
          icon={reissue.notice.done ? "check" : "info"}
          edge={reissue.notice.done ? "confirmed" : undefined}
          testID="pickup-reissue-notice"
        >
          {reissue.notice.text}
        </Notice>
      ) : null}
      {reissue.unconfirmed ? (
        <>
          <Notice icon="clock" testID="pickup-reissue-unconfirmed">
            {tb("pickup.reissueUnconfirmed")}
          </Notice>
          <Button
            kind="secondary"
            label={tb("pickup.retry")}
            onPress={reissue.onRetry}
            busy={reissue.busy}
            busyLabel={tb("pickup.reissuing")}
            disabled={code.offline}
            ref={retry}
            testID="pickup-reissue-retry"
          />
        </>
      ) : null}
      {past && shown && !hidden && !reissue.asking && !reissue.notice?.done ? (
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
        <Card testID="pickup-reissue-ask">
          <Txt variant="section" accessibilityRole="header">
            {tb("pickup.reissueTitle")}
          </Txt>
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
            kind="secondary"
            label={tb("pickup.reissueKeep")}
            onPress={reissue.onKeep}
            disabled={reissue.busy}
            testID="pickup-reissue-keep"
          />
        </Card>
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
  const { view, stopped, stale, code, support, openerRef, onBack, onReservation, onReceipt, onShop, onRetry } = props;
  const reference = view ? (
    <Txt variant="sub" accessibilityLabel={view.reference.spoken} testID="pickup-reference">
      {view.reference.text}
    </Txt>
  ) : null;
  const dock = support?.follow ? (
    <Button label={tb("support.follow")} onPress={support.follow.onPress} testID="pickup-follow" />
  ) : view?.toReceipt ? (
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
      {stopped?.kind === "gone" ? (
        <Notice icon="info" testID="pickup-gone">
          {tb("reserve.gone")}
        </Notice>
      ) : null}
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
          {view.product ? <ProductHead product={view.product} /> : null}
          {view.collectedOn ? (
            <DateLine text={view.collectedOn.text} spoken={view.collectedOn.spoken} testID="pickup-collected-on" />
          ) : null}
          {view.pay ? <PayCard pay={view.pay} atCounter={view.atCounter} /> : null}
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
              {support?.follow ? (
                <Txt variant="sub" accessibilityLabel={support.follow.line.spoken} testID="pickup-case">
                  {support.follow.line.text}
                </Txt>
              ) : null}
            </StatusCard>
          ) : null}
          {view.pickup ? <PickupCard pickup={view.pickup} onShop={onShop} /> : null}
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
          {support?.onReport ? (
            <Link label={tb("support.report")} chevron onPress={support.onReport} testID="pickup-report" />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  inline: { flexDirection: "row", alignItems: "center", gap: 6 },
  grow: { flex: 1 },
  semibold: { fontFamily: font.semibold },
  // `.code-card`: the card's edge in forest; `.code-area`: the code on cream in its own bordered area;
  // `.masked-code` dashed; `.pickup-code` 36 points, 0.14 em apart, in forest.
  codeCard: { borderColor: color.forest },
  codeArea: {
    backgroundColor: color.cream,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    padding: 16,
    gap: 8,
  },
  masked: { borderStyle: "dashed" },
  digits: { fontSize: 36, lineHeight: 50, letterSpacing: 5, color: color.forest },
});
