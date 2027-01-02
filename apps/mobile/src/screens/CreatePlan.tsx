// B32 · Créer un Plan d'achat (Stage 7, slice 4; ux §09; spec §7, §29; T12, T28, T29, T51, T71; ADR-114: today's parts, for
// what handoff 9's F02 to F04 say; docs/plans/stage-7-app-create.md):
// - its product, found in the catalogue;
// - « Un plan existe déjà », those of their zones for the same product, before anything is typed;
// - one page to fill: what the product leaves open, its condition, « Prix souhaité », where to collect it; what everyone
//   will read; « Publier le Plan d'achat », with that nothing is paid;
// - the zones, for this plan alone.
// Nothing is decided here: src/plans/CreateFlow.tsx holds it all.
import { formatAmount } from "@monbro/domain/format";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";

import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { zonesText } from "../daily/dayWords.ts";
import type { WantedLineView } from "../plans/buyingWords.ts";
import {
  budgetEdited,
  budgetGrouped,
  CURRENCY,
  MOST_BUDGET,
  type Condition,
  type SchemaAttribute,
  type Terms,
} from "../requests/terms.ts";
import { useAnnounceRefusal, useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Segment } from "../ui/Segment.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { BuyingPlanTile } from "./BuyingPlan.tsx";
import { OpenAttribute } from "./Compose.tsx";
import { Stopped, type DayStopped } from "./Daily.tsx";
import { EntryRow, ProductLines } from "./Find.tsx";
import { ZoneBoxes, type ZoneBoxesProps } from "./Places.tsx";
import { WordsField } from "./Voice.tsx";

/** The contract's longest search. */
const MOST_WORDS = 100;

export type CreateFindProps = {
  onBack: () => void;
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  /** Best match first; null before a search, and while it's read. */
  results: readonly BuyerEntry[] | null;
  /** More than a page's answers: the words can say more. */
  capped: boolean;
  stopped: DayStopped | null;
  onChoose: (entry: BuyerEntry) => void;
  /** « Proposer ce produit »; null for a guest, who reads that it needs an account. */
  onSuggest: (() => void) | null;
  /** The plan they were writing. */
  resume: { title: string; onPress: () => void } | null;
};

export function CreateFind({
  onBack,
  words,
  onWords,
  onSearch,
  results,
  capped,
  stopped,
  onChoose,
  onSuggest,
  resume,
}: CreateFindProps) {
  const none = results?.length === 0;
  return (
    <Screen
      title={tb("buying.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      dock={
        none && onSuggest ? (
          <Button label={tb("find.suggest")} onPress={onSuggest} testID="create-plan-suggest" />
        ) : undefined
      }
      testID="create-plan-find"
    >
      <View style={styles.major}>
        <Txt variant="title" accessibilityRole="header">
          {tb("buying.create.find")}
        </Txt>
        {results === null ? <Txt variant="sub">{tb("buying.create.findHint")}</Txt> : null}
      </View>
      <WordsField
        label={tb("buying.create.product")}
        words={words}
        onWords={onWords}
        onSearch={onSearch}
        maxLength={MOST_WORDS}
        search={{ held: stopped?.kind === "loading" }}
        testID="create-plan-words"
      />
      {resume && results === null && !stopped ? (
        <Card testID="create-plan-draft">
          <RowLink
            title={tb("buying.create.resume")}
            line={resume.title}
            spoken={tb("buying.create.resumeSpoken", { title: resume.title })}
            onPress={resume.onPress}
            testID="create-plan-resume"
          />
        </Card>
      ) : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("find.loading")} failed={tb("find.failedTitle")} /> : null}
      {none ? (
        <View accessibilityLiveRegion="polite" style={styles.major} testID="create-plan-none">
          <Txt variant="section">{tb("find.noneTitle")}</Txt>
          <Txt>{tb("find.noneBody")}</Txt>
          {onSuggest ? null : <Txt>{tb("buying.create.suggestGuest")}</Txt>}
        </View>
      ) : null}
      {results?.map((entry) => (
        <EntryRow key={entry.id} entry={entry} onChoose={onChoose} />
      ))}
      {results && capped ? (
        <StatusCard icon="info" title={tb("find.cappedTitle", { count: results.length })} testID="create-plan-capped">
          <Txt>{tb("find.cappedBody")}</Txt>
        </StatusCard>
      ) : null}
    </Screen>
  );
}

