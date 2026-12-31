// M13 · A shop creates a Plan d'offre (Stage 6, slice 7; ux §16; spec §10; docs/plans/stage-6-app-editor.md), as
// handoff 8's F12 to F14 draw it, with the differences of docs/design/handoff-8/check.md: the first price's « 1 » is
// written, not typed (D11); the deposit, the end and the days to collect are fields (D12); a one-line name keeps no empty
// room under it (D3). Three pages, each with one thing to do at its foot, and three around them: which product, why not
// yet, and the plan published. The flow is src/pro/PlanEditorFlow.tsx; every word that isn't a label comes from
// src/pro/planForm.ts and src/pro/planEdition.ts.
import { useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { PlanReadiness } from "../api/branchPlans.ts";
import { tp } from "../copy/index.ts";
import type { EditionView, HeldView, PublishedView } from "../pro/planEdition.ts";
import {
  severalEach,
  type DayChoice,
  type PlanErrors,
  type PlanFields,
  type PlanPage,
  type PlanRow,
} from "../pro/planForm.ts";
import type { Said } from "../requests/matchWords.ts";
import { useAnnounce, useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Notice, StatusCard, useStacked } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Stepper } from "../ui/Stepper.tsx";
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
  why: NonNullable<PlanReadiness["waits"]> | "photo" | "sold";
  missing: PlanReadiness["missing"];
  zone: string;
  /** « Compte de versement », for whoever may read it, when it's what is missing. */
  onAccount: (() => void) | null;
  onProducts: (() => void) | null;
};

