// B15 · Les bons plans: the segment between Plans d'offre and Plans d'achat (src/ui/Segment.tsx), then the plans of the buyer's zones, the soonest to close
// first, each on its card (src/screens/PlanTile.tsx; the founder's mockups of 29 December 2026, ADR-086; ux §10).
// The running plans the buyer takes part in come first, whatever their zones (slice 5).
// None in the zones: handoff 2's F07, with the zones under it. « Élargir la recherche » and « Créer un Plan d'achat »
// (F07, F08) come with what they open: until then the line says what will appear.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { zonesLine } from "../prefs/words.ts";
import type { MyPlanView, PlanLineView } from "../plans/planWords.ts";
import { StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Segment } from "../ui/Segment.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { Simulated } from "./Payments.tsx";
import { MyPlanTile, PlanTile } from "./PlanTile.tsx";

export type PlanKind = "offers" | "buying";

export type PlansProps = {
  kind: PlanKind;
  zones?: readonly string[] | undefined;
  onKind: (kind: PlanKind) => void;
  /** The running ones the buyer takes part in. */
  mine: readonly MyPlanView[];
  /** Why theirs can't be said, when the plans of their zones can. */
  mineStopped: DayStopped | null;
  /** The other Plans d'offre, in the server's order; null until they're read. */
  plans: readonly PlanLineView[] | null;
  /** One of them at least is the simulated partner's (T44). */
  simulated: boolean;
  stopped: DayStopped | null;
  stale: DayStale | null;
  onOpen: (id: string) => void;
};

export function Plans({
  kind,
  zones,
  onKind,
  mine,
  mineStopped,
  plans,
  simulated,
  stopped,
  stale,
  onOpen,
}: PlansProps) {
  const where = zones && zones.length > 0 ? <Txt variant="sub">{zonesLine(zones)}</Txt> : null;
  return (
    <Screen testID="plans" tabbed>
      <View style={styles.major}>
        <Txt variant="title">{tb("plans.title")}</Txt>
        {kind === "offers" && (mine.length > 0 || plans?.length) ? null : <Txt variant="sub">{tb("plans.lead")}</Txt>}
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
        <>
          {stale ? <Stale stale={stale} failed={tb("plans.failed")} body={null} /> : null}
          {simulated ? <Simulated /> : null}
          {mine.map((plan) => (
            <MyPlanTile key={plan.id} plan={plan} onOpen={onOpen} />
          ))}
          {mineStopped ? <Stopped stopped={mineStopped} failed={tb("plans.mineFailed")} /> : null}
          {stopped ? (
            <Stopped
              stopped={stopped}
              loading={tb("plans.loading")}
              failed={tb("plans.failed")}
              noZones={tb("plans.noZones")}
            />
          ) : null}
          {plans?.length ? (
            plans.map((plan, index) => <PlanTile key={plan.id} plan={plan} first={index === 0} onOpen={onOpen} />)
          ) : plans && mine.length === 0 && !mineStopped ? (
            <StatusCard icon="tag" title={tb("plans.noOffers")}>
              <Txt>{tb("plans.noOffersBody")}</Txt>
              {where}
            </StatusCard>
          ) : null}
        </>
      ) : (
        <StatusCard icon="bag" title={tb("plans.noBuying")}>
          <Txt>{tb("plans.noBuyingBody")}</Txt>
          {where}
        </StatusCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  major: { gap: 6 },
});