/** Before the page can be filled: what's being read, why it can't be, or that no plan can be made for this product. */
export function CreateWaiting({
  onBack,
  stopped,
  onAnother,
}: {
  onBack: () => void;
  stopped: DayStopped | "gone" | "noPhoto";
  onAnother: () => void;
}) {
  const over = stopped === "gone" || stopped === "noPhoto";
  return (
    <Screen
      title={tb("buying.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      dock={
        over ? (
          <Button label={tb("buying.create.another")} onPress={onAnother} testID="create-plan-another" />
        ) : undefined
      }
      testID="create-plan-waiting"
    >
      {stopped === "gone" ? (
        <StatusCard icon="info" title={tb("buying.create.gone")} testID="create-plan-gone" />
      ) : stopped === "noPhoto" ? (
        <StatusCard icon="info" title={tb("buying.create.noPhoto")} testID="create-plan-no-photo">
          <Txt>{tb("buying.create.noPhotoBody")}</Txt>
        </StatusCard>
      ) : (
        <Stopped stopped={stopped} loading={tb("buying.create.loading")} failed={tb("buying.create.failed")} />
      )}
    </Screen>
  );
}

/** « Un plan existe déjà » (ai §9.2): nobody joins one without opening it and asking to. */
export function CreateExists({
  onBack,
  plans,
  own,
  onOpen,
  onMine,
}: {
  onBack: () => void;
  plans: readonly WantedLineView[];
  /** One is theirs: there's no second (FQ179). */
  own: boolean;
  onOpen: (id: string) => void;
  onMine: () => void;
}) {
  const several = plans.length > 1;
  return (
    <Screen
      title={tb("buying.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      dock={
        own ? undefined : (
          <Button kind="secondary" label={tb("buying.create.mine")} onPress={onMine} testID="create-plan-mine" />
        )
      }
      testID="create-plan-exists"
    >
      <View style={styles.major}>
        <Txt variant="title" accessibilityRole="header">
          {tb(own ? "buying.create.own" : several ? "buying.create.existsSeveral" : "buying.create.exists")}
        </Txt>
        <Txt>
          {tb(own ? "buying.create.ownBody" : several ? "buying.create.existsSeveralBody" : "buying.create.existsBody")}
        </Txt>
      </View>
      {plans.map((plan) => (
        <BuyingPlanTile key={plan.id} plan={plan} onOpen={onOpen} />
      ))}
    </Screen>
  );
}

/** What the page refused when « Publier » was pressed. */
export type CreateErrors = {
  /** The open attributes with no answer that reads. */
  answers: readonly string[];
  price: "zero" | "whole" | "tooBig" | null;
  zones: boolean;
  name: "missing" | "refused" | null;
};
export const NO_ERRORS: CreateErrors = { answers: [], price: null, zones: false, name: null };

export type CreateFormProps = {
  onBack: () => void;
  entry: BuyerEntry;
  /** « Sac de 25 kg », « Toutes marques ». */
  line: string;
  onChange: () => void;
  /** What a family requires and doesn't say: each is answered. */
  open: readonly SchemaAttribute[];
  answers: Terms["answers"];
  onAnswers: (answers: Terms["answers"]) => void;
  conditions: readonly Condition[];
  condition: Condition;
  onCondition: (condition: Condition) => void;
  desired: string;
  onDesired: (text: string) => void;
  zones: readonly string[];
  onZones: () => void;
  /** As everyone will read it; null for a guest, and while the account has none. */
  name: string | null;
  /** The account has no name yet, or one that can't be shown: it's asked here. */
  ask: { value: string; onName: (name: string) => void } | null;
  errors: CreateErrors;
  attempt: number;
  /** What the last press came to; `said`, once each. */
  notice: { title: string; body: string | null; said: string; onSee: (() => void) | null } | null;
  /** A plan for the same product, in a zone added here. */
  also: { onPress: () => void } | null;
  /** Why the button waits; null when it doesn't. */
  waits: string | null;
  busy: boolean;
  onPublish: () => void;
};

const priceError = (price: CreateErrors["price"]) =>
  price === "zero"
    ? tb("compose.budgetZero")
    : price === "whole"
      ? tb("compose.budgetWhole", { currency: CURRENCY })
      : price === "tooBig"
        ? tb("compose.budgetTooBig", { amount: formatAmount(MOST_BUDGET) })
        : undefined;

export function CreateForm(props: CreateFormProps) {
  const { entry, errors, attempt, answers, zones, ask, notice, also, waits } = props;
  const firstAnswer = errors.answers[0];
  const shown = budgetGrouped(props.desired);
  const zonesBlock = useRef<Focusable>(null);
  const zonesFirst = errors.zones && firstAnswer === undefined && errors.price === null;
  useFocusOnAttempt(attempt, zonesFirst, null, zonesBlock);
  useAnnounceRefusal(errors.zones ? "zones" : null, tb("buying.create.zonesMissing"), attempt, zonesFirst);
  return (
    <Screen
      title={tb("buying.title")}
      onBack={props.onBack}
      backLabel={tb("daily.back")}
      dock={
        <>
          {also ? (
            <Link
              label={tb("buying.create.alsoOne")}
              role="button"
              chevron
              onPress={also.onPress}
              testID="create-plan-also"
            />
          ) : null}
          <Txt variant="sub" style={styles.centred} testID="create-plan-waits">
            {waits ?? tb("buying.create.free")}
          </Txt>
          <Button
            label={tb("buying.create.publish")}
            hint={waits ?? tb("buying.create.free")}
            disabled={waits !== null}
            busy={props.busy}
            busyLabel={tb("buying.create.publishing")}
            onPress={props.onPublish}
            testID="create-plan-publish"
          />
        </>
      }
      testID="create-plan"
    >
      <News said={notice?.said ?? null}>
        <StatusCard icon="warning" title={notice?.title ?? ""} edge="warn" testID="create-plan-notice">
          {notice?.body ? <Txt>{notice.body}</Txt> : null}
          {notice?.onSee ? (
            <Button
              kind="secondary"
              label={tb("buying.create.limitSee")}
              onPress={notice.onSee}
              testID="create-plan-see"
            />
          ) : null}
        </StatusCard>
      </News>
      <Card testID="create-plan-product">
        <ProductLines entry={entry} line={props.line} />
        <Link
          label={tb("buying.create.change")}
          accessibilityLabel={tb("buying.create.changeSpoken")}
          role="button"
          onPress={props.onChange}
          testID="create-plan-change"
        />
      </Card>
      {props.open.map((attribute) => (
        <OpenAttribute
          key={attribute.key}
          attribute={attribute}
          answers={answers}
          requirable={false}
          needed
          unanswered={errors.answers.includes(attribute.key) && answers[attribute.key] === undefined}
          onAnswers={props.onAnswers}
          first={attribute.key === firstAnswer}
          attempt={attempt}
        />
      ))}
      <View style={styles.stack}>
        <Txt variant="strong">{tb("compose.condition")}</Txt>
        {props.conditions.length > 1 ? (
          <Segment
            options={props.conditions.map((of) => ({ of, label: tb(`compose.conditions.${of}`) }))}
            chosen={props.condition}
            onChoose={props.onCondition}
            radio={tb("compose.condition")}
            testID="create-plan-condition"
          />
        ) : (
          <Txt testID="create-plan-condition-only">{tb(`compose.conditions.${props.condition}`)}</Txt>
        )}
      </View>
      <TextField
        label={tb("buying.desired")}
        value={shown}
        onChange={(text) => {
          props.onDesired(budgetEdited(shown, text));
        }}
        keyboardType="number-pad"
        returnKeyType="done"
        suffix={CURRENCY}
        hint={tb("buying.create.desiredHint")}
        hintWithError
        error={priceError(errors.price)}
        focusOnError={firstAnswer === undefined}
        attempt={attempt}
        testID="create-plan-price"
      />
      <View style={styles.stack} ref={zonesBlock}>
        <Txt variant="strong">{tb("buying.create.where")}</Txt>
        <Card>
          <RowLink
            title={zones.length === 0 ? tb("buying.create.chooseZones") : zonesText(zones)}
            spoken={
              zones.length === 0
                ? tb("buying.create.chooseZones")
                : tb("buying.create.zones", { zones: zones.join(", ") })
            }
            onPress={props.onZones}
            alone
            testID="create-plan-zones"
          />
        </Card>
        {errors.zones ? (
          <Txt variant="sub" tone="critical" testID="create-plan-zones-error">
            {tb("buying.create.zonesMissing")}
          </Txt>
        ) : null}
      </View>
      {ask ? (
        <TextField
          label={tb("buying.create.name")}
          value={ask.value}
          onChange={ask.onName}
          maxLength={60}
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="done"
          error={
            errors.name === "missing"
              ? tb("buying.create.nameMissing")
              : errors.name === "refused"
                ? tb("prefs.nameRefused")
                : undefined
          }
          focusOnError={firstAnswer === undefined && errors.price === null && !errors.zones}
          attempt={attempt}
          testID="create-plan-name"
        />
      ) : null}
      <StatusCard icon="person" title={tb("buying.create.see")} testID="create-plan-seen">
        <Txt>
          {props.name === null ? tb("buying.create.seeUnnamed") : tb("buying.create.seeNamed", { name: props.name })}
        </Txt>
      </StatusCard>
      <Txt variant="sub">{tb("buying.create.fixed")}</Txt>
    </Screen>
  );
}

export type CreateZonesProps = {
  onBack: () => void;
  stopped: DayStopped | null;
  boxes: Omit<ZoneBoxesProps, "id" | "stopped" | "listInCard">;
  onSave: () => void;
};

/** « Où veux-tu le retirer ? »: their city's open zones; Mes zones stay as they are (T18). */
export function CreateZones({ onBack, stopped, boxes, onSave }: CreateZonesProps) {
  const count = boxes.selected.length;
  return (
    <Screen
      title={tb("buying.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      plain
      dock={
        <>
          {boxes.zones && count === 0 ? (
            <Txt variant="sub" style={styles.centred} testID="create-plan-zones-waits">
              {tb("buying.create.zonesMissing")}
            </Txt>
          ) : null}
          <Button
            label={tb(count === 1 ? "buying.create.saveZone" : "buying.create.saveZones")}
            {...(count === 0 ? { hint: tb("buying.create.zonesMissing") } : {})}
            disabled={boxes.zones === null || count === 0}
            onPress={onSave}
            testID="create-plan-zones-save"
          />
        </>
      }
      testID="create-plan-zones-page"
    >
      <View style={styles.major}>
        <Txt variant="title" accessibilityRole="header">
          {tb("buying.create.where")}
        </Txt>
        <Txt variant="sub">{tb("buying.create.whereBody")}</Txt>
      </View>
      {stopped ? <Stopped stopped={stopped} loading={tb("prefs.loading")} failed={tb("prefs.offlineTitle")} /> : null}
      {boxes.zones ? <ZoneBoxes {...boxes} stopped={false} id="create-plan" /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  major: { gap: 6 },
  stack: { gap: 8 },
  centred: { textAlign: "center" },
});
