// M06 · the branch's private offer (spec §5, §18; cat §4.1, §7; T8, T20, T26, T27, T71, T72; ux §16,
// M06; docs/plans/stage-2-app-offers.md, part 6a), the answer on one page on the founder's word (ADR-067,
// ADR-108, docs/plans/stage-6-app-pro-answer.md) from handoff 3's part 2 (F22) and handoff 4's part 6 (F13):
// - `OfferCompose`: what the buyer wants (`AskCard`), then the shop's offer: its matched product (a
//   choice when several matched) with the units free here, the price and the warranty. The photos of the
//   actual item, the fees and the date the offer ends (24 hours unless chosen) wait behind « Ajouter une
//   photo, des frais ou une date », open for a used item, whose photo is part of the offer. The total shows
//   when it isn't the price said twice. The button sends it, with its amount on it, under what pressing it
//   says: the product is in the shop (ADR-108; T22). Refused, each field says why and the first takes the
//   focus (F13).
// - `OfferSending`: the offer on its way, as it was sent; it stays while nobody knows whether it arrived,
//   and only « Réessayer » goes on (T54).
// - The branch's offer by its state (`OfferPage`): F26 · Revoir votre offre for one to reconfirm,
//   F25 · Offre déclinée, F24 · Révision acceptée for one the buyer reserved, and, built from
//   components, sent, withdrawn, expired and ended.
// - « Mes réponses » (`AnswersList`): the branch's offers, newest sent first; Produits (`OffersList`): its Plans d'offre.
// Handoff 4's part 6 draws the form refused (F13: each refused field on the critical edge with its
// reason, the preview held until they're put right), the offer sent, withdrawn and expired (F14, F16,
// F17: what the shop does next in the dock), its withdrawal asked in a sheet (F15) and Produits (F18:
// each card whole, with when it was sent and its button in it).
// No screen here ever says whether the buyer sees an offer (T8): an offer above the buyer's budget
// reads exactly like any other. Every word and state comes from the flow (src/pro/OffersFlow.tsx) and
// src/pro/offerWords.ts; these screens only draw it.
import { formatAmount } from "@monbro/domain/format";
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { useAnnounce, useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { aloud } from "../ui/aloud.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import type { GuidedField, ProposalView } from "../pro/offerGuided.ts";
import {
  AskCard,
  LeadReport,
  TimeLine,
  type AskView,
  type MatchView,
  type Row,
  type Said,
  type When,
} from "./Leads.tsx";
import { ProposalCard } from "./OfferGuide.tsx";
import { Dock, ProStalePanel, Refreshing, type ProStale } from "./Pro.tsx";
import { CardHead, PlainHead, type CardView } from "./Products.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";
import type { ReportItemView } from "./Report.tsx";
import { QuietPhoto } from "./SaleCard.tsx";
import { ShopPlans, type ShopPlansProps } from "./ShopPlan.tsx";

/** The composer's form, as typed: kept as a draft, never the photos. */
export type OfferFields = {
  /** The lead's matched registration the offer comes from; null until chosen. */
  registration: string | null;
  unitPrice: string;
  fees: string;
  /** Months as text ("0", "12"), "" until chosen. */
  warranty: string;
  /** One of `VALIDITIES` (src/pro/offerWords.ts), "" until chosen. */
  validity: string;
};

export type OfferField = "registration" | "unitPrice" | "fees" | "total" | "warranty" | "validity" | "photos";
export type OfferErrors = Partial<Record<OfferField, string>>;

/** One photo of the actual item, as the composer lists it: already on the offer (a revision keeps it
 * by id) or picked on the phone. */
export type OfferPhotoItem = { key: string; label: string; removeLabel: string };

/** The offer as the buyer's card shows it (F23), and as M06's states show the branch's own. */
export type OfferCardView = {
  card: CardView;
  alternative: boolean;
  /** "Total pour 1 article", in its box. */
  total: Row & { spoken: string };
  /** Prix unitaire and Frais obligatoires when they aren't the total said twice, État, Garantie, Validité. */
  rows: Row[];
};

/** What the form shows of the request, the branch's product and stock, and the choices. */
export type ComposeView = {
  /** « Répondre à une demande », « Réviser votre offre ». */
  title: string;
  /** What the buyer wants. */
  ask: AskView;
  /** The branch's products that match, a choice when several; `says`, « Neuf · 15 disponibles »: the
   * condition, and the units free here for the one chosen, once counted and read. */
  matches: (MatchView & { says: string })[];
  /** Whether the shop says which one: there are several, or the only one may not be what's asked for. */
  choose: boolean;
  /** What the chosen product's stock asks first: none counted, none read, or a product that isn't marked
   * available in Mes produits, which no offer leaves without (T22). */
  stockNote: string | null;
  /** « Votre prix », « Votre prix pour un article » when several are asked. */
  priceLabel: string;
  /** The total for the requested quantity, when it isn't the price typed: several articles, or fees. */
  total: Row | null;
  /** « Vous confirmez que ce produit est dans votre boutique. », what sending says (T22). */
  confirm: string;
  /** « Envoyer mon offre · 125 000 F CFA »: the total the buyer would pay, once the price reads. */
  send: string;
  sendSpoken: string;
  /** How long it holds, as the form reads now: 24 hours, or the request's end when that comes first. */
  validity: string;
  /** « Valable jusqu’au 2 janvier à 10 h. »: the same, in words. */
  until: string | null;
  warranties: { value: string; label: string }[];
  validities: { value: string; label: string }[];
  /** A used item: its photo is part of the offer (T71). */
  used: boolean;
  photos: OfferPhotoItem[];
  /** Six photos already: no more can be added. */
  photosFull: boolean;
};

/** Slice 6's guidance on the form (M06 / Offre préremplie, Guidage indisponible): the line above it,
 * and each value the session proposes, drawn in its field's place until the shop changes or removes
 * it (docs/plans/stage-2a-app-offer-guidance.md). */
export type ComposeGuide = {
  note?: string | undefined;
  proposals: ProposalView[];
  /** « 2 valeurs à confirmer »: the offer waits while any does. */
  waiting: string | null;
  onConfirm: (field: GuidedField) => void;
  onModify: (field: GuidedField) => void;
  onRemove: (field: GuidedField) => void;
};

export type ComposeProps = {
  header: ReactNode;
  view: ComposeView;
  fields: OfferFields;
  errors: OfferErrors;
  /** The form's count of submits, for the first refused field's focus. */
  attempt: number;
  /** The phone's own checks refused the offer and still do: it waits until each is put right (F13). */
  refused: boolean;
  /** The field whose choices are open. */
  open: "warranty" | "validity" | null;
  onOpen: (which: "warranty" | "validity" | null) => void;
  onChange: (change: Partial<OfferFields>) => void;
  onGallery: () => void;
  onCamera: () => void;
  onRemovePhoto: (key: string) => void;
  onSend: () => void;
  /** Reads the request again, for a photo of it that can't be opened. */
  onReread: () => void;
  refusal?: string | undefined;
  offline: boolean;
  /** « Décrire mon offre avec mes mots »: the guidance, only when asked for (ADR-067). */
  onDescribe?: (() => void) | undefined;
  /** The branch isn't known to have the product asked for (ADR-094): its way to add it. */
  onAdd?: (() => void) | undefined;
  guide?: ComposeGuide | undefined;
  /** « Conversation avec l’acheteur »: the branch may write first, or the thread exists. */
  onThread?: (() => void) | undefined;
  /** « Signaler cette demande », at the page's foot. */
  report?: ReportItemView | null | undefined;
};

/** A group's title, which takes the focus and comes into view when its group is the first refused,
 * heard with the reason (ux §03). */
function GroupTitle({
  children,
  variant,
  error,
  first,
  attempt,
  asked = 0,
}: {
  children: string;
  variant: "strong" | "section";
  error: string | undefined;
  first: boolean;
  attempt: number;
  /** How many times its group was asked for: it takes the focus of the button that opened it. */
  asked?: number;
}) {
  const title = useRef<Focusable>(null);
  useFocusOnAttempt(attempt, first, title);
  useFocusOnAttempt(asked, true, title);
  return (
    <View
      ref={title}
      accessible
      accessibilityRole="header"
      accessibilityLabel={children}
      {...(error ? { accessibilityHint: error } : {})}
    >
      <Txt variant={variant}>{children}</Txt>
    </View>
  );
}

/** Why a value the guidance proposed is refused, under its card, its field not there to say it: it
 * takes the focus and comes into view when it's the first (ux §03). */
function RefusedProposal({
  error,
  field,
  first,
  attempt,
}: {
  error: string | undefined;
  field: GuidedField;
  first: boolean;
  attempt: number;
}) {
  const words = useRef<Focusable>(null);
  useFocusOnAttempt(attempt, first && Boolean(error), words);
  return error ? (
    <View ref={words} accessible accessibilityLabel={aloud(error)} testID={`offer-error-${field}`}>
      <Txt variant="sub" tone="critical">
        {error}
      </Txt>
    </View>
  ) : null;
}

/** The branch's product the offer is for; a choice when several matched. */
function MatchChoice({
  matches,
  choose,
  chosen,
  onChoose,
  error,
  first,
  attempt,
}: {
  matches: ComposeView["matches"];
  choose: boolean;
  chosen: string | null;
  onChoose: (registration: string) => void;
  error?: string | undefined;
  first: boolean;
  attempt: number;
}) {
  return (
    <View style={styles.product} testID="offer-matches">
      {choose ? (
        <GroupTitle variant="strong" error={error} first={first} attempt={attempt}>
          {tp("offers.compose.choose")}
        </GroupTitle>
      ) : null}
      {matches.map((match) => (
        <View key={match.registration} style={styles.product} testID={`offer-match-${match.registration}`}>
          {choose ? (
            <RadioRow
              label={match.title}
              line={[match.line, match.says].filter(Boolean).join(" · ")}
              checked={chosen === match.registration}
              onPress={() => {
                onChoose(match.registration);
              }}
              testID={`offer-choose-${match.registration}`}
            />
          ) : (
            <>
              <Txt variant="strong">{match.title}</Txt>
              {match.line ? <Txt variant="sub">{match.line}</Txt> : null}
              <Txt testID="offer-product-says">{match.says}</Txt>
            </>
          )}
          {match.alternative ? <Txt variant="sub">{tp("leads.alternativeNote")}</Txt> : null}
        </View>
      ))}
      {error ? (
        <Txt variant="sub" tone="critical" testID="offer-error-registration">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

/** The form's fields from its top, for the first refused one's focus. */
const FORM_ORDER: readonly OfferField[] = [
  "registration",
  "unitPrice",
  "total",
  "warranty",
  "photos",
  "fees",
  "validity",
];

/** The photos of the actual item, the fees and the date the offer ends: what most offers don't need. */
function Options({
  view,
  fields,
  errors,
  first,
  attempt,
  onChange,
  onGallery,
  onCamera,
  onRemovePhoto,
  offline,
  open,
  onOpen,
  onDescribe,
  validity,
  asked,
}: Pick<
  ComposeProps,
  | "view"
  | "fields"
  | "errors"
  | "attempt"
  | "open"
  | "onOpen"
  | "onChange"
  | "onGallery"
  | "onCamera"
  | "onRemovePhoto"
  | "onDescribe"
  | "offline"
> & {
  /** The date's own control, when the guidance's proposal doesn't stand for it. */
  validity: boolean;
  first: OfferField | undefined;
  /** 1 once the shop opened it, whose button is gone: the reader's focus goes to its title; 0 when
   * something else did. */
  asked: number;
}) {
  return (
    <View style={styles.options} testID="offer-options">
      <GroupTitle variant="section" error={errors.photos} first={first === "photos"} attempt={attempt} asked={asked}>
        {tp("offers.compose.photos")}
      </GroupTitle>
      {view.photos.map((photo) => (
        <View key={photo.key} style={styles.photo} testID={`offer-photo-${photo.key}`}>
          {/* The button under the line, not in it: in the row, Android gave it the whole width and the
              line none, and neither showed. */}
          <View style={styles.photoRow}>
            <Icon name="image" color={color.forest} />
            <Txt style={styles.grow}>{photo.label}</Txt>
          </View>
          <Button
            kind="text"
            label={tp("offers.compose.photoRemove")}
            spoken={photo.removeLabel}
            onPress={() => {
              onRemovePhoto(photo.key);
            }}
            testID={`offer-photo-remove-${photo.key}`}
          />
        </View>
      ))}
      {errors.photos ? (
        <Txt variant="sub" tone="critical" testID="offer-error-photos">
          {errors.photos}
        </Txt>
      ) : null}
      <Txt variant="sub">{tp(view.photosFull ? "offers.compose.photosFull" : "offers.compose.photoNote")}</Txt>
      {view.photosFull ? null : (
        <>
          <Button
            kind="secondary"
            icon="image"
            label={tp("offers.compose.addPhoto")}
            onPress={onGallery}
            disabled={offline}
            testID="offer-add-photo"
          />
          <Button kind="text" label={tp("attach.camera")} onPress={onCamera} disabled={offline} testID="offer-camera" />
        </>
      )}
      <TextField
        label={tp("offers.compose.fees")}
        value={fields.fees}
        onChange={(fees) => {
          onChange({ fees });
        }}
        keyboardType="number-pad"
        suffix={CURRENCY}
        maxLength={13}
        hint={tp("offers.compose.feesHint")}
        error={errors.fees}
        focusOnError={first === "fees"}
        attempt={attempt}
        testID="offer-fees"
      />
      {validity ? (
        <Picker
          label={tp("offers.compose.validity")}
          value={view.validity}
          options={view.validities}
          open={open === "validity"}
          onOpen={() => {
            onOpen(open === "validity" ? null : "validity");
          }}
          onChoose={(chosen) => {
            onChange({ validity: chosen });
            onOpen(null);
          }}
          placeholder={tp("offers.compose.validityPick")}
          error={errors.validity}
          attempt={attempt}
          focusOnError={first === "validity"}
          id="offer-validity"
        />
      ) : null}
      {onDescribe ? (
        <Link
          label={tp("offers.guide.open")}
          onPress={onDescribe}
          disabled={offline}
          role="button"
          chevron
          testID="offer-guide-open"
        />
      ) : null}
    </View>
  );
}

/** Whether the optional part has something to show: a used item's photo, a photo, fees, another
 * date than the first, or a refusal. */
const optionsNeeded = ({ view, fields, errors, guide }: Pick<ComposeProps, "view" | "fields" | "errors" | "guide">) =>
  view.used ||
  view.photos.length > 0 ||
  !/^0?$/u.test(fields.fees.trim()) ||
  // The date the guidance proposed has its own card.
  (!["", "day"].includes(fields.validity) && !guide?.proposals.some((one) => one.field === "validity")) ||
  errors.photos !== undefined ||
  errors.fees !== undefined ||
  (errors.validity !== undefined && !guide?.proposals.some((one) => one.field === "validity"));

/** What the buyer wants, then the shop's offer. */
export function OfferCompose(props: ComposeProps) {
  const { view, fields, errors, guide, attempt } = props;
  const first = FORM_ORDER.find((field) => errors[field] !== undefined);
  // A refusal of the whole offer is said at the form's foot: a form reopened by one shows it (its
  // words are announced on their own).
  const refusal = useRef<ComponentRef<typeof View>>(null);
  useFocusOnAttempt(attempt, first === undefined && props.refusal !== undefined, null, refusal);
  // The optional part, closed until asked for; opened by what needs it, it stays open.
  const [options, setOptions] = useState(false);
  const [optionsAsked, setOptionsAsked] = useState(0);
  const proposal = (field: GuidedField) => {
    const found = guide?.proposals.find((one) => one.field === field);
    if (!guide || !found) return null;
    return (
      <ProposalCard
        view={found}
        onConfirm={() => {
          guide.onConfirm(field);
        }}
        onModify={() => {
          // The date's own control waits behind the optional part.
          if (field === "validity") setOptions(true);
          guide.onModify(field);
        }}
        onRemove={() => {
          guide.onRemove(field);
        }}
      />
    );
  };
  const waiting = guide?.waiting ?? null;
  if (!options && optionsNeeded(props)) setOptions(true);
  // The report's panel takes the dock's place while it's open (part 6's F20): one main action at a time.
  const reporting = Boolean(props.report?.panel);
  const dock = reporting ? undefined : (
    <Dock>
      {waiting ? (
        <Txt variant="strong" style={styles.centred} testID="offer-guide-waiting">
          {waiting}
        </Txt>
      ) : (
        <Txt variant="sub" style={styles.centred} testID="offer-confirm">
          {view.confirm}
        </Txt>
      )}
      <Button
        label={view.send}
        spoken={view.sendSpoken}
        hint={waiting ?? view.confirm}
        onPress={props.onSend}
        disabled={props.offline || waiting !== null || props.refused}
        testID="offer-send"
      />
    </Dock>
  );
  const registrationCard = proposal("registration");
  const matched = guide?.proposals.find((one) => one.field === "registration")?.match;
  const proposed = view.matches.find((one) => one.registration === matched?.registration);
  const priceCard = proposal("unitPrice");
  const warrantyCard = proposal("warranty");
  const validityCard = proposal("validity");
  return (
    <Screen testID="offer-compose" tabbed header={props.header} dock={dock}>
      {guide?.note ? (
        <Txt accessibilityLiveRegion="polite" testID="offer-guide-note">
          {guide.note}
        </Txt>
      ) : null}
      <Txt variant="title" accessibilityRole="header">
        {view.title}
      </Txt>
      <AskCard ask={view.ask} answering={{ onReread: props.onReread }} />
      <Txt variant="section" accessibilityRole="header">
        {tp("offers.compose.yours")}
      </Txt>
      {guide && guide.proposals.length > 0 ? <Txt variant="sub">{tp("offers.guide.confirmEach")}</Txt> : null}
      {registrationCard ?? (
        <MatchChoice
          matches={view.matches}
          choose={view.choose}
          chosen={fields.registration}
          onChoose={(registration) => {
            props.onChange({ registration });
          }}
          error={errors.registration}
          first={first === "registration"}
          attempt={attempt}
        />
      )}
      {registrationCard && proposed ? <Txt testID="offer-product-says">{proposed.says}</Txt> : null}
      {registrationCard ? (
        <RefusedProposal
          error={errors.registration}
          field="registration"
          first={first === "registration"}
          attempt={attempt}
        />
      ) : null}
      {props.onAdd ? (
        <View style={styles.product} testID="offer-add">
          <Txt>{tp("leads.addOther")}</Txt>
          <Link label={tp("leads.add")} role="button" onPress={props.onAdd} testID="lead-add" />
        </View>
      ) : null}
      {view.stockNote ? (
        <Txt variant="sub" testID="offer-stock-note">
          {view.stockNote}
        </Txt>
      ) : null}
      {priceCard ?? (
        <TextField
          label={view.priceLabel}
          value={fields.unitPrice}
          onChange={(unitPrice) => {
            props.onChange({ unitPrice });
          }}
          keyboardType="number-pad"
          suffix={CURRENCY}
          maxLength={13}
          error={errors.unitPrice ?? errors.total}
          focusOnError={first === "unitPrice" || first === "total"}
          attempt={attempt}
          testID="offer-unit-price"
        />
      )}
      {priceCard ? (
        <RefusedProposal
          error={errors.unitPrice ?? errors.total}
          field="unitPrice"
          first={first === "unitPrice" || first === "total"}
          attempt={attempt}
        />
      ) : null}
      {view.total ? <Rows bare rows={[view.total]} /> : null}
      {warrantyCard ?? (
        <Picker
          label={tp("offers.compose.warranty")}
          value={fields.warranty}
          options={view.warranties}
          open={props.open === "warranty"}
          onOpen={() => {
            props.onOpen(props.open === "warranty" ? null : "warranty");
          }}
          onChoose={(warranty) => {
            props.onChange({ warranty });
            props.onOpen(null);
          }}
          placeholder={tp("offers.compose.warrantyPick")}
          error={errors.warranty}
          attempt={attempt}
          focusOnError={first === "warranty"}
          id="offer-warranty"
        />
      )}
      {warrantyCard ? (
        <RefusedProposal error={errors.warranty} field="warranty" first={first === "warranty"} attempt={attempt} />
      ) : null}
      {validityCard}
      {validityCard ? (
        <RefusedProposal error={errors.validity} field="validity" first={first === "validity"} attempt={attempt} />
      ) : null}
      {options ? (
        <Options {...props} first={first} validity={!validityCard} asked={optionsAsked} />
      ) : (
        <View>
          <Link
            label={tp("offers.compose.options")}
            role="button"
            chevron
            expanded={false}
            onPress={() => {
              setOptions(true);
              setOptionsAsked(1);
            }}
            testID="offer-options-open"
          />
          <Txt variant="sub" testID="offer-options-hint">
            {[view.until, tp("offers.compose.optionsHint")].filter(Boolean).join(" ")}
          </Txt>
        </View>
      )}
      <View ref={refusal}>
        <Problems refusal={props.refusal} id="offer" />
      </View>
      {props.onThread && !reporting ? (
        <Link label={tp("offers.compose.write")} chevron onPress={props.onThread} testID="lead-thread" />
      ) : null}
      {props.report ? <LeadReport report={props.report} /> : null}
      <Offline offline={props.offline} />
    </Screen>
  );
}

/** The currency as the formatter writes it after an amount ("F CFA", T48). */
export const CURRENCY = formatAmount(0).replace(/^0\s/u, "");

/** The offer's card, as the buyer's shows it (F23) and M06's states show it (F24 to F26). */
export function OfferCardBlock({ view, testID }: { view: OfferCardView; testID: string }) {
  return (
    <Card testID={testID}>
      <PlainHead card={view.card} />
      {view.alternative ? (
        <View style={styles.badges}>
          <Badge label={tp("leads.alternative")} testID={`${testID}-alternative`} />
        </View>
      ) : null}
      <View style={styles.totalBox} accessible accessibilityLabel={view.total.spoken} testID={view.total.testID}>
        <Txt variant="strong" style={styles.grow}>
          {view.total.label}
        </Txt>
        <Txt variant="section" tone="forest">
          {view.total.value}
        </Txt>
      </View>
      <Rows bare rows={view.rows} />
    </Card>
  );
}

export type SendingProps = {
  header: ReactNode;
  card: OfferCardView;
  /** How many photos of the actual item go with it. */
  photos: number;
  /** A send nobody knows the end of: only « Réessayer » goes on (T54). */
  stopped: Stopped | null;
  refusal?: string | undefined;
  offline: boolean;
};

/** The offer on its way, as it was sent. */
export function OfferSending(props: SendingProps) {
  const dock = props.stopped ? undefined : (
    <Dock>
      <Button label={tp("offers.compose.send")} busy busyLabel={tp("offers.compose.sending")} testID="offer-sending" />
    </Dock>
  );
  return (
    <Screen testID="offer-sending-screen" tabbed header={props.header} dock={dock}>
      <Txt variant="title" accessibilityRole="header">
        {tp("offers.compose.yours")}
      </Txt>
      <Problems stopped={props.stopped} refusal={props.refusal} id="offer-send" />
      <OfferCardBlock view={props.card} testID="offer-sending-card" />
      {props.photos > 0 ? (
        <Rows
          bare
          rows={[{ label: tp("offers.compose.photos"), value: String(props.photos), testID: "offer-sending-photos" }]}
        />
      ) : null}
      <Offline offline={props.offline} />
    </Screen>
  );
}

/** The status card at the top of an offer's page. */
export type OfferStatus = { icon: IconName; title: string; body?: string | undefined; when?: When | undefined };

/** F26's "Demande actuelle" and "Brouillon conservé · version 1". */
export type ReconfirmView = {
  current: { title: string; line: string; required: string | null };
  kept: { title: string; card: CardView; rows: Row[] };
  /** "Reconfirmer sans modification" only when the revision kept the quantity. */
  sameQuantity: boolean;
  /** What to do with it, over the buttons; null once the request no longer takes it. */
  adjust: string | null;
};

export type OfferPageView = {
  title: string;
  status: OfferStatus | null;
  /** The buyer reserved it (F24): its `line` in « Historique ». */
  taken: boolean;
  /** The total its version replaced, under « Historique ». */
  replaced: Said | null;
  /** "Envoyée le 2 décembre à 09:20". */
  line: Said;
  card: OfferCardView;
  reconfirm: ReconfirmView | null;
  /** Which actions the state allows. */
  revise: boolean;
  withdraw: boolean;
  /** « Revenir aux demandes »: in the dock once the offer is withdrawn or ended (part 6's F16), a link
   * under one the buyer declined (F25). */
  backToLeads: "dock" | "link" | null;
};

export type OfferPageProps = {
  header: ReactNode;
  /** The offer; null while it's read, or when the branch can't read it ("gone"). */
  view: OfferPageView | null;
  gone: boolean;
  stopped?: Stopped | null | undefined;
  /** Just done: « Votre offre a été envoyée. », the same words whatever the buyer's budget (T8). */
  done?: string | null | undefined;
  /** The withdrawal asked first, in its sheet (F15), then sent. */
  asking: boolean;
  busy: "reconfirm" | "withdraw" | null;
  commandStopped?: Stopped | null | undefined;
  refusal?: string | undefined;
  onRevise: () => void;
  onReconfirm: () => void;
  onAskWithdraw: () => void;
  onWithdraw: () => void;
  onKeep: () => void;
  onLeads: () => void;
  /** M12, for a role that hands pickups over: where a reserved offer goes on. */
  onReservations?: (() => void) | undefined;
  /** M06 / Conversation (6c): the thread with the buyer, while the lead takes one or once open. */
  onConversation?: (() => void) | undefined;
  offline: boolean;
};

/** M06 by the offer's state. */
export function OfferPage(props: OfferPageProps) {
  const { view } = props;
  // A try nobody knows the end of holds the rest: its own « Réessayer » goes on (T54).
  const held = props.offline || props.busy !== null || Boolean(props.commandStopped);
  const reconfirm = view?.reconfirm ?? null;
  const opener = useRef<ComponentRef<typeof Pressable>>(null);
  // Said as it's done: what was pressed (the sheet's button, the dock's) is gone by then.
  useAnnounce(props.done ?? null, props.done ?? undefined);
  const asking = Boolean(view?.withdraw) && props.asking;
  const problems = <Problems stopped={props.commandStopped} refusal={props.refusal} id="offer-command" />;
  const dock =
    view?.revise || view?.withdraw ? (
      <Dock>
        {view.revise ? (
          <Button label={tp("offers.page.revise")} onPress={props.onRevise} disabled={held} testID="offer-revise" />
        ) : null}
        {view.withdraw ? (
          <Button
            kind="text"
            label={tp("offers.page.withdraw")}
            onPress={props.onAskWithdraw}
            disabled={held}
            busy={props.busy === "withdraw"}
            ref={opener}
            testID="offer-withdraw"
          />
        ) : null}
      </Dock>
    ) : view?.backToLeads === "dock" ? (
      <Dock>
        <Button label={tp("leads.back")} onPress={props.onLeads} testID="offer-leads" />
      </Dock>
    ) : undefined;
  return (
    <Screen testID={view ? "offer-page" : "offer-page-waiting"} tabbed header={props.header} dock={dock}>
      <Txt variant="title" accessibilityRole="header">
        {view?.title ?? (props.gone ? tp("offers.page.titles.ended") : tp("loading"))}
      </Txt>
      {props.done ? <StatusCard icon="check" title={props.done} edge="confirmed" testID="offer-done" /> : null}
      {props.gone ? <Txt testID="offer-gone">{tp("offers.page.gone")}</Txt> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="offer-page" /> : null}
      {view?.status ? (
        <StatusCard
          icon={view.status.icon}
          title={view.status.title}
          edge={view.taken ? "confirmed" : undefined}
          testID="offer-status"
        >
          {view.status.body ? <Txt>{view.status.body}</Txt> : null}
          {view.status.when ? (
            <Txt variant="sub" accessibilityLabel={view.status.when.spoken}>
              {view.status.when.text}
            </Txt>
          ) : null}
        </StatusCard>
      ) : null}
      {reconfirm ? (
        <>
          <Card testID="offer-current">
            <Txt variant="section" accessibilityRole="header">
              {tp("offers.page.current")}
            </Txt>
            <Txt>{reconfirm.current.line}</Txt>
            {reconfirm.current.required ? <Txt variant="sub">{reconfirm.current.required}</Txt> : null}
          </Card>
          <Card testID="offer-kept">
            <Txt variant="section" accessibilityRole="header">
              {reconfirm.kept.title}
            </Txt>
            <CardHead card={reconfirm.kept.card} />
            <Rows bare rows={reconfirm.kept.rows} />
            {reconfirm.adjust ? <Txt variant="sub">{reconfirm.adjust}</Txt> : null}
          </Card>
          {/* F26 draws it held when the request's quantity changed: the same terms can't answer it. */}
          <Button
            kind="secondary"
            label={tp("offers.page.reconfirm")}
            onPress={props.onReconfirm}
            busy={props.busy === "reconfirm"}
            disabled={held || !reconfirm.sameQuantity}
            testID="offer-reconfirm"
          />
        </>
      ) : view ? (
        <>
          {view.taken ? null : (
            <Txt variant="sub" accessibilityLabel={view.line.spoken} testID="offer-line">
              {view.line.text}
            </Txt>
          )}
          <OfferCardBlock view={view.card} testID="offer-card" />
          {view.taken ? (
            <Card testID="offer-history">
              <Txt variant="section" accessibilityRole="header">
                {tp("offers.page.history")}
              </Txt>
              <TimeLine when={view.line} testID="offer-line" />
              {view.replaced ? (
                <Txt variant="sub" accessibilityLabel={view.replaced.spoken} testID="offer-replaced">
                  {view.replaced.text}
                </Txt>
              ) : null}
              {props.onReservations ? (
                <Link label={tp("sales.see")} onPress={props.onReservations} chevron testID="offer-reservations" />
              ) : null}
            </Card>
          ) : null}
        </>
      ) : null}
      {view && props.onConversation ? (
        <Button kind="secondary" label={tp("thread.open")} onPress={props.onConversation} testID="offer-thread" />
      ) : null}
      {asking ? null : problems}
      {/* F25 draws the way back as a link under the offer, with no dock. */}
      {view?.backToLeads === "link" ? (
        <Link label={tp("leads.back")} onPress={props.onLeads} chevron testID="offer-leads" />
      ) : null}
      <Offline offline={props.offline} />
      {/* What became of the try shows in the sheet while it's open. Back, the shade and « Garder mon
          offre » close it, except while a try is out. */}
      <Sheet
        open={asking}
        title={tp("offers.page.withdrawTitle")}
        onClose={props.busy === null ? props.onKeep : () => undefined}
        returnTo={opener}
        testID="offer-withdraw-ask"
      >
        <Txt>{tp("offers.page.withdrawBody")}</Txt>
        {problems}
        <Button
          label={tp("offers.page.withdrawConfirm")}
          onPress={props.onWithdraw}
          busy={props.busy === "withdraw"}
          disabled={held && props.busy === null}
          testID="offer-withdraw-confirm"
        />
        <Button
          kind="secondary"
          label={tp("offers.page.withdrawCancel")}
          onPress={props.onKeep}
          disabled={props.busy !== null}
          testID="offer-withdraw-cancel"
        />
        <Offline offline={props.offline} />
      </Sheet>
    </Screen>
  );
}

/** One of « Mes réponses »' cards. */
export type OfferListCard = {
  id: string;
  title: string;
  card: CardView;
  badge: string;
  alternative: boolean;
  total: Row;
  /** « Valable jusqu’au 4 décembre à 18 h » while it holds, else when it was sent. */
  when: When;
  /** The card as one, for a screen reader. */
  spoken: string;
};

export type AnswersListProps = {
  header: ReactNode;
  /** Its private offers: null until they're read. */
  items: readonly OfferListCard[] | null;
  stopped?: Stopped | null | undefined;
  stale?: ProStale | null | undefined;
  onOpen: (id: string) => void;
};

/** « Mes réponses »: the branch's private offers, the newest first (ADR-108), each card opening its own. */
export function AnswersList(props: AnswersListProps) {
  const stacked = useStacked();
  return (
    <Screen testID="answers" tabbed header={props.header}>
      <Txt variant="title" accessibilityRole="header">
        {tp("offers.answers.title")}
      </Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="answers" /> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="answers" /> : null}
      {props.items === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {props.items?.length === 0 ? (
        <StatusCard icon="tag" title={tp("offers.answers.noneTitle")} testID="answers-none">
          <Txt>{tp("offers.answers.noneBody")}</Txt>
        </StatusCard>
      ) : null}
      {props.items?.map((offer) => (
        <Pressable
          key={offer.id}
          onPress={() => {
            props.onOpen(offer.id);
          }}
          accessibilityRole="button"
          accessibilityLabel={offer.spoken}
          style={({ pressed }) => (pressed ? styles.pressed : null)}
          testID={`offers-open-${offer.id}`}
        >
          <Card testID={`offers-item-${offer.id}`}>
            <View style={styles.answer}>
              {stacked ? null : <QuietPhoto photo={offer.card.photo} />}
              <View style={styles.answerWords}>
                <Txt variant="strong">
                  {offer.title}
                  <Room />
                </Txt>
                <Txt variant="sub">{offer.total.label}</Txt>
                <Txt variant="strong" testID={`offers-total-${offer.id}`}>
                  {offer.total.value}
                  <Room />
                </Txt>
                <Txt variant="sub" testID={`offers-when-${offer.id}`}>
                  {offer.when.text}
                </Txt>
                <View style={styles.badges}>
                  <Badge label={offer.badge} testID={`offers-badge-${offer.id}`} />
                  {offer.alternative ? <Badge label={tp("leads.alternative")} /> : null}
                </View>
              </View>
              <Icon name="forward" color={color.ink} />
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

export type OffersListProps = {
  header: ReactNode;
  /** The way to the shop's products, beside them. */
  views: ReactNode;
  /** The branch's Plans d'offre (Stage 6, slice 8); null when it has none to show. */
  plans?: ShopPlansProps | null;
  /** It has none, as just read. */
  none?: boolean;
  /** They're being read: said once, over what's read already. */
  pending?: boolean;
  stopped?: Stopped | null | undefined;
  stale?: ProStale | null | undefined;
  /** When what's shown was read, while it's too old to pass for now. */
  refreshing?: string | null;
  /** « Créer un Plan d'offre » (M13), for whoever may publish. */
  onPlan?: (() => void) | null;
  offline: boolean;
};

/** Produits' « Plans d'offre »: the branch's. */
export function OffersList(props: OffersListProps) {
  return (
    <Screen
      testID={props.none ? "offers-none" : "offers"}
      tabbed
      header={props.header}
      dock={
        props.onPlan ? (
          <Dock>
            <Button icon="plus" label={tp("plans.create")} onPress={props.onPlan} testID="offers-new-plan" />
          </Dock>
        ) : undefined
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("products.title")}
      </Txt>
      {props.views}
      {props.stale ? <ProStalePanel stale={props.stale} id="offers" /> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="offers" /> : null}
      <Refreshing since={props.refreshing} id="offers" />
      {props.pending ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {props.none ? (
        <StatusCard icon="tag" title={tp("empty.offersTitle")} testID="offers-empty">
          <Txt>{tp("empty.offersBody")}</Txt>
        </StatusCard>
      ) : null}
      {props.plans ? <ShopPlans {...props.plans} /> : null}
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  stack: { gap: 8 },
  pressed: { opacity: 0.7 },
  answer: { flexDirection: "row", alignItems: "center", gap: 12 },
  answerWords: { flex: 1, gap: 2 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  centred: { textAlign: "center" },
  totalBox: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: color.cream,
  },
  photo: { gap: 4 },
  photoRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  product: { gap: 4 },
  options: { gap: 16, borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 16 },
});
