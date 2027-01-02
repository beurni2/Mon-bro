// The Plans d'achat a shop could answer (Stage 7, slice 6; M23; ADR-114), as the founder approved them on 2 January 2027
// (docs/plans/stage-7-app.md, section 5, drawings 9 and 10), for what handoff 9's F12 and F13 say:
// - `WantedCards`, on Accueil under « Demandes de clients », in a part of its own (T66): the product, « Prix souhaité », and
//   how many buyers can collect in the shop's zone.
// - `ShopWantedPage`: what people want, « Prix souhaité » on pale coral (KD7, T49), how many can come, on forest, then the
//   other zones when they're asked for, and that each decides alone. One button at the foot: a new Plan d'offre, or the one
//   that runs already. With several products that fit, the one to offer is chosen first.
// Every word comes from src/pro/wantedWords.ts or the strings.
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { ShopWantedView, WantedCardView, WantedChoice } from "../pro/wantedWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, StatusCard, useStacked } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Growing } from "../ui/Growing.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, EntryPhotos, entryPhotoSpoken } from "./Find.tsx";
import { Fact } from "./PlanParts.tsx";
import { Dock, ProStalePanel, Refreshing, type ProStale } from "./Pro.tsx";
import { Problems, type Stopped } from "./Register.tsx";

/** One on Accueil, the whole card its way there, heard as one. */
function WantedCard({ card, onOpen }: { card: WantedCardView; onOpen: () => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={[card.spoken, entryPhotoSpoken(card.entry)].filter(Boolean).join(". ")}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
      testID={`wanted-${card.id}`}
    >
      <Card>
        <View style={styles.head}>
          {stacked ? null : <EntryPhoto entry={card.entry} size="row" quiet />}
          <View style={styles.words}>
            <Txt variant="strong">
              {card.title}
              <Room />
            </Txt>
            <Txt variant="sub">{card.line}</Txt>
          </View>
          <Icon name="forward" color={color.ink} />
        </View>
        <Fact icon="person" said={{ text: card.buyers, spoken: card.buyers }} />
        {card.answered ? <Badge label={card.answered} testID={`wanted-${card.id}-answered`} /> : null}
      </Card>
    </Pressable>
  );
}

export type WantedCardsProps = {
  /** Null until the first answer. */
  cards: readonly WantedCardView[] | null;
  failed: { retry: () => void } | null;
  onOpen: (id: string) => void;
};

/** « Plans d'achat » on Accueil: nothing when there are none. */
export function WantedCards({ cards, failed, onOpen }: WantedCardsProps) {
  if (!failed && !cards?.length) return null;
  return (
    <>
      <Txt variant="section" accessibilityRole="header" testID="wanteds">
        {tp("wanted.title")}
      </Txt>
      {failed ? (
        <StatusCard icon="warning" title={tp("wanted.unread")} testID="wanteds-failed">
          <Link label={tp("stopped.retry")} role="button" chevron onPress={failed.retry} testID="wanteds-retry" />
        </StatusCard>
      ) : null}
      {cards ? (
        <Growing total={cards.length}>
          {(shown) =>
            cards.slice(0, shown).map((card) => (
              <WantedCard
                key={card.id}
                card={card}
                onOpen={() => {
                  onOpen(card.id);
                }}
              />
            ))
          }
        </Growing>
      ) : null}
    </>
  );
}

export type ShopWantedPageProps = {
  header: ReactNode;
  /** Null until it's read, or when it can't be. */
  view: ShopWantedView | null;
  /** It's over, or not this shop's to answer (T7). */
  gone: { onHome: () => void } | null;
  stopped: Stopped | null;
  stale: ProStale | null;
  /** When what's shown was read, while an older copy is read again. */
  refreshing: string | null;
  /** The product chosen among those that fit. */
  chosen: string | null;
  onChoose: (registration: string) => void;
  /** For whoever may publish there (T20); null for who only reads. */
  answer: {
    onCreate: (registration: string) => void;
    onPropose: (campaignId: string) => void;
    busy: boolean;
    /** What the last press came to; `said`, once each. */
    notice: { text: string; said: string } | null;
    /** The server asked them to wait. */
    waiting: boolean;
    offline: boolean;
  } | null;
  /** To its own Plan d'offre, for whoever may read it. */
  onPlan: ((campaignId: string) => void) | null;
  /** The zones are shown as the page opens (the Lab). */
  open?: boolean;
};

/** « 38 acheteurs peuvent retirer à Gounghin, sur 47 intéressés ». */
const Buyers = ({ view }: { view: ShopWantedView }) => (
  <View accessible accessibilityLabel={`${view.count} ${view.here}`} style={styles.buyers} testID="wanted-buyers">
    <Txt variant="amount" tone="cream">
      {view.count}
      <Room />
    </Txt>
    <Txt tone="cream">{view.here}</Txt>
  </View>
);

function Zones({ zones, open }: { zones: ShopWantedView["zones"]; open: boolean }) {
  const [shown, setShown] = useState(open);
  if (zones.length === 0) return null;
  return (
    <View>
      <Link
        label={tp(shown ? "wanted.one.hide" : "wanted.one.zones")}
        role="button"
        expanded={shown}
        onPress={() => {
          setShown(!shown);
        }}
        testID="wanted-zones"
      />
      {shown ? (
        <Card testID="wanted-zones-list">
          {zones.map(({ id, name, count }) => (
            <View key={id} accessible accessibilityLabel={`${name}, ${count}`} style={styles.zone}>
              <Txt style={styles.name}>{name}</Txt>
              <Txt variant="strong">
                {count}
                <Room />
              </Txt>
            </View>
          ))}
          <Txt variant="sub">{tp("wanted.one.overlap")}</Txt>
        </Card>
      ) : null}
    </View>
  );
}

