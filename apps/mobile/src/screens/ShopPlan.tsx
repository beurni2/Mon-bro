// M14 and M15 · A shop's own Plan d'offre, and its line in Produits (Stage 6, slice 8; ux §16, §17; spec §10, §12, §18;
// docs/plans/stage-6-app-shop-plan.md), as handoff 8's F15 and F16 draw them, their differences in
// docs/design/handoff-8/check.md:
// - While it runs: the price now under its first one, on the pale green ground, as the buyer's page has it (the founder's
//   mockups, ADR-086, ADR-088; docs/plans/stage-6-app-pro-pages.md), the bar of its buyers with what brings the next
//   price and the other figures apart (T37), the shop's prices as steps, its days. Decided: « Prix final », then its buyers
//   on one card with what was paid online and what's left to collect.
// - What stops it, and what became of it, is said first. No buyer is named, nor their network (T9, T10).
// - « Annuler le plan », quietly, last; asked in a sheet with what goes back, as an offer's withdrawal is.
// - Its button is « Partager le plan » while buyers can join it; « Voir les réservations à remettre » is the counter's.
// Every word comes from src/pro/shopPlanWords.ts; the flow is src/pro/ShopPlanFlow.tsx.
import { useRef, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { ShopPlanLine, ShopPlanView } from "../pro/shopPlanWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Card, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { Fact, Panel, Progress, Steps } from "./PlanParts.tsx";
import { Dock, ProStalePanel, Refreshing, type ProStale } from "./Pro.tsx";
import { CardHead } from "./Products.tsx";
import { Problems, type Stopped } from "./Register.tsx";
import { photoHeard, QuietPhoto } from "./SaleCard.tsx";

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

/** « Confirmer cette adresse »: sent, and what came of the last press (FQ176). */
export type MoveProps = { busy: boolean; notice: string | null; onConfirm: () => void };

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
  move: MoveProps;
};

/** The shop's new address, and its button: whoever may publish says that new buyers collect there. */
function Move({ to, move, offline }: { to: NonNullable<ShopPlanView["move"]>; move: MoveProps; offline: boolean }) {
  return (
    <>
      <View style={styles.lines} testID="shop-plan-address">
        <Txt variant="strong">{to.address}</Txt>
        {to.landmark ? <Txt variant="sub">{to.landmark}</Txt> : null}
      </View>
      {to.who ? (
        <Txt variant="sub">{to.who}</Txt>
      ) : (
        <>
          <News said={move.notice}>
            <Txt testID="shop-plan-address-notice">{move.notice}</Txt>
          </News>
          {offline ? <Txt variant="sub">{tp("plans.own.move.offline")}</Txt> : null}
          <Button
            label={tp("plans.own.move.confirm")}
            onPress={move.onConfirm}
            busy={move.busy}
            busyLabel={tp("plans.own.move.busy")}
            {...(offline ? { hint: tp("plans.own.move.offline"), disabled: true } : {})}
            testID="shop-plan-address-confirm"
          />
        </>
      )}
    </>
  );
}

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

/** Its price now, on its ground: what it started from, crossed out, and what the price is. */
function Price({ view, price }: { view: ShopPlanView; price: NonNullable<ShopPlanView["price"]> }) {
  const stacked = useStacked();
  return (
    <Panel>
      <View
        accessible
        accessibilityLabel={[
          view.start && `${view.start.label}, ${view.start.amount.spoken}`,
          `${price.label}, ${price.amount.spoken}`,
        ]
          .filter(Boolean)
          .join(". ")}
        style={styles.lines}
        testID="shop-plan-price"
      >
        {view.start ? (
          <Txt variant="sub">
            {`${view.start.label}\u00a0:`}{" "}
            <Txt variant="sub" style={styles.struck} testID="shop-plan-start">
              {view.start.amount.text}
            </Txt>
            <Room />
          </Txt>
        ) : null}
        <Txt>{price.label}</Txt>
        <Txt variant={stacked ? "amount" : "price"}>
          {price.amount.text}
          <Room />
        </Txt>
      </View>
    </Panel>
  );
}

const DATE_ICONS = { opens: "clock", until: "clock", pickup: "bag" } as const;

