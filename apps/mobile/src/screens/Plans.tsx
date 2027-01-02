// B15 · Les bons plans: the segment between Plans d'offre and Plans d'achat (src/ui/Segment.tsx), then the plans of the buyer's zones, the soonest to close
// first, each on its card (src/screens/PlanTile.tsx; the founder's mockups of 29 December 2026, ADR-086; ux §10).
// The running plans the buyer takes part in come first, whatever their zones (slice 5).
// None in the zones: handoff 2's F07, with the zones under it.
// Plans d'achat (Stage 7, slice 2; src/screens/BuyingPlan.tsx) are the same list with their own cards: those the buyer
// started or joined, then the others. « Créer un Plan d'achat » is at the foot (slice 4).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { zonesLine } from "../prefs/words.ts";
import type { WantedLineView } from "../plans/buyingWords.ts";
import type { MyPlanView, PlanLineView } from "../plans/planWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Segment } from "../ui/Segment.tsx";
import { Txt } from "../ui/Txt.tsx";
import { BuyingPlanTile } from "./BuyingPlan.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { Simulated } from "./Payments.tsx";
import { MyPlanTile, PlanTile } from "./PlanTile.tsx";

export type PlanKind = "offers" | "buying";

/** One side of the page: `Mine` is a plan of theirs, `Line` another's. */
type Side<Mine, Line> = {
  /** Those they take part in, started or joined. */
  mine: readonly Mine[];
  /** Why theirs can't be said, when the plans of their zones can. */
  mineStopped: DayStopped | null;
  /** The others, in the server's order; null until they're read. */
  plans: readonly Line[] | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  onOpen: (id: string) => void;
};

export type BuyingSide = Side<WantedLineView, WantedLineView> & {
  /** « Créer un Plan d'achat ». */
  onCreate: () => void;
};

export type PlansProps = Side<MyPlanView, PlanLineView> & {
  kind: PlanKind;
  zones?: readonly string[] | undefined;
  onKind: (kind: PlanKind) => void;
  /** One of the Plans d'offre at least is the simulated partner's (T44). */
  simulated: boolean;
  /** The Plans d'achat. */
  buying: BuyingSide;
};

/** Each side's own words. */
const WORDS = {
  offers: {
    loading: () => tb("plans.loading"),
    failed: () => tb("plans.failed"),
    mineFailed: () => tb("plans.mineFailed"),
    noZones: () => tb("plans.noZones"),
    none: () => tb("plans.noOffers"),
    noneBody: () => tb("plans.noOffersBody"),
  },
  buying: {
    loading: () => tb("buying.loading"),
    failed: () => tb("buying.failed"),
    mineFailed: () => tb("buying.mineFailed"),
    noZones: () => tb("buying.noZones"),
    none: () => tb("buying.none"),
    noneBody: () => tb("buying.noneBody"),
  },
} as const;

function List<Mine, Line>({
  kind,
  side: { mine, mineStopped, plans, stopped, stale },
  simulated = false,
  where,
  drawMine,
  draw,
}: {
  kind: PlanKind;
  side: Side<Mine, Line>;
  simulated?: boolean;
  where: ReactNode;
  drawMine: (plan: Mine) => ReactNode;
  draw: (plan: Line, index: number) => ReactNode;
}) {
  const words = WORDS[kind];
  return (
    <>
      {stale ? <Stale stale={stale} failed={words.failed()} body={null} /> : null}
      {simulated ? <Simulated /> : null}
      {mine.map(drawMine)}
      {mineStopped ? <Stopped stopped={mineStopped} failed={words.mineFailed()} /> : null}
      {stopped ? (
        <Stopped stopped={stopped} loading={words.loading()} failed={words.failed()} noZones={words.noZones()} />
      ) : null}
      {plans?.length ? (
        plans.map(draw)
      ) : plans && mine.length === 0 && !mineStopped ? (
        <StatusCard icon={kind === "offers" ? "tag" : "bag"} title={words.none()}>
          <Txt>{words.noneBody()}</Txt>
          {where}
        </StatusCard>
      ) : null}
    </>
  );
}

export function Plans({ kind, zones, onKind, simulated, buying, ...offers }: PlansProps) {
  const where = zones && zones.length > 0 ? <Txt variant="sub">{zonesLine(zones)}</Txt> : null;
  const { mine, plans, onOpen } = offers;
  return (
    <Screen
      testID="plans"
      tabbed
      dock={
        kind === "buying" ? (
          <Button icon="plus" label={tb("buying.create.open")} onPress={buying.onCreate} testID="plans-create" />
        ) : undefined
      }
    >
      <View style={styles.major}>
        <Txt variant="title">{tb("plans.title")}</Txt>
        {kind === "buying" || mine.length > 0 || plans?.length ? null : <Txt variant="sub">{tb("plans.lead")}</Txt>}
      </View>
      <Segment
        options={[
          { of: "offers", label: tb("plans.offers") },
          { of: "buying", label: tb("plans.buying") },
        ]}
        chosen={kind}
        onChoose={onKind}
        testID="plans"
      />
      {kind === "offers" ? (
        <List
          kind="offers"
          side={offers}
          simulated={simulated}
          where={where}
          drawMine={(plan) => <MyPlanTile key={plan.id} plan={plan} onOpen={onOpen} />}
          draw={(plan, index) => <PlanTile key={plan.id} plan={plan} first={index === 0} onOpen={onOpen} />}
        />
      ) : (
        <List
          kind="buying"
          side={buying}
          where={where}
          drawMine={(plan) => <BuyingPlanTile key={plan.id} plan={plan} onOpen={buying.onOpen} />}
          draw={(plan) => <BuyingPlanTile key={plan.id} plan={plan} onOpen={buying.onOpen} />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  major: { gap: 6 },
});
