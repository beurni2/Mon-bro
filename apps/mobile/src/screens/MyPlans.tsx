// The running plans a buyer takes part in (Stage 6, slice 5; ux §04, §10; docs/plans/stage-6-app-participation.md): the
// first lines of « Bons plans », and Accueil's « Les bons plans » (B04 / Plan en cours, handoff 8's F01), where others of
// their zones follow (slice 11; docs/plans/stage-6-app-around.md). Each says its
// shop, where they stand in it, how many have paid and until when; its page has the price and its maximum (T28). The whole line
// opens it. The words are src/plans/planWords.ts's, the reads src/plans/PlansFlow.tsx's.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { MyPlanView, PlanLineView } from "../plans/planWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Link } from "../ui/Link.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { PlanLine } from "./PlanLine.tsx";

export function MyPlanLines({ plans, onOpen }: { plans: readonly MyPlanView[]; onOpen: (id: string) => void }) {
  return (
    <View>
      {plans.map((plan) => (
        <RowLink
          key={plan.id}
          title={plan.title}
          detail={plan.exact}
          spoken={plan.spoken}
          onPress={() => {
            onOpen(plan.id);
          }}
          testID={`my-plan-${plan.id}`}
        >
          <Txt variant="sub">{plan.shop}</Txt>
          <Txt variant="strong" tone="forest">
            {plan.stands}
            <Room />
          </Txt>
          <Txt>{plan.count}</Txt>
          <Txt variant="sub">{plan.when}</Txt>
        </RowLink>
      ))}
    </View>
  );
}

export type HomePlansProps = {
  /** Those they take part in, then others anyone may join: two at most, one at least. */
  mine: readonly MyPlanView[];
  others: readonly PlanLineView[];
  /** One of them at least is the simulated partner's (T44). */
  simulated: boolean;
  /** « Dernière actualisation le … », when they're as last read (T52). */
  readAt: Said | null;
  onAll: () => void;
  onOpen: (id: string) => void;
};

/** Accueil's « Les bons plans ». */
export function HomePlans({ mine, others, simulated, readAt, onAll, onOpen }: HomePlansProps) {
  return (
    <View testID="home-plans">
      <View style={styles.head}>
        <Txt variant="section" accessibilityRole="header">
          {tb("plans.title")}
        </Txt>
        <Link
          label={tb("home.allPlans")}
          accessibilityLabel={tb("home.allPlansSpoken")}
          onPress={onAll}
          testID="home-plans-all"
        />
      </View>
      {simulated ? <Simulated /> : null}
      {readAt ? (
        <Txt variant="sub" accessibilityLabel={readAt.spoken} testID="home-plans-read-at">
          {readAt.text}
        </Txt>
      ) : null}
      <MyPlanLines plans={mine} onOpen={onOpen} />
      {others.map((plan) => (
        <PlanLine key={plan.id} plan={plan} bare onOpen={onOpen} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
});
