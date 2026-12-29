// M14 and M15 · A shop's own Plan d'offre, and its line in Offres (Stage 6, slice 8; ux §16, §17; spec §10, §12, §18;
// docs/plans/stage-6-app-shop-plan.md), as handoff 8's F15 and F16 draw them, their differences in
// docs/design/handoff-8/check.md:
// - While it runs: the price now with its maximum, on no ground (the founder's design rules of 29 December 2026,
//   ADR-086), then the three figures apart (T37), what brings the next price, until when. Decided: « Prix final », its buyers, what was paid online, what's left to collect, the pickup.
// - What stops it, and what became of it, is said first. No buyer is named, nor their network (T9, T10).
// - « Annuler le plan », quietly, last; asked in a sheet with what goes back, as an offer's withdrawal is.
// - Its button is « Partager le plan » while buyers can join it; « Voir les réservations à remettre » is the counter's.
// Every word comes from src/pro/shopPlanWords.ts; the flow is src/pro/ShopPlanFlow.tsx.
import { useRef, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, View, type Pressable } from "react-native";

import { tp } from "../copy/index.ts";
import type { ShopPlanLine, ShopPlanView } from "../pro/shopPlanWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Rows, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { Dock, ProStalePanel, Refreshing, type ProStale } from "./Pro.tsx";
import { CardHead } from "./Products.tsx";
import { Problems, type Stopped } from "./Register.tsx";

/** « Annuler le plan »: asked, sent, and what came of the last press. */
export type CancelProps = {
  asking: boolean;
  /** What it would give back is being read again. */
  checking: boolean;
  busy: boolean;
  /** What the last press came to, when the plan still runs. */
  notice: string | null;
  onAsk: () => void;
  onConfirm: () => void;
  onKeep: () => void;
};

export type ShopPlanPageProps = {
  header: ReactNode;
  /** Null until it's read, or when it can't be. */
  view: ShopPlanView | null;
  /** The branch has none by that id (T7). */
  gone: { onOffers: () => void } | null;
  stopped: Stopped | null;
  stale: ProStale | null;
  /** When what's shown was read, once that's too old to pass for now. */
  since: string | null;
  offline: boolean;
  /** « Voir le stock », when the branch lacks promised pieces. */
  onStock: () => void;
  /** « Voir les réservations à remettre », while some are left and for whoever may read them. */
  onSales: (() => void) | null;
  /** « Partager le plan »; null without a public page to send. */
  onShare: (() => void) | null;
  again: {
    /** One is being written for that product: it's taken up again as it was typed. */
    resume: boolean;
    /** Another begun takes the place of the oldest. */
    full: boolean;
    onAgain: () => void;
  };
  cancel: CancelProps;
};

const Line = ({ said, strong = false, testID }: { said: Said; strong?: boolean; testID?: string }) => (
  <Txt variant={strong ? "strong" : "body"} accessibilityLabel={said.spoken} testID={testID}>
    {said.text}
  </Txt>
);

function Cancel({
  asked,
  cancel,
  since,
  offline,
}: {
  asked: Said | null;
  cancel: CancelProps;
  since: string | null;
  offline: boolean;
}) {
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  const open = cancel.asking && asked !== null;
  const waits = offline ? { hint: tp("plans.own.cancel.offline"), disabled: true } : {};
  const waiting = offline ? (
    <Txt variant="sub" testID="shop-plan-cancel-waits">
      {tp("plans.own.cancel.offline")}
    </Txt>
  ) : null;
  const notice = (
    <News said={cancel.notice}>
      <StatusCard icon="warning" title={cancel.notice ?? ""} edge="warn" testID="shop-plan-cancel-notice" />
    </News>
  );
  return (
    <>
      {open ? null : notice}
      {asked === null ? null : (
        <>
          {open ? null : waiting}
          <Button
            kind="text"
            label={tp("plans.own.cancel.ask")}
            onPress={cancel.onAsk}
            {...waits}
            ref={opener}
            testID="shop-plan-cancel"
          />
        </>
      )}
      {/* Back, the shade and « Garder le plan » close it, except while a try is out. */}
      <Sheet
        open={open}
        title={tp("plans.own.cancel.title")}
        onClose={cancel.busy ? () => undefined : cancel.onKeep}
        returnTo={opener}
        testID="shop-plan-cancel-ask"
      >
        {cancel.checking ? (
          <Txt variant="sub" testID="shop-plan-cancel-reading">
            {tp("loading")}
          </Txt>
        ) : (
          <>
            <Txt accessibilityLabel={asked?.spoken}>{asked?.text}</Txt>
            <Refreshing since={since} id="shop-plan-cancel" />
          </>
        )}
        {notice}
        {waiting}
        <Button
          label={tp("plans.own.cancel.ask")}
          onPress={cancel.onConfirm}
          busy={cancel.busy}
          busyLabel={tp("plans.own.cancel.busy")}
          disabled={cancel.checking}
          {...waits}
          testID="shop-plan-cancel-confirm"
        />
        <Button
          kind="secondary"
          label={tp("plans.own.cancel.keep")}
          onPress={cancel.onKeep}
          disabled={cancel.busy}
          testID="shop-plan-cancel-keep"
        />
      </Sheet>
    </>
  );
}

