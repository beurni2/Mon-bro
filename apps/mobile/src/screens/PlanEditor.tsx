// M13 · A shop creates a Plan d'offre (Stage 6, slice 7; ux §16; spec §10; docs/plans/stage-6-app-editor.md), as
// handoff 8's F12 to F14 draw it, with the differences of docs/design/handoff-8/check.md: the first price's « 1 » is
// written, not typed (D11); the deposit, the end and the days to collect are fields (D12); a one-line name keeps no empty
// room under it (D3). Two pages since the founder's « Build it as drawn » (ADR-108;
// docs/plans/stage-6-app-pro-shop-page.md), each with one thing to do at its foot, and three around them: which product, why not
// yet, and the plan published. The flow is src/pro/PlanEditorFlow.tsx; every word that isn't a label comes from
// src/pro/planForm.ts and src/pro/planEdition.ts.
import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { PlanReadiness } from "../api/branchPlans.ts";
import { tp } from "../copy/index.ts";
import type { EditionView, HeldView, PublishedView } from "../pro/planEdition.ts";
import { severalEach, type DayChoice, type PlanErrors, type PlanFields, type PlanRow } from "../pro/planForm.ts";
import type { Answering } from "../pro/wantedWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { useAnnounce, useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Notice, StatusCard, useStacked } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Segment } from "../ui/Segment.tsx";
import { TextField } from "../ui/TextField.tsx";
import { touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { CURRENCY } from "./Offers.tsx";
import { Simulated } from "./Payments.tsx";
import { Dock } from "./Pro.tsx";
import { CardHead, type CardView } from "./Products.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** Which of a branch's products the plan is for. */
export type PlanProductsProps = {
  header: ReactNode;
  items: readonly { registration: string; title: string; line: string; begun: "written" | "sent" | null }[];
  onPick: (registration: string) => void;
  onProducts: () => void;
  offline: boolean;
};

export function PlanProducts({ header, items, onPick, onProducts, offline }: PlanProductsProps) {
  return (
    <Screen testID="plan-products" tabbed header={header}>
      <Txt variant="title">{tp("plans.pick.title")}</Txt>
      {items.length === 0 ? (
        <>
          <Txt>{tp("plans.pick.none")}</Txt>
          <Link label={tp("plans.pick.products")} onPress={onProducts} chevron testID="plan-to-products" />
        </>
      ) : (
        <View>
          {items.map(({ registration, title, line, begun }) => (
            <RowLink
              key={registration}
              title={title}
              line={line}
              more={begun && tp(`plans.pick.${begun}`)}
              onPress={() => {
                onPick(registration);
              }}
              testID={`plan-product-${registration}`}
            />
          ))}
        </View>
      )}
      <Offline offline={offline} />
    </Screen>
  );
}

/** Why there's no plan to create now: the shop's own reasons, or the product's (`photo`, `sold`; FQ67). */
export type PlanWaitsProps = {
  header: ReactNode;
  why: NonNullable<PlanReadiness["waits"]> | "photo" | "sold" | "planned";
  missing: PlanReadiness["missing"];
  zone: string;
  /** « Compte de versement », for whoever may read it, when it's what is missing. */
  onAccount: (() => void) | null;
  onProducts: (() => void) | null;
  /** To the plan that already sells the product. */
  onPlans: (() => void) | null;
};

const WAITS_TITLES: Partial<Record<PlanWaitsProps["why"], Parameters<typeof tp>[0]>> = {
  photo: "plans.waits.photoTitle",
  sold: "plans.waits.soldTitle",
  planned: "plans.waits.plannedTitle",
};

export function PlanWaits({ header, why, missing, zone, onAccount, onProducts, onPlans }: PlanWaitsProps) {
  return (
    <Screen testID="plan-waits" tabbed header={header}>
      <Txt variant="title">{tp("plans.create")}</Txt>
      <StatusCard icon="info" title={tp(WAITS_TITLES[why] ?? "plans.waits.title")} testID={`plan-waits-${why}`}>
        {why === "checks" ? (
          <>
            {missing.length > 0 ? <Txt>{tp("plans.waits.missing")}</Txt> : null}
            {missing.map((one) => (
              <Txt key={one} variant="strong">
                {tp(`plans.waits.check.${one}`)}
              </Txt>
            ))}
          </>
        ) : why === "sold" || why === "planned" ? (
          <Txt>{tp(`plans.waits.${why}`, { zone })}</Txt>
        ) : (
          <Txt>{tp(`plans.waits.${why}`)}</Txt>
        )}
      </StatusCard>
      {onAccount && missing.includes("settlement_identity") ? (
        <Link label={tp("plans.waits.account")} onPress={onAccount} chevron testID="plan-to-account" />
      ) : null}
      {onProducts ? (
        <Link label={tp("plans.pick.products")} onPress={onProducts} chevron testID="plan-to-products" />
      ) : null}
      {onPlans ? <Link label={tp("plans.waits.plans")} onPress={onPlans} chevron testID="plan-to-plans" /> : null}
    </Screen>
  );
}

type Page = {
  header: ReactNode;
  fields: PlanFields;
  onChange: (patch: Partial<PlanFields>) => void;
  errors: PlanErrors;
  /** The page's count of presses: a refused one puts the focus on its first field to correct. */
  attempt: number;
  busy: boolean;
  /** The server didn't answer: the form stays, and « Continuer » asks it again. */
  stopped: Stopped | null;
  refusal: string | undefined;
  offline: boolean;
  /** What the shop's own words filled here, and what they left to write (src/pro/planSaid.ts). */
  said: string | null;
  /** The Plan d'achat it answers (src/pro/wantedWords.ts); null for one on its own. */
  answering: Answering | null;
  /** « Publier sans y répondre ». */
  onAlone: () => void;
};

/** Which Plan d'achat it answers, or that the shop can't answer this one any more, with the way to publish without it. */
const Answers = ({ answering, onAlone }: { answering: Answering | null; onAlone: (() => void) | null }) =>
  answering ? (
    <>
      <Notice
        icon={answering.over ? "warning" : "person"}
        testID={answering.over ? "plan-answers-over" : "plan-answers"}
      >
        {answering.text}
      </Notice>
      {onAlone && !answering.over ? (
        <Link label={tp("wanted.editor.without")} role="button" onPress={onAlone} testID="plan-alone" />
      ) : null}
    </>
  ) : null;

/** The words' part of a page, once they've been read: before what it's about. */
const FromWords = ({ said }: { said: string | null }) =>
  said ? (
    <Notice icon="info" testID="plan-said">
      {said}
    </Notice>
  ) : null;

const digits = (typed: string, most: number) => typed.replace(/\D/gu, "").slice(0, most);
/** A sum as typed, its groups included; nine digits at most, which the contract takes. */
const francs = (typed: string) =>
  typed
    .replace(/[\u00A0\u202F]/gu, " ")
    .replace(/[^0-9 ]/gu, "")
    .replace(/(\d(?: *\d){8}).*/u, "$1")
    .slice(0, 13);

function Next({ page, onNext }: { page: Page; onNext: () => void }) {
  return (
    <Dock>
      <Button
        label={tp("plans.next")}
        onPress={onNext}
        busy={page.busy}
        busyLabel={tp("plans.checking")}
        disabled={page.offline}
        testID="plan-next"
      />
    </Dock>
  );
}

export type PlanPiecesProps = Page & {
  /** Three drafts already: writing this one ends the oldest. */
  full: boolean;
  /** The plan's money isn't real: said beside the prices (T44). */
  simulated: boolean;
  card: CardView;
  condition: string;
  /** « 38 libres en stock ». */
  free: string;
  /** Another price may be added, or the last taken away. */
  canAdd: boolean;
  canRemove: boolean;
  /** The first price, which « Tout le prix » takes now, once it's typed. */
  highest: Said | null;
  /** What a deposit may be, once the lowest price allows one (FQ132). */
  depositHint: string | null;
  /** « Dire mes conditions avec mes mots ». */
  onSay: () => void;
  /** Whether the page is the one looked at: what the words did is said to nobody elsewhere. */
  focused: boolean;
  onNext: () => void;
};

/** The first of a page's errors, in its order: it takes the focus. */
function firstOf({ places, each, rows, table, upfront, deposit }: PlanErrors): string | null {
  if (places ?? each) return places ? "places" : "each";
  const row = rows.findIndex((one) => one.from ?? one.price);
  if (row >= 0) return `${String(row)}.${rows[row]?.from ? "from" : "price"}`;
  return table ? "table" : upfront ? "upfront" : deposit ? "deposit" : null;
}

function PriceRow({
  row,
  index,
  errors,
  first,
  attempt,
  onRow,
}: {
  row: PlanRow;
  index: number;
  errors: { from?: string | undefined; price?: string | undefined };
  first: string | null;
  attempt: number;
  onRow: (patch: Partial<PlanRow>) => void;
}) {
  const stacked = useStacked();
  const number = String(index + 1);
  const half = stacked ? undefined : styles.half;
  return (
    <View style={stacked ? styles.stack : styles.columns} testID={`plan-row-${number}`}>
      <View style={half}>
        {index === 0 ? (
          <>
            {stacked ? <Txt variant="strong">{tp("plans.prices.pieces")}</Txt> : null}
            <View style={styles.first}>
              <Txt testID="plan-from-1">{tp("plans.prices.first")}</Txt>
            </View>
          </>
        ) : (
          <TextField
            label={tp("plans.prices.pieces")}
            labelHeard={!stacked}
            spoken={tp("plans.prices.fromSpoken", { number })}
            prefix={tp("plans.prices.from")}
            value={row.from}
            onChange={(typed) => {
              onRow({ from: digits(typed, 5) });
            }}
            keyboardType="number-pad"
            error={errors.from}
            attempt={attempt}
            focusOnError={first === `${String(index)}.from`}
            testID={`plan-from-${number}`}
          />
        )}
      </View>
      <View style={half}>
        <TextField
          label={tp("plans.prices.price")}
          labelHeard={!stacked}
          spoken={index === 0 ? tp("plans.prices.firstSpoken") : tp("plans.prices.priceSpoken", { number })}
          suffix={CURRENCY}
          value={row.price}
          onChange={(typed) => {
            onRow({ price: francs(typed) });
          }}
          keyboardType="number-pad"
          error={errors.price}
          attempt={attempt}
          focusOnError={first === `${String(index)}.price`}
          testID={`plan-price-${number}`}
        />
      </View>
    </View>
  );
}

/** F12 and F13 on one page (ADR-108): the pieces, the prices, and what's paid now. */
export function PlanPieces(props: PlanPiecesProps) {
  const { card, condition, fields, errors, attempt, onChange, highest } = props;
  const stacked = useStacked();
  const first = firstOf(errors);
  const { rows, upfront } = fields;
  const difference = severalEach(fields) ? "plans.prices.differenceEach" : "plans.prices.difference";
  // The words' answer, said as the page comes back.
  useAnnounce(props.said, props.said ?? undefined, props.focused);
  return (
    <Screen testID="plan-pieces" tabbed header={props.header} dock={<Next page={props} onNext={props.onNext} />}>
      <Txt variant="title">{tp("plans.step")}</Txt>
      <CardHead card={{ ...card, line: [card.line, condition].filter(Boolean).join(" · ") }} />
      <Answers answering={props.answering} onAlone={props.onAlone} />
      {props.full ? (
        <Notice icon="info" testID="plan-full">
          {tp("plans.full")}
        </Notice>
      ) : null}
      <Link
        label={tp("plans.say.open")}
        onPress={props.onSay}
        disabled={props.offline || props.busy}
        role="button"
        chevron
        testID="plan-say"
      />
      <FromWords said={props.said} />
      <View style={stacked ? styles.stack : styles.columns}>
        <View style={stacked ? undefined : styles.half}>
          <TextField
            label={tp("plans.places")}
            value={fields.places}
            onChange={(typed) => {
              onChange({ places: digits(typed, 5) });
            }}
            keyboardType="number-pad"
            hint={props.free}
            error={errors.places}
            attempt={attempt}
            focusOnError={first === "places"}
            testID="plan-places"
          />
        </View>
        <View style={stacked ? undefined : styles.half}>
          <TextField
            label={tp("plans.each")}
            spoken={tp("plans.eachSpoken")}
            value={fields.each}
            onChange={(typed) => {
              onChange({ each: digits(typed, 3).replace(/^0+/u, "") });
            }}
            keyboardType="number-pad"
            error={errors.each}
            attempt={attempt}
            focusOnError={first === "each"}
            testID="plan-each"
          />
        </View>
      </View>
      <Txt variant="section">{tp("plans.prices.title")}</Txt>
      {props.simulated ? <Simulated /> : null}
      <View style={styles.stack}>
        {rows.map((row, index) => (
          <PriceRow
            key={index}
            row={row}
            index={index}
            errors={errors.rows[index] ?? {}}
            first={first}
            attempt={attempt}
            onRow={(patch) => {
              onChange({ rows: rows.map((one, at) => (at === index ? { ...one, ...patch } : one)) });
            }}
          />
        ))}
      </View>
      <Refused words={errors.table} first={first === "table"} attempt={attempt} />
      {props.canAdd || props.canRemove ? (
        <View style={styles.links}>
          {props.canAdd ? (
            <Link
              label={tp("plans.prices.add")}
              role="button"
              onPress={() => {
                onChange({ rows: [...rows, { from: "", price: "" }] });
              }}
              testID="plan-add-price"
            />
          ) : null}
          {props.canRemove ? (
            <Link
              label={tp("plans.prices.remove")}
              role="button"
              onPress={() => {
                onChange({ rows: rows.slice(0, -1) });
              }}
              testID="plan-remove-price"
            />
          ) : null}
        </View>
      ) : null}
      <View style={styles.choices}>
        <GroupTitle error={errors.upfront} first={first === "upfront"} attempt={attempt}>
          {tp("plans.prices.upfront")}
        </GroupTitle>
        <Segment
          radio={tp("plans.prices.upfront")}
          options={[
            { of: "deposit", label: tp("plans.prices.deposit") },
            { of: "full", label: tp("plans.prices.full") },
          ]}
          chosen={upfront === "" ? null : upfront}
          onChoose={(chosen) => {
            onChange({ upfront: chosen });
          }}
          testID="plan-upfront"
        />
        {errors.upfront ? (
          <Txt variant="sub" tone="critical">
            {errors.upfront}
          </Txt>
        ) : null}
        {upfront === "full" ? (
          <Txt
            variant="sub"
            {...(highest ? { accessibilityLabel: tp(difference, { amount: highest.spoken }) } : {})}
            testID="plan-difference"
          >
            {highest ? tp(difference, { amount: highest.text }) : tp("plans.prices.differenceNone")}
          </Txt>
        ) : null}
      </View>
      {upfront === "deposit" ? (
        <TextField
          label={tp(severalEach(fields) ? "plans.prices.amountEach" : "plans.prices.amount")}
          value={fields.deposit}
          onChange={(typed) => {
            onChange({ deposit: francs(typed) });
          }}
          keyboardType="number-pad"
          suffix={CURRENCY}
          hint={props.depositHint ?? undefined}
          error={errors.deposit}
          attempt={attempt}
          focusOnError={first === "deposit"}
          testID="plan-deposit"
        />
      ) : null}
      <Problems stopped={props.stopped} refusal={props.refusal} id="plan" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

/** A group of choices' title, which takes the focus when nothing was chosen (ux §03). */
function GroupTitle({
  children,
  error,
  first,
  attempt,
}: {
  children: string;
  error: string | undefined;
  first: boolean;
  attempt: number;
}) {
  const title = useRef<Focusable>(null);
  useFocusOnAttempt(attempt, first, title);
  return (
    <View
      ref={title}
      accessible
      accessibilityRole="header"
      accessibilityLabel={children}
      {...(error ? { accessibilityHint: error } : {})}
    >
      <Txt variant="section">{children}</Txt>
    </View>
  );
}

/** What's to correct that isn't a field's: said when a press finds it first. */
function Refused({ words, first, attempt }: { words: string | undefined; first: boolean; attempt: number }) {
  const line = useRef<Focusable>(null);
  useFocusOnAttempt(attempt, first, line);
  return words ? (
    <View ref={line} accessible accessibilityLabel={words}>
      <Txt variant="sub" tone="critical">
        {words}
      </Txt>
    </View>
  ) : null;
}

export type PlanDays = "end" | "from" | "until" | "warranty";
export type PlanPublishProps = Page & {
  /** « Boutique A · Gounghin », over the button that sets the pieces aside (ux §16; ADR-067). */
  place: string;
  simulated: boolean;
  warranties: readonly { value: string; label: string }[];
  /** Which list of days is open. */
  open: PlanDays | null;
  onOpen: (which: PlanDays | null) => void;
  endDays: readonly DayChoice[];
  /** Null until the plan has its last day. */
  collects: {
    from: string;
    until: string;
    /** « Du 5 décembre au 11 décembre ». */
    said: string;
    firstDays: readonly DayChoice[];
    lastDays: readonly DayChoice[];
  } | null;
  /** What buyers will read, for the terms as they are now; null while something is missing, or being checked. */
  edition: EditionView | null;
  checking: boolean;
  /** The server has said what it thinks of the terms as they are now. */
  read: boolean;
  /** To the first page, when something there is to correct. */
  onFix: (() => void) | null;
  /** A publication whose fate isn't known: which plan, and the same one goes again (T54). */
  held: HeldView | null;
  onPublish: () => void;
};

/** F14 · Conditions et aperçu. */
export function PlanPublish(props: PlanPublishProps) {
  const { fields, errors, attempt, onChange, open, collects, edition, held, onFix } = props;
  const first = (["endDay", "endTime", "pickupFrom", "pickupUntil", "warranty", "other"] as const).find(
    (one) => errors[one] !== undefined,
  );
  // The days follow the end by themselves: their two lists show once the shop asks for them, or has one to correct.
  const [collecting, setCollecting] = useState(false);
  // Once open for a correction, they stay open as it's made.
  if (collects && !collecting && (errors.pickupFrom ?? errors.pickupUntil)) setCollecting(true);
  const toFix = onFix && tp("plans.publish.elsewhere");
  useAnnounce(toFix ?? (edition ? "ready" : null), toFix ?? tp("plans.publish.ready"), !held);
  const toggle = (which: PlanDays) => () => {
    props.onOpen(open === which ? null : which);
  };
  return (
    <Screen
      testID="plan-publish"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Txt variant="sub" style={styles.centred} testID="plan-locked">
            {tp("plans.publish.locked", { place: props.place })}
          </Txt>
          <Button
            label={tp(held ? "plans.publish.again" : "plans.publish.send")}
            onPress={props.onPublish}
            busy={props.busy}
            busyLabel={tp("plans.publish.sending")}
            disabled={props.offline || (!held && (!props.read || onFix !== null))}
            testID="plan-send"
          />
        </Dock>
      }
    >
      {props.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp("plans.publish.title")}</Txt>
      {held ? (
        <>
          <Notice icon="clock" testID="plan-held">
            {tp("plans.publish.lost")}
          </Notice>
          <Answers answering={props.answering} onAlone={null} />
          <Held view={held} />
        </>
      ) : (
        <>
          <Answers answering={props.answering} onAlone={props.onAlone} />
          <FromWords said={props.said} />
          <Picker
            label={tp("plans.publish.endDay")}
            value={fields.endDay}
            options={props.endDays}
            disabled={props.busy}
            open={open === "end"}
            onOpen={toggle("end")}
            onChoose={(endDay) => {
              // The days to collect follow the end: those chosen for another one would be too early or too late.
              onChange({ endDay, pickupFrom: "", pickupUntil: "" });
              props.onOpen(null);
            }}
            placeholder={tp("plans.publish.pick")}
            error={errors.endDay}
            attempt={attempt}
            focusOnError={first === "endDay"}
            id="plan-end-day"
          />
          <TextField
            label={tp("plans.publish.endTime")}
            value={fields.endTime}
            onChange={(typed) => {
              onChange({ endTime: typed.replace(/\n/gu, "").slice(0, 8) });
            }}
            hint={tp("plans.publish.endTimeHint")}
            editable={!props.busy}
            autoCapitalize="none"
            error={errors.endTime}
            attempt={attempt}
            focusOnError={first === "endTime"}
            testID="plan-end-time"
          />
          {collects ? (
            <Picker
              label={tp("plans.publish.collect")}
              value=""
              options={[]}
              unlisted
              placeholder={collects.said}
              disabled={props.busy}
              open={collecting}
              onOpen={() => {
                setCollecting(!collecting);
              }}
              onChoose={() => undefined}
              id="plan-pickup"
            />
          ) : null}
          {collects && collecting ? (
            <>
              <Picker
                label={tp("plans.publish.from")}
                value={collects.from}
                options={collects.firstDays}
                disabled={props.busy}
                open={open === "from"}
                onOpen={toggle("from")}
                onChoose={(pickupFrom) => {
                  onChange({ pickupFrom, pickupUntil: "" });
                  props.onOpen(null);
                }}
                error={errors.pickupFrom}
                attempt={attempt}
                focusOnError={first === "pickupFrom"}
                id="plan-pickup-from"
              />
              <Picker
                label={tp("plans.publish.until")}
                value={collects.until}
                options={collects.lastDays}
                disabled={props.busy}
                open={open === "until"}
                onOpen={toggle("until")}
                onChoose={(pickupUntil) => {
                  onChange({ pickupFrom: collects.from, pickupUntil });
                  props.onOpen(null);
                }}
                error={errors.pickupUntil}
                attempt={attempt}
                focusOnError={first === "pickupUntil"}
                id="plan-pickup-until"
              />
            </>
          ) : null}
          <Picker
            label={tp("plans.warranty")}
            value={fields.warranty}
            options={props.warranties}
            disabled={props.busy}
            open={open === "warranty"}
            onOpen={toggle("warranty")}
            onChoose={(warranty) => {
              onChange({ warranty });
              props.onOpen(null);
            }}
            placeholder={tp("plans.warrantyPick")}
            error={errors.warranty}
            attempt={attempt}
            focusOnError={first === "warranty"}
            id="plan-warranty"
          />
        </>
      )}
      <Refused words={errors.other} first={first === "other"} attempt={attempt} />
      {onFix && toFix && !held ? (
        <View style={styles.stack} testID="plan-elsewhere">
          <Notice icon="warning">{toFix}</Notice>
          <Link label={tp("plans.publish.fix")} onPress={onFix} chevron testID="plan-fix" />
        </View>
      ) : null}
      {props.checking && !held ? (
        <Txt variant="sub" testID="plan-checking">
          {tp("plans.publish.checking")}
        </Txt>
      ) : null}
      {edition && !held ? <Edition view={edition} /> : null}
      <Problems stopped={props.stopped} refusal={props.refusal} id="plan" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

const Heard = ({ said, testID }: { said: Said; testID: string }) => (
  <Txt accessibilityLabel={said.spoken} testID={testID}>
    {said.text}
  </Txt>
);

function Sum({ label, amount, testID }: { label: string; amount: Said; testID: string }) {
  const stacked = useStacked();
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${amount.spoken}`}
      style={stacked ? undefined : styles.sum}
      testID={testID}
    >
      <Txt variant="sub">{label}</Txt>
      <Txt variant="strong">
        {amount.text}
        <Room />
      </Txt>
    </View>
  );
}

/** Which plan was sent: its product, its prices, its pieces and its end. */
function Held({ view }: { view: HeldView }) {
  return (
    <View style={styles.named} testID="plan-held-one">
      {view.title ? <Txt variant="strong">{view.title}</Txt> : null}
      {view.range ? <Txt accessibilityLabel={view.range.spoken}>{view.range.text}</Txt> : null}
      <Txt>{view.places}</Txt>
      {view.minimum ? <Txt>{view.minimum}</Txt> : null}
      {view.end ? <Sum label={view.end.label} amount={view.end.when} testID="plan-held-end" /> : null}
    </View>
  );
}

/** « Ce que l'acheteur verra », then the least a piece brings. */
function Edition({ view }: { view: EditionView }) {
  return (
    <View style={styles.edition} testID="plan-edition">
      <Txt variant="section">{tp("plans.publish.preview")}</Txt>
      <View style={styles.named}>
        <Txt variant="strong">{view.title}</Txt>
        {view.exact ? <Txt variant="sub">{view.exact}</Txt> : null}
        <Txt variant="sub">{view.condition}</Txt>
      </View>
      <Heard said={view.range} testID="plan-range" />
      <Sum label={view.upfront.label} amount={view.upfront.amount} testID="plan-upfront" />
      {view.fees ? <Sum label={view.fees.label} amount={view.fees.amount} testID="plan-fees" /> : null}
      <Sum label={view.end.label} amount={view.end.when} testID="plan-end" />
      <Txt>{view.pickup}</Txt>
      <Txt variant="sub">{view.count}</Txt>
      <Txt variant="sub" testID="plan-at-once">
        {view.atOnce}
      </Txt>
      <Txt variant="sub">{view.cancel}</Txt>
      <Heard said={view.yields} testID="plan-yield" />
    </View>
  );
}

/** M13 / Publié. `view` is null when what was published is known only by its product. */
export function PlanPublished({
  header,
  view,
  title,
  answers,
  onSee,
  onDone,
}: {
  header: ReactNode;
  view: PublishedView | null;
  title: string;
  /** It answers a Plan d'achat. */
  answers: boolean;
  /** Its page (M14); null when only « publié » is known of it. */
  onSee: (() => void) | null;
  onDone: () => void;
}) {
  useAnnounce("published", tp("plans.published.title"));
  return (
    <Screen
      testID="plan-published"
      tabbed
      header={header}
      dock={
        <Dock>
          {onSee ? (
            <Button label={tp("plans.published.see")} onPress={onSee} testID="plan-see" />
          ) : (
            <Button label={tp("plans.published.done")} onPress={onDone} testID="plan-done" />
          )}
        </Dock>
      }
    >
      <StatusCard icon="check" title={tp("plans.published.title")} edge="confirmed">
        <Txt variant="strong">{view?.title ?? title}</Txt>
        {view ? (
          <>
            <Txt>{view.places}</Txt>
            <Txt accessibilityLabel={view.until.spoken}>{view.until.text}</Txt>
          </>
        ) : null}
        {answers ? <Txt testID="plan-answered">{tp("wanted.editor.published")}</Txt> : null}
      </StatusCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  columns: { flexDirection: "row", gap: 8 },
  half: { flex: 1 },
  first: { minHeight: touch, justifyContent: "center", paddingHorizontal: 16 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 24 },
  choices: { gap: 4 },
  centred: { textAlign: "center" },
  edition: { gap: 12 },
  named: { gap: 4 },
  sum: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 16 },
});