export function PlanWaits({ header, why, missing, zone, onAccount, onProducts }: PlanWaitsProps) {
  const title =
    why === "photo" ? "plans.waits.photoTitle" : why === "sold" ? "plans.waits.soldTitle" : "plans.waits.title";
  return (
    <Screen testID="plan-waits" tabbed header={header}>
      <Txt variant="title">{tp("plans.create")}</Txt>
      <StatusCard icon="info" title={tp(title)} testID={`plan-waits-${why}`}>
        {why === "checks" ? (
          <>
            {missing.length > 0 ? <Txt>{tp("plans.waits.missing")}</Txt> : null}
            {missing.map((one) => (
              <Txt key={one} variant="strong">
                {tp(`plans.waits.check.${one}`)}
              </Txt>
            ))}
          </>
        ) : why === "sold" ? (
          <Txt>{tp("plans.waits.sold", { zone })}</Txt>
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
};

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
  card: CardView;
  condition: string;
  /** « 38 libres en stock ». */
  free: string;
  /** « Maximum par acheteur », and how far it goes. */
  each: { value: number; most: number };
  warranties: readonly { value: string; label: string }[];
  open: boolean;
  onOpen: (open: boolean) => void;
  /** « Dire mes conditions avec mes mots ». */
  onSay: () => void;
  /** Whether the page is the one looked at: what the words did is said to nobody elsewhere. */
  focused: boolean;
  onNext: () => void;
};

/** F12 · Produit et stock. */
export function PlanPieces(props: PlanPiecesProps) {
  const { card, condition, free, each, warranties, fields, errors, attempt, onChange } = props;
  const first = (["warranty", "places", "each"] as const).find((field) => errors[field] !== undefined);
  // The words' answer, said as the page comes back.
  useAnnounce(props.said, props.said ?? undefined, props.focused);
  return (
    <Screen testID="plan-pieces" tabbed header={props.header} dock={<Next page={props} onNext={props.onNext} />}>
      <Txt variant="title">{tp("plans.create")}</Txt>
      <CardHead card={{ ...card, line: [card.line, condition].filter(Boolean).join(" · ") }} />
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
      <Picker
        label={tp("plans.warranty")}
        value={fields.warranty}
        options={warranties}
        open={props.open}
        onOpen={() => {
          props.onOpen(!props.open);
        }}
        onChoose={(warranty) => {
          onChange({ warranty });
          props.onOpen(false);
        }}
        placeholder={tp("plans.warrantyPick")}
        error={errors.warranty}
        attempt={attempt}
        focusOnError={first === "warranty"}
        id="plan-warranty"
      />
      <TextField
        label={tp("plans.places")}
        value={fields.places}
        onChange={(typed) => {
          onChange({ places: digits(typed, 5) });
        }}
        keyboardType="number-pad"
        hint={free}
        error={errors.places}
        attempt={attempt}
        focusOnError={first === "places"}
        testID="plan-places"
      />
      <Stepper
        label={tp("plans.each")}
        note={tp(each.value === 1 ? "plans.eachOne" : "plans.eachNote", { count: String(each.value) })}
        value={each.value}
        most={each.most}
        onChange={(value) => {
          onChange({ each: String(value) });
        }}
        less={tp("plans.eachLess")}
        more={tp("plans.eachMore")}
        error={errors.each}
        attempt={attempt}
        focusOnError={first === "each"}
        testID="plan-each"
      />
      <Problems stopped={props.stopped} refusal={props.refusal} id="plan" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

export type PlanPricesProps = Page & {
  simulated: boolean;
  /** Another price may be added, or the last taken away. */
  canAdd: boolean;
  canRemove: boolean;
  /** The first price, beside « Tout le prix », once it's typed. */
  highest: Said | null;
  /** What a deposit may be, once the lowest price allows one (FQ132). */
  depositHint: string | null;
  onNext: () => void;
};

/** The first of a page's errors, in its order: it takes the focus. */
function firstOf({ rows, table, starting, upfront, deposit }: PlanErrors): string | null {
  const row = rows.findIndex((one) => one.from ?? one.price);
  if (row >= 0) return `${String(row)}.${rows[row]?.from ? "from" : "price"}`;
  return table ? "table" : starting ? "starting" : upfront ? "upfront" : deposit ? "deposit" : null;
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

/** F13 · Paliers et paiement. */
export function PlanPrices(props: PlanPricesProps) {
  const { fields, errors, attempt, onChange } = props;
  const stacked = useStacked();
  const first = firstOf(errors);
  const { rows, upfront } = fields;
  return (
    <Screen testID="plan-prices" tabbed header={props.header} dock={<Next page={props} onNext={props.onNext} />}>
      {props.simulated ? <Simulated /> : null}
      <View>
        <Txt variant="title">{tp("plans.prices.title")}</Txt>
        <Txt>{tp("plans.prices.why")}</Txt>
      </View>
      <FromWords said={props.said} />
      <View style={styles.stack}>
        {stacked ? null : (
          <View style={styles.columns}>
            <Txt variant="sub" style={styles.half}>
              {tp("plans.prices.pieces")}
            </Txt>
            <Txt variant="sub" style={styles.half}>
              {tp("plans.prices.price")}
            </Txt>
          </View>
        )}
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
      <TextField
        label={tp("plans.prices.starting")}
        value={fields.starting}
        onChange={(typed) => {
          onChange({ starting: francs(typed) });
        }}
        keyboardType="number-pad"
        suffix={CURRENCY}
        hint={tp("plans.prices.startingHint")}
        error={errors.starting}
        attempt={attempt}
        focusOnError={first === "starting"}
        testID="plan-starting"
      />
      <View style={styles.choices}>
        <GroupTitle error={errors.upfront} first={first === "upfront"} attempt={attempt}>
          {tp("plans.prices.upfront")}
        </GroupTitle>
        <View accessibilityRole="radiogroup" accessibilityLabel={tp("plans.prices.upfront")}>
          <RadioRow
            label={tp("plans.prices.deposit")}
            checked={upfront === "deposit"}
            onPress={() => {
              onChange({ upfront: "deposit" });
            }}
            testID="plan-deposit-choice"
          />
          <RadioRow
            label={tp("plans.prices.full")}
            amount={props.highest}
            checked={upfront === "full"}
            onPress={() => {
              onChange({ upfront: "full" });
            }}
            testID="plan-full-choice"
          />
        </View>
        {errors.upfront ? (
          <Txt variant="sub" tone="critical">
            {errors.upfront}
          </Txt>
        ) : null}
        {upfront === "full" ? <Txt variant="sub">{tp("plans.prices.difference")}</Txt> : null}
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

export type PlanDays = "end" | "from" | "until";
export type PlanPublishProps = Page & {
  /** « Boutique A · Gounghin », over the button that sets the pieces aside (ux §16; ADR-067). */
  place: string;
  simulated: boolean;
  /** Which list of days is open. */
  open: PlanDays | null;
  onOpen: (which: PlanDays | null) => void;
  endDays: readonly DayChoice[];
  /** Null until the plan has its last day. */
  collects: { from: string; until: string; firstDays: readonly DayChoice[]; lastDays: readonly DayChoice[] } | null;
  /** What buyers will read, for the terms as they are now; null while something is missing, or being checked. */
  edition: EditionView | null;
  checking: boolean;
  /** The server has said what it thinks of the terms as they are now. */
  read: boolean;
  /** An earlier page has something to correct. */
  elsewhere: { page: Exclude<PlanPage, "publish">; onFix: () => void } | null;
  /** A publication whose fate isn't known: which plan, and the same one goes again (T54). */
  held: HeldView | null;
  onPublish: () => void;
};

/** F14 · Conditions et aperçu. */
export function PlanPublish(props: PlanPublishProps) {
  const { fields, errors, attempt, onChange, open, collects, edition, held, elsewhere } = props;
  const first = (["endDay", "endTime", "pickupFrom", "pickupUntil", "other"] as const).find(
    (one) => errors[one] !== undefined,
  );
  const toFix = elsewhere && tp(`plans.publish.elsewhere.${elsewhere.page}`);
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
        <Dock place={props.place}>
          <Txt variant="sub" style={styles.centred}>
            {tp("plans.publish.locked")}
          </Txt>
          <Button
            label={tp(held ? "plans.publish.again" : "plans.publish.send")}
            onPress={props.onPublish}
            busy={props.busy}
            busyLabel={tp("plans.publish.sending")}
            disabled={props.offline || (!held && (!props.read || elsewhere !== null))}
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
          <Held view={held} />
        </>
      ) : (
        <>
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
        </>
      )}
      <Refused words={errors.other} first={first === "other"} attempt={attempt} />
      {elsewhere && toFix && !held ? (
        <View style={styles.stack} testID="plan-elsewhere">
          <Notice icon="warning">{toFix}</Notice>
          <Link label={tp("plans.publish.fix")} onPress={elsewhere.onFix} chevron testID="plan-fix" />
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

/** `struck`: « Prix de départ », crossed out as buyers see it; its name says what it is, never the line alone (T49). */
function Sum({
  label,
  amount,
  struck = false,
  testID,
}: {
  label: string;
  amount: Said;
  struck?: boolean;
  testID: string;
}) {
  const stacked = useStacked();
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${amount.spoken}`}
      style={stacked ? undefined : styles.sum}
      testID={testID}
    >
      <Txt variant="sub">{label}</Txt>
      <Txt variant={struck ? "sub" : "strong"} style={struck ? styles.struck : undefined}>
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

/** « Voici ce que l'acheteur verra. », then the least a piece brings. */
function Edition({ view }: { view: EditionView }) {
  return (
    <View style={styles.edition} testID="plan-edition">
      <Sum label={view.end.label} amount={view.end.when} testID="plan-end" />
      <Txt>{view.pickup}</Txt>
      <Txt variant="section">{tp("plans.publish.preview")}</Txt>
      <View style={styles.named}>
        <Txt variant="strong">{view.title}</Txt>
        {view.exact ? <Txt variant="sub">{view.exact}</Txt> : null}
        <Txt variant="sub">{view.condition}</Txt>
      </View>
      {view.start ? <Sum label={tp("plans.publish.start")} amount={view.start} struck testID="plan-start" /> : null}
      <Heard said={view.range} testID="plan-range" />
      <Sum label={view.upfront.label} amount={view.upfront.amount} testID="plan-upfront" />
      {view.fees ? <Sum label={view.fees.label} amount={view.fees.amount} testID="plan-fees" /> : null}
      <Txt>{view.count}</Txt>
      <Txt testID="plan-at-once">{view.atOnce}</Txt>
      <Txt>{view.cancel}</Txt>
      <Heard said={view.yields} testID="plan-yield" />
    </View>
  );
}

/** M13 / Publié. `view` is null when what was published is known only by its product. */
export function PlanPublished({
  header,
  view,
  title,
  onSee,
  onDone,
}: {
  header: ReactNode;
  view: PublishedView | null;
  title: string;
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
      </StatusCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  struck: { textDecorationLine: "line-through" },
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
