// B30 / Mes dossiers (ux §15; docs/plans/stage-2-app-support.md, part 10b), built from the components of
// handoff 3's B30 (F51 to F55) and B22 / Mes réservations (F38), since no frame draws it: « En cours »,
// then « Résolus », each case one card (its state, its reference, what it's about, when it was opened,
// and the pickup it holds) with « Voir mon dossier »; « Contacter l’assistance » in the dock. Every
// computed word comes from src/requests/supportWords.ts.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { CaseCardView } from "../requests/supportWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { StaleNotice, Stopped, type CaseStop, type StaleCase } from "./Support.tsx";

function CaseCard({ card, onOpen }: { card: CaseCardView; onOpen: (caseId: string) => void }) {
  return (
    <Card testID={`case-card-${card.id}`}>
      {/* Heard as one, as Mes réservations' cards are. */}
      <View style={styles.words} accessible accessibilityLabel={card.spoken} testID={`case-card-${card.id}-words`}>
        <View style={styles.badges}>
          <Badge label={card.badge} testID={`case-card-${card.id}-state`} />
          {card.held ? <Badge label={card.held} testID={`case-card-${card.id}-held`} /> : null}
        </View>
        <Txt variant="section">
          {card.title.text}
          <Room />
        </Txt>
        {card.about.map((line, index) => (
          <Txt key={index} variant="sub">
            {line.text}
          </Txt>
        ))}
        <Txt variant="sub">{card.opened.text}</Txt>
      </View>
      <Button
        kind="secondary"
        label={tb("support.see")}
        spoken={tb("support.list.see", { reference: card.title.spoken })}
        onPress={() => {
          onOpen(card.id);
        }}
        testID={`case-card-${card.id}-open`}
      />
    </Card>
  );
}

export type MyCasesProps = {
  onBack: () => void;
  /** The buyer's cases as last read; null until the first answer. */
  list: { simulated: boolean; open: readonly CaseCardView[]; decided: readonly CaseCardView[] } | null;
  /** Nothing to show, and why. */
  stopped: CaseStop | null;
  stale: StaleCase | null;
  onOpen: (caseId: string) => void;
  onContact: () => void;
};

/** B30 / Mes dossiers. */
export function MyCases({ onBack, list, stopped, stale, onOpen, onContact }: MyCasesProps) {
  const parts = list
    ? ([
        ["open", list.open],
        ["decided", list.decided],
      ] as const)
    : [];
  return (
    <Screen
      title={tb("support.pageTitle")}
      onBack={onBack}
      backLabel={tb("reserve.backMe")}
      tabbed
      testID="my-cases"
      dock={<Button label={tb("support.contactTitle")} onPress={onContact} testID="my-cases-contact" />}
    >
      {list?.simulated ? <Simulated /> : null}
      <Txt variant="title">{tb("support.list.title")}</Txt>
      {stale ? <StaleNotice stale={stale} failed={tb("support.list.failed")} id="my-cases-stale" /> : null}
      {stopped ? (
        <Stopped
          stopped={stopped}
          loading={tb("support.list.loading")}
          failed={tb("support.list.failed")}
          id="my-cases"
        />
      ) : null}
      {list && list.open.length + list.decided.length === 0 ? (
        <StatusCard icon="message" title={tb("support.list.noneTitle")} testID="my-cases-none">
          <Txt>{tb("support.list.noneBody")}</Txt>
        </StatusCard>
      ) : null}
      {parts.map(([part, cards]) =>
        cards.length > 0 ? (
          <View key={part} style={styles.part} testID={`my-cases-${part}`}>
            <Txt variant="section">{tb(`support.list.${part}`)}</Txt>
            {cards.map((card) => (
              <CaseCard key={card.id} card={card} onOpen={onOpen} />
            ))}
          </View>
        ) : null,
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  part: { gap: 16 },
  words: { gap: 8 },
});