function Plan({
  view,
  onStock,
  move,
  offline,
}: {
  view: ShopPlanView;
  onStock: () => void;
  move: MoveProps;
  offline: boolean;
}) {
  const { status, price } = view;
  return (
    <>
      {view.simulated ? <Simulated /> : null}
      <CardHead card={view.card} />
      {status ? (
        <StatusCard icon={status.icon} title={status.title} spoken={status.spoken} testID="shop-plan-status">
          {status.body ? <Txt>{status.body}</Txt> : null}
          {view.move ? <Move to={view.move} move={move} offline={offline} /> : null}
          {view.short ? <Link label={tp("plans.own.stock")} onPress={onStock} testID="shop-plan-stock" /> : null}
        </StatusCard>
      ) : null}
      {price ? <Price view={view} price={price} /> : null}
      {view.progress ? (
        <View style={styles.block}>
          <Progress progress={view.progress} next={view.next} />
          {view.others ? (
            <Txt variant="sub" accessibilityLabel={view.others.spoken} testID="shop-plan-others">
              {view.others.text}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {view.steps.length > 0 ? <Steps tiers={view.steps} title={tp("plans.own.stepsTitle")} /> : null}
      {view.rows.length > 0 ? (
        <Card testID="shop-plan-money">
          {view.buyers ? <Txt variant="section">{view.buyers}</Txt> : null}
          <Rows
            bare
            rows={view.rows.map(({ id, label, amount }) => ({
              label,
              value: amount.text,
              spoken: amount.spoken,
              testID: `shop-plan-${id}`,
            }))}
          />
        </Card>
      ) : null}
      {view.dates.length > 0 || view.upfront || view.minimum || view.notes.length > 0 ? (
        <View style={styles.facts} testID="shop-plan-lines">
          {view.dates.map(({ id, said }) => (
            <Fact key={id} icon={DATE_ICONS[id]} said={said} />
          ))}
          {view.upfront ? <Fact icon="receipt" said={view.upfront} /> : null}
          {view.minimum ? <Fact icon="info" said={{ text: view.minimum, spoken: view.minimum }} /> : null}
          {view.notes.map(({ icon, said }) => (
            <Fact key={said.text} icon={icon} said={said} />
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
        view && props.onSales ? (
          <Dock>
            <Button label={tp("plans.own.sales")} onPress={props.onSales} testID="shop-plan-sales" />
          </Dock>
        ) : view?.shared && props.onShare ? (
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
      {view ? <Plan view={view} onStock={props.onStock} move={props.move} offline={offline} /> : null}
      {view || gone || stopped ? null : <Txt variant="sub">{tp("loading")}</Txt>}
      {view ? <Cancel asked={view.cancel} cancel={props.cancel} since={since} offline={offline} /> : null}
    </Screen>
  );
}

/** One of the shop's plans: its photo, where it stands and until when, its price, how many have paid; the whole card opens
 * it. */
function PlanLine({ plan, onOpen }: { plan: ShopPlanLine; onOpen: () => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={[tp("plans.own.open"), plan.spoken, photoHeard(plan.card.photo)].filter(Boolean).join(". ")}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
      testID={`shop-plans-open-${plan.id}`}
    >
      <Card testID={`shop-plans-item-${plan.id}`}>
        <View style={styles.inline}>
          {stacked ? null : <QuietPhoto photo={plan.card.photo} />}
          <View style={[styles.grow, styles.lines]}>
            <Txt variant="strong">
              {plan.card.title}
              <Room />
            </Txt>
            <Txt variant="sub" testID={`shop-plans-state-${plan.id}`}>
              {plan.state}
              <Room />
            </Txt>
            {plan.when ? (
              <Txt variant="sub">
                {plan.when.text}
                <Room />
              </Txt>
            ) : null}
            {plan.price ? (
              <>
                <Txt variant="sub">
                  {plan.price.label}
                  <Room />
                </Txt>
                <Txt variant="section" accessibilityRole="text">
                  {plan.price.amount.text}
                  <Room />
                </Txt>
              </>
            ) : null}
          </View>
          <Icon name="forward" color={color.ink} />
        </View>
        {plan.progress ? <Progress progress={plan.progress} inCard /> : null}
      </Card>
    </Pressable>
  );
}

/** Produits' « Plans d'offre »: those that still run, then the last ones over; the older ones on demand. */
export type ShopPlansProps = {
  items: readonly ShopPlanLine[];
  simulated: boolean;
  onOlder: (() => void) | null;
  onOpen: (id: string) => void;
};

export function ShopPlans({ items, simulated, onOlder, onOpen }: ShopPlansProps) {
  return (
    <>
      {simulated ? <Simulated /> : null}
      {items.map((plan) => (
        <PlanLine
          key={plan.id}
          plan={plan}
          onOpen={() => {
            onOpen(plan.id);
          }}
        />
      ))}
      {onOlder ? <Link label={tp("plans.own.older")} onPress={onOlder} testID="shop-plans-older" /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  struck: { textDecorationLine: "line-through" },
  lines: { gap: 2 },
  block: { gap: 6 },
  facts: { gap: 12 },
  inline: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  pressed: { opacity: 0.7 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