/** The one button: what the chosen product answers with. */
function AnswerDock({ choice, answer }: { choice: WantedChoice; answer: NonNullable<ShopWantedPageProps["answer"]> }) {
  const { registration, act, plan } = choice;
  if (act === "create")
    return (
      <Dock>
        <Button
          label={tp("wanted.one.create")}
          onPress={() => {
            answer.onCreate(registration);
          }}
          testID="wanted-create"
        />
      </Dock>
    );
  const why = answer.offline ? tp("wanted.one.offline") : answer.waiting ? answer.notice?.text : undefined;
  return (
    <Dock>
      <Button
        label={tp("wanted.one.propose")}
        busy={answer.busy}
        busyLabel={tp("wanted.one.proposing")}
        {...(why ? { hint: why, disabled: true } : {})}
        onPress={() => {
          if (plan) answer.onPropose(plan);
        }}
        testID="wanted-propose"
      />
    </Dock>
  );
}

/** M23 · Répondre, Demande par zone and Proposition publiée. */
export function ShopWantedPage(props: ShopWantedPageProps) {
  const { header, view, gone, stopped, stale, answer, onPlan } = props;
  const choice = view?.choices.find((one) => one.registration === props.chosen) ?? view?.choices[0] ?? null;
  const answers = view?.answer ?? null;
  const running = answers === null && answer && choice?.act === "stopped" ? choice.plan : null;
  const dock =
    answers !== null ? (
      onPlan ? (
        <Dock>
          <Button
            label={tp("wanted.one.see")}
            onPress={() => {
              onPlan(answers);
            }}
            testID="wanted-see"
          />
        </Dock>
      ) : undefined
    ) : choice && answer && choice.act !== "stopped" ? (
      <AnswerDock choice={choice} answer={answer} />
    ) : undefined;
  return (
    <Screen
      testID={view ? "wanted" : gone ? "wanted-gone" : "wanted-waiting"}
      tabbed
      header={header}
      {...(dock ? { dock } : {})}
    >
      {stale ? <ProStalePanel stale={stale} id="wanted" /> : <Refreshing since={props.refreshing} id="wanted" />}
      {stopped ? <Problems stopped={stopped} id="wanted" /> : null}
      {gone ? (
        <>
          <Txt variant="strong">{tp("wanted.one.gone")}</Txt>
          <Button kind="secondary" label={tp("wanted.one.back")} onPress={gone.onHome} testID="wanted-home" />
        </>
      ) : null}
      {view ? (
        <>
          <News said={answers}>
            <StatusCard icon="check" edge="confirmed" title={tp("wanted.answered")} testID="wanted-answered">
              <Txt>{tp("wanted.one.answeredBody")}</Txt>
            </StatusCard>
          </News>
          <News said={answers === null ? (answer?.notice?.said ?? null) : null}>
            <StatusCard icon="warning" edge="warn" title={answer?.notice?.text ?? ""} testID="wanted-notice" />
          </News>
          <EntryPhotos entry={view.entry} size="card" />
          <View>
            <Txt variant="section" accessibilityRole="header">
              {view.entry.title}
              <Room />
            </Txt>
            <Txt variant="sub">{view.terms}</Txt>
            <Txt variant="sub">{view.by}</Txt>
          </View>
          <View
            accessible
            accessibilityLabel={`${tp("wanted.one.desired")}, ${view.desired.spoken}`}
            style={styles.desired}
            testID="wanted-desired"
          >
            <Txt style={styles.name}>{tp("wanted.one.desired")}</Txt>
            <Txt variant="amount">
              {view.desired.text}
              <Room />
            </Txt>
          </View>
          <Buyers view={view} />
          {answers === null && answer && view.choices.length > 1 ? (
            <View accessibilityRole="radiogroup" testID="wanted-products">
              <Txt variant="section" accessibilityRole="header">
                {tp("wanted.one.products")}
              </Txt>
              {view.choices.map((one) => (
                <RadioRow
                  key={one.registration}
                  label={one.title}
                  line={one.line}
                  checked={one === choice}
                  disabled={answer.busy}
                  onPress={() => {
                    props.onChoose(one.registration);
                  }}
                  testID={`wanted-product-${one.registration}`}
                />
              ))}
            </View>
          ) : null}
          {running ? (
            <StatusCard icon="info" title={tp("wanted.one.stopped")} testID="wanted-stopped">
              {onPlan ? (
                <Link
                  label={tp("wanted.one.see")}
                  chevron
                  onPress={() => {
                    onPlan(running);
                  }}
                  testID="wanted-see"
                />
              ) : null}
            </StatusCard>
          ) : null}
          <Zones zones={view.zones} open={props.open ?? false} />
          <Txt>{tp("wanted.one.alone")}</Txt>
          {answers === null && answer?.offline && choice?.act === "propose" ? (
            <Txt variant="sub" testID="wanted-offline">
              {tp("wanted.one.offline")}
            </Txt>
          ) : null}
        </>
      ) : null}
      {view || gone || stopped ? null : <Txt variant="sub">{tp("loading")}</Txt>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  words: { flex: 1, gap: 2 },
  name: { flexShrink: 1 },
  // Pale coral is a Plan d'achat's ground (KD7): a price hoped for, never one for sale.
  desired: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
    backgroundColor: color.coralSoft,
    borderRadius: radius.control,
    padding: 14,
  },
  buyers: { backgroundColor: color.forest, borderRadius: radius.card, padding: 16, gap: 4 },
  zone: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: hairline.card,
  },
});