function Plan({ view, onStock }: { view: ShopPlanView; onStock: () => void }) {
  const { status, price } = view;
  return (
    <>
      {view.simulated ? <Simulated /> : null}
      <View style={styles.lines}>
        <Txt variant="title">{view.title}</Txt>
        <Txt variant="sub">{view.exact}</Txt>
      </View>
      {status ? (
        <StatusCard icon={status.icon} title={status.title} spoken={status.spoken} testID="shop-plan-status">
          {status.body ? <Txt>{status.body}</Txt> : null}
          {view.short ? <Link label={tp("plans.own.stock")} onPress={onStock} testID="shop-plan-stock" /> : null}
        </StatusCard>
      ) : null}
      {price ? (
        <View style={styles.lines}>
          <View accessible accessibilityLabel={`${price.label}, ${price.amount.spoken}`} testID="shop-plan-price">
            <Txt>{price.label}</Txt>
            <Txt variant="amount">
              {price.amount.text}
              <Room />
            </Txt>
          </View>
          {view.start ? (
            <Txt accessibilityLabel={`${view.start.label}, ${view.start.amount.spoken}`} testID="shop-plan-start">
              {view.start.label} · <Txt style={styles.struck}>{view.start.amount.text}</Txt>
              <Room />
            </Txt>
          ) : null}
          {view.beside.map((one) => (
            <Line key={one.text} said={one} />
          ))}
        </View>
      ) : null}
      {view.counts.length > 0 ? (
        <View style={styles.lines} testID="shop-plan-counts">
          {view.counts.map((one, index) => (
            <Line key={one.text} said={one} strong={index === 0} />
          ))}
          {view.next ? <Line said={view.next} testID="shop-plan-next" /> : null}
        </View>
      ) : null}
      {view.rows.length > 0 ? (
        <Rows
          bare
          plain
          rows={view.rows.map(({ id, label, amount }) => ({
            label,
            value: amount.text,
            spoken: amount.spoken,
            testID: `shop-plan-${id}`,
          }))}
        />
      ) : null}
      {view.dates.length > 0 || view.minimum || view.notes.length > 0 ? (
        <View style={styles.lines} testID="shop-plan-lines">
          {view.dates.map((one) => (
            <Line key={one.text} said={one} />
          ))}
          {view.minimum ? <Txt variant="sub">{view.minimum}</Txt> : null}
          {view.notes.map((one) => (
            <Line key={one.text} said={one} />
          ))}
        </View>
      ) : null}
    </>
  );
}

/** M14 · En cours, Complet, Rouvert; M15 · Vérification en cours, Réussi, Minimum non atteint, Exceptions. */
export function ShopPlanPage(props: ShopPlanPageProps) {
  const { header, view, gone, stopped, stale, since, again, offline } = props;
  return (
    <Screen
      testID={view ? "shop-plan" : gone ? "shop-plan-gone" : "shop-plan-waiting"}
      tabbed
      header={header}
      dock={
        view?.shared && props.onShare ? (
          <Dock>
            <Button label={tp("plans.own.share")} onPress={props.onShare} testID="shop-plan-share" />
          </Dock>
        ) : view?.again ? (
          <Dock>
            {again.full ? <Txt variant="sub">{tp("plans.full")}</Txt> : null}
            <Button
              label={tp(again.resume ? "plans.own.resume" : "plans.own.again")}
              onPress={again.onAgain}
              testID="shop-plan-again"
            />
          </Dock>
        ) : undefined
      }
    >
      {stale ? <ProStalePanel stale={stale} id="shop-plan" /> : <Refreshing since={since} id="shop-plan" />}
      {stopped ? <Problems stopped={stopped} id="shop-plan" /> : null}
      {gone ? (
        <>
          <Txt variant="strong">{tp("plans.own.gone")}</Txt>
          <Button kind="secondary" label={tp("plans.own.back")} onPress={gone.onOffers} testID="shop-plan-offers" />
        </>
      ) : null}
      {view ? <Plan view={view} onStock={props.onStock} /> : null}
      {view && props.onSales ? (
        <Button kind="secondary" label={tp("plans.own.sales")} onPress={props.onSales} testID="shop-plan-sales" />
      ) : null}
      {view || gone || stopped ? null : <Txt variant="sub">{tp("loading")}</Txt>}
      {view ? <Cancel asked={view.cancel} cancel={props.cancel} since={since} offline={offline} /> : null}
    </Screen>
  );
}

/** Offres' « Plans d'offre »: those that still run, then the last ones over; the older ones on demand. */
export type ShopPlansProps = {
  items: readonly ShopPlanLine[];
  simulated: boolean;
  onOlder: (() => void) | null;
  onOpen: (id: string) => void;
};

export function ShopPlans({ items, simulated, onOlder, onOpen }: ShopPlansProps) {
  return (
    <>
      <Txt variant="section" accessibilityRole="header">
        {tp("plans.own.section")}
      </Txt>
      {simulated ? <Simulated /> : null}
      {items.map((plan) => (
        <Card key={plan.id} testID={`shop-plans-item-${plan.id}`}>
          <View style={styles.badges}>
            <Badge label={plan.state} testID={`shop-plans-state-${plan.id}`} />
          </View>
          <CardHead card={plan.card} />
          {plan.prices.length > 0 ? (
            <Rows
              bare
              rows={plan.prices.map(({ label, amount }) => ({ label, value: amount.text, spoken: amount.spoken }))}
            />
          ) : null}
          {plan.count ? <Line said={plan.count} /> : null}
          {plan.when ? <Line said={plan.when} /> : null}
          <Button
            kind="secondary"
            label={tp("plans.own.open")}
            spoken={tp("plans.own.openOn", { title: plan.card.title })}
            onPress={() => {
              onOpen(plan.id);
            }}
            testID={`shop-plans-open-${plan.id}`}
          />
        </Card>
      ))}
      {onOlder ? <Link label={tp("plans.own.older")} onPress={onOlder} testID="shop-plans-older" /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  struck: { textDecorationLine: "line-through" },
  lines: { gap: 4 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
