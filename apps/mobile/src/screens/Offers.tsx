// M06 · the branch's private offer (spec §5, §18; cat §4.1, §7; T8, T20, T26, T27, T71, T72; ux §16,
// M06; docs/plans/stage-2-app-offers.md, part 6a), as handoff 3's part 2 draws it:
// - F22 · Rédaction (`OfferCompose`): the lead's matched registration (a choice when several matched),
//   the branch's stock of it, the availability confirmed, the quantity the request asks, the unit
//   price and the mandatory fees, the total for that quantity, the condition, the warranty, the
//   validity and the photos of the actual item, apart from the catalog photo; the branch named above
//   "Prévisualiser mon offre".
// - F23 · Aperçu acheteur (`OfferPreview`): the offer as the buyer's card shows it, the catalog
//   visual and the shop's photos apart, each labelled (T71); "Envoyer mon offre", "Modifier mon offre".
// - The branch's offer by its state (`OfferPage`): F26 · Revoir votre offre for one to reconfirm,
//   F25 · Offre refusée, F24 · Révision acceptée for one the buyer reserved, and, built from
//   components, sent, withdrawn, expired and ended.
// - Offres (`OffersList`): the branch's offers, newest sent first.
// Handoff 4's part 6 draws the form refused (F13: each refused field on the critical edge with its
// reason, the preview held until they're put right), the offer sent, withdrawn and expired (F14, F16,
// F17: what the shop does next in the dock), its withdrawal asked in a sheet (F15) and Offres (F18:
// each card whole, with when it was sent and its button in it).
// No screen here ever says whether the buyer sees an offer (T8): an offer above the buyer's budget
// reads exactly like any other. Every word and state comes from the flow (src/pro/OffersFlow.tsx) and
// src/pro/offerWords.ts; these screens only draw it.
import { formatAmount } from "@monbro/domain/format";
import { useRef, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, View, type Pressable } from "react-native";

import { tp } from "../copy/index.ts";
import { useAnnounce, useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, radius, type } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import type { GuidedField, ProposalView } from "../pro/offerGuided.ts";
import { TimeLine, type MatchView, type Row, type Said, type When } from "./Leads.tsx";
import { ProposalCard } from "./OfferGuide.tsx";
import { Dock, ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { CardHead, type CardView } from "./Products.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** The composer's form, as typed: kept as a draft, never the photos nor the stock's confirmation. */
export type OfferFields = {
  /** The lead's matched registration the offer comes from; null until chosen. */
  registration: string | null;
  /** "Je confirme la disponibilité…": asked afresh each time, never kept. */
  confirmed: boolean;
  unitPrice: string;
  fees: string;
  /** Months as text ("0", "12"), "" until chosen. */
  warranty: string;
  /** One of `VALIDITIES` (src/pro/offerWords.ts), "" until chosen. */
  validity: string;
};

export type OfferField =
  "registration" | "confirm" | "unitPrice" | "fees" | "total" | "warranty" | "validity" | "photos";
export type OfferErrors = Partial<Record<OfferField, string>>;

/** One photo of the actual item, as the composer lists it: already on the offer (a revision keeps it
 * by id) or picked on the phone. */
export type OfferPhotoItem = { key: string; label: string; removeLabel: string };

/** The offer as the buyer's card shows it (F23), and as M06's states show the branch's own. */
export type OfferCardView = {
  card: CardView;
  alternative: boolean;
  /** "Maison Awa · Gounghin". */
  place: string;
  /** Quantité proposée, État, Prix unitaire, Frais obligatoires. */
  rows: Row[];
  /** "Total pour 1 article", in its box. */
  total: Row & { spoken: string };
  /** Garantie, Validité. */
  after: Row[];
};

/** What F22 shows of the lead, the branch's stock and the choices. */
export type ComposeView = {
  /** « Recherche RCH7-K4TX · version 2 · quantité demandée 1 ». */
  reference: Said;
  /** The lead's matches, each with what Mes produits says of it; a choice when several. */
  matches: MatchView[];
  /** The chosen registration's stock: its rows, "none" when the branch counts none, "unread", or
   * null while it's read (or nothing is chosen). */
  stock: Row[] | "none" | "unread" | null;
  quantity: string;
  /** The chosen registration's condition, "" until one is chosen. */
  condition: string;
  /** The total for the requested quantity, once the price reads as one. */
  total: string | null;
  warranties: { value: string; label: string }[];
  warrantyRequired: boolean;
  validities: { value: string; label: string }[];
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
  /** « 2 valeurs à confirmer »: the preview waits while any does. */
  waiting: string | null;
  onConfirm: (field: GuidedField) => void;
  onModify: (field: GuidedField) => void;
  onRemove: (field: GuidedField) => void;
};

export type ComposeProps = {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  view: ComposeView;
  fields: OfferFields;
  errors: OfferErrors;
  /** The form's count of submits, for the first refused field's focus. */
  attempt: number;
  /** The phone's own checks refused the preview and still do: it waits until each is put right (F13). */
  refused: boolean;
  /** The field whose choices are open. */
  open: "warranty" | "validity" | null;
  onOpen: (which: "warranty" | "validity" | null) => void;
  onChange: (change: Partial<OfferFields>) => void;
  onGallery: () => void;
  onCamera: () => void;
  onRemovePhoto: (key: string) => void;
  onPreview: () => void;
  refusal?: string | undefined;
  offline: boolean;
  guide?: ComposeGuide | undefined;
};

/** A field the shop doesn't type: the request's quantity, the registration's condition (F22 draws
 * them as fields; F13 dashes what can't be typed over). */
function Fixed({ label, value, note, testID }: { label: string; value: string; note?: string; testID: string }) {
  return (
    <View style={styles.stack} accessible accessibilityLabel={`${label}, ${value}`} testID={testID}>
      <Txt variant="strong">{label}</Txt>
      <View style={styles.fixed}>
        <Txt>{value}</Txt>
      </View>
      {note ? <Txt variant="sub">{note}</Txt> : null}
    </View>
  );
}

/** The labelled placeholder of a photo of the actual item: private, never the catalog's (T71). */
function ItemPhoto({ label, wide }: { label: string; wide?: boolean }) {
  return (
    <View style={[styles.itemPhoto, wide && styles.itemPhotoWide]} accessible accessibilityLabel={label}>
      <Icon name="image" color={color.secondary} size={wide ? 28 : 24} />
      <Txt variant="fine" style={styles.centred}>
        {tp("offers.compose.photo")}
      </Txt>
      <Txt variant="sub" style={[styles.centred, styles.missing]}>
        {tp("offers.compose.photoMissing")}
      </Txt>
    </View>
  );
}

/** A group's title, which takes the focus and comes into view when its group is the first refused,
 * heard with the reason (ux §03). */
function GroupTitle({
  children,
  variant,
  error,
  first,
  attempt,
}: {
  children: string;
  variant: "strong" | "section";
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
    <View ref={words} accessible accessibilityLabel={error} testID={`offer-error-${field}`}>
      <Txt variant="sub" tone="critical">
        {error}
      </Txt>
    </View>
  ) : null;
}

/** "Votre produit correspondant", then each match; a choice when several matched. */
function MatchChoice({
  matches,
  chosen,
  onChoose,
  error,
  first,
  attempt,
}: {
  matches: readonly MatchView[];
  chosen: string | null;
  onChoose: (registration: string) => void;
  error?: string | undefined;
  first: boolean;
  attempt: number;
}) {
  const several = matches.length > 1;
  return (
    <Card testID="offer-matches">
      <View style={styles.badges}>
        <Badge label={tp("leads.yours")} />
      </View>
      {several ? (
        <GroupTitle variant="strong" error={error} first={first} attempt={attempt}>
          {tp("offers.compose.choose")}
        </GroupTitle>
      ) : null}
      {matches.map((match) => (
        <View key={match.registration} style={styles.stack} testID={`offer-match-${match.registration}`}>
          <CardHead card={match} />
          {match.alternative ? (
            <View style={styles.badges}>
              <Badge label={tp("leads.alternative")} />
            </View>
          ) : null}
          {match.rows.length > 0 ? <Rows bare rows={match.rows} /> : null}
          {several ? (
            <RadioRow
              label={match.title}
              spoken={match.named}
              checked={chosen === match.registration}
              onPress={() => {
                onChoose(match.registration);
              }}
              testID={`offer-choose-${match.registration}`}
            />
          ) : null}
        </View>
      ))}
      {error ? (
        <Txt variant="sub" tone="critical" testID="offer-error-registration">
          {error}
        </Txt>
      ) : null}
    </Card>
  );
}

/** The form's fields from its top, for the first refused one's focus. */
const FORM_ORDER: readonly OfferField[] = [
  "registration",
  "confirm",
  "unitPrice",
  "total",
  "fees",
  "warranty",
  "validity",
  "photos",
];

/** F22 · Rédaction, and part 6's F13 with what's refused. */
export function OfferCompose(props: ComposeProps) {
  const { view, fields, errors, guide, attempt } = props;
  const first = FORM_ORDER.find((field) => errors[field] !== undefined);
  // A refusal of the whole offer is said at the form's foot: a form reopened by one shows it (its
  // words are announced on their own).
  const refusal = useRef<ComponentRef<typeof View>>(null);
  useFocusOnAttempt(attempt, first === undefined && props.refusal !== undefined, null, refusal);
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
          guide.onModify(field);
        }}
        onRemove={() => {
          guide.onRemove(field);
        }}
      />
    );
  };
  const waiting = guide?.waiting ?? null;
  const dock = (
    <Dock place={props.place}>
      {waiting ? (
        <Txt variant="strong" style={styles.centred} testID="offer-guide-waiting">
          {waiting}
        </Txt>
      ) : null}
      <Button
        label={tp("offers.compose.preview")}
        onPress={props.onPreview}
        disabled={props.offline || waiting !== null || props.refused}
        testID="offer-preview"
      />
    </Dock>
  );
  const registrationCard = proposal("registration");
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
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("offers.compose.title")}
      </Txt>
      <Txt variant="sub" accessibilityLabel={view.reference.spoken} testID="offer-reference">
        {view.reference.text}
      </Txt>
      {guide && guide.proposals.length > 0 ? <Txt variant="sub">{tp("offers.guide.confirmEach")}</Txt> : null}
      {registrationCard ?? (
        <MatchChoice
          matches={view.matches}
          chosen={fields.registration}
          onChoose={(registration) => {
            props.onChange({ registration });
          }}
          error={errors.registration}
          first={first === "registration"}
          attempt={attempt}
        />
      )}
      {registrationCard ? (
        <RefusedProposal
          error={errors.registration}
          field="registration"
          first={first === "registration"}
          attempt={attempt}
        />
      ) : null}
      {view.stock !== null ? (
        <Card testID="offer-stock">
          <Txt variant="section" accessibilityRole="header">
            {tp("offers.compose.stock")}
          </Txt>
          {view.stock === "none" ? (
            <Txt variant="sub" testID="offer-stock-none">
              {tp("offers.compose.stockNone")}
            </Txt>
          ) : view.stock === "unread" ? (
            <Txt variant="sub" testID="offer-stock-unread">
              {tp("offers.compose.stockUnread")}
            </Txt>
          ) : (
            <Rows bare rows={view.stock} />
          )}
        </Card>
      ) : null}
      <CheckRow
        label={tp("offers.compose.confirm")}
        checked={fields.confirmed}
        onPress={() => {
          props.onChange({ confirmed: !fields.confirmed });
        }}
        error={errors.confirm}
        attempt={attempt}
        focusOnError={first === "confirm"}
        testID="offer-confirm"
      />
      <Fixed
        label={tp("offers.compose.quantity")}
        value={view.quantity}
        note={tp("offers.compose.quantityNote")}
        testID="offer-quantity"
      />
      {priceCard ?? (
        <TextField
          label={tp("offers.compose.unitPrice")}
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
      <TextField
        label={tp("offers.compose.fees")}
        value={fields.fees}
        onChange={(fees) => {
          props.onChange({ fees });
        }}
        keyboardType="number-pad"
        suffix={CURRENCY}
        maxLength={13}
        error={errors.fees}
        focusOnError={first === "fees"}
        attempt={attempt}
        testID="offer-fees"
      />
      <Card testID="offer-total">
        <Txt variant="sub">{tp("offers.compose.total")}</Txt>
        <Txt variant="amount" tone="ink" testID="offer-total-amount">
          {view.total ?? tp("offers.compose.totalPending")}
        </Txt>
      </Card>
      {view.condition ? (
        <Fixed label={tp("offers.compose.condition")} value={view.condition} testID="offer-condition" />
      ) : null}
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
      {view.warrantyRequired ? <Txt variant="sub">{tp("offers.compose.warrantyRequired")}</Txt> : null}
      {warrantyCard ? (
        <RefusedProposal error={errors.warranty} field="warranty" first={first === "warranty"} attempt={attempt} />
      ) : null}
      {validityCard ?? (
        <Picker
          label={tp("offers.compose.validity")}
          value={fields.validity}
          options={view.validities}
          open={props.open === "validity"}
          onOpen={() => {
            props.onOpen(props.open === "validity" ? null : "validity");
          }}
          onChoose={(validity) => {
            props.onChange({ validity });
            props.onOpen(null);
          }}
          placeholder={tp("offers.compose.validityPick")}
          error={errors.validity}
          attempt={attempt}
          focusOnError={first === "validity"}
          id="offer-validity"
        />
      )}
      {validityCard ? (
        <RefusedProposal error={errors.validity} field="validity" first={first === "validity"} attempt={attempt} />
      ) : null}
      <GroupTitle variant="section" error={errors.photos} first={first === "photos"} attempt={attempt}>
        {tp("offers.compose.photos")}
      </GroupTitle>
      {view.photos.length === 0 ? <ItemPhoto label={tp("offers.compose.photo")} wide /> : null}
      {view.photos.map((photo) => (
        <View key={photo.key} style={styles.photoRow} testID={`offer-photo-${photo.key}`}>
          <ItemPhoto label={photo.label} />
          <View style={styles.grow}>
            <Txt>{photo.label}</Txt>
            <Button
              kind="text"
              label={tp("offers.compose.photoRemove")}
              spoken={photo.removeLabel}
              onPress={() => {
                props.onRemovePhoto(photo.key);
              }}
              testID={`offer-photo-remove-${photo.key}`}
            />
          </View>
        </View>
      ))}
      {view.photosFull ? (
        <Txt variant="sub">{tp("offers.compose.photosFull")}</Txt>
      ) : (
        <>
          <Button
            kind="secondary"
            icon="image"
            label={tp("offers.compose.addPhoto")}
            onPress={props.onGallery}
            disabled={props.offline}
            testID="offer-add-photo"
          />
          <Button
            kind="text"
            label={tp("attach.camera")}
            onPress={props.onCamera}
            disabled={props.offline}
            testID="offer-camera"
          />
        </>
      )}
      <Txt variant="sub">{tp("offers.compose.photoNote")}</Txt>
      {errors.photos ? (
        <Txt variant="sub" tone="critical" testID="offer-error-photos">
          {errors.photos}
        </Txt>
      ) : null}
      <View ref={refusal}>
        <Problems refusal={props.refusal} id="offer" />
      </View>
      <Offline offline={props.offline} />
    </Screen>
  );
}

/** The currency as the formatter writes it after an amount ("F CFA", T48). */
export const CURRENCY = formatAmount(0).replace(/^0\s/u, "");

/** The offer's card, as the buyer's shows it (F23) and M06's states show it (F24 to F26). */
export function OfferCardBlock({ view, badge, testID }: { view: OfferCardView; badge?: string; testID: string }) {
  return (
    <Card testID={testID}>
      <View style={styles.badges}>
        <Badge label={badge ?? tp("offers.preview.private")} testID={`${testID}-badge`} />
        {view.alternative ? <Badge label={tp("leads.alternative")} testID={`${testID}-alternative`} /> : null}
      </View>
      <CardHead card={view.card} />
      <Txt variant="sub">{view.place}</Txt>
      <Rows bare rows={view.rows} />
      <View style={styles.totalBox} accessible accessibilityLabel={view.total.spoken} testID={view.total.testID}>
        <Txt variant="strong" style={styles.grow}>
          {view.total.label}
        </Txt>
        <Txt variant="section" tone="forest">
          {view.total.value}
        </Txt>
      </View>
      <Rows bare rows={view.after} />
    </Card>
  );
}

export type PreviewProps = {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  card: OfferCardView;
  /** The photos of the actual item to send, by their labels. */
  photos: readonly string[];
  busy: boolean;
  stopped?: Stopped | null | undefined;
  refusal?: string | undefined;
  /** A send whose end nobody knows: the preview holds what it sent, and only "Réessayer" goes on. */
  locked: boolean;
  onSend: () => void;
  onEdit: () => void;
  offline: boolean;
};

/** F23 · Aperçu acheteur. */
export function OfferPreview(props: PreviewProps) {
  const dock = (
    <Dock place={props.place}>
      <Button
        label={tp("offers.preview.send")}
        onPress={props.onSend}
        busy={props.busy}
        busyLabel={tp("offers.preview.sending")}
        disabled={props.offline || props.locked}
        testID="offer-send"
      />
      <Button
        kind="text"
        label={tp("offers.preview.edit")}
        onPress={props.onEdit}
        disabled={props.busy || props.locked}
        testID="offer-edit"
      />
    </Dock>
  );
  return (
    <Screen testID="offer-preview-screen" tabbed header={props.header} dock={dock}>
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("offers.preview.title")}
      </Txt>
      <Txt variant="sub">{tp("offers.preview.line")}</Txt>
      <OfferCardBlock view={props.card} testID="offer-preview-card" />
      <Rows rows={[{ label: tp("offers.preview.availability"), value: tp("offers.preview.inStock") }]} bare />
      <Txt variant="section" accessibilityRole="header">
        {tp("offers.preview.photos")}
      </Txt>
      {props.photos.length === 0 ? <ItemPhoto label={tp("offers.compose.photo")} wide /> : null}
      {props.photos.map((label) => (
        <ItemPhoto key={label} label={label} wide />
      ))}
      <Txt variant="sub">{tp("offers.preview.apart")}</Txt>
      <Problems stopped={props.stopped} refusal={props.refusal} id="offer-send" />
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
};

export type OfferPageView = {
  title: string;
  status: OfferStatus | null;
  /** The buyer reserved it (F24): « Recherche RCH7-K4TX · version 1 · Offre version 2 » under the title,
   * null while the request isn't read; its `line` in « Historique ». */
  taken: { of: Said | null } | null;
  /** "Offre version 2 · Envoyée le 2 décembre à 09:20". */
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
  role?: string | undefined;
  place: string;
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
      <Dock place={props.place}>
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
      <Dock place={props.place}>
        <Button label={tp("leads.back")} onPress={props.onLeads} testID="offer-leads" />
      </Dock>
    ) : undefined;
  return (
    <Screen testID={view ? "offer-page" : "offer-page-waiting"} tabbed header={props.header} dock={dock}>
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {view?.title ?? (props.gone ? tp("offers.page.titles.ended") : tp("loading"))}
      </Txt>
      {view?.taken?.of ? (
        <Txt variant="sub" accessibilityLabel={view.taken.of.spoken} testID="offer-taken-of">
          {view.taken.of.text}
        </Txt>
      ) : null}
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
            <Txt variant="sub">{tp("offers.page.adjust")}</Txt>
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
              {props.onReservations ? (
                <Link
                  label={tp("counter.reservationsLink")}
                  onPress={props.onReservations}
                  chevron
                  testID="offer-reservations"
                />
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
        <Txt variant="fine">{props.place}</Txt>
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

/** One of Offres' cards. */
export type OfferListCard = {
  id: string;
  title: string;
  card: CardView;
  badge: string;
  alternative: boolean;
  total: Row;
  validUntil: When;
  /** "Envoyée le 2 décembre à 09:20". */
  sentAt: When;
};

export type OffersListProps = {
  header: ReactNode;
  role?: string | undefined;
  items: readonly OfferListCard[] | null;
  stopped?: Stopped | null | undefined;
  stale?: ProStale | null | undefined;
  onOpen: (id: string) => void;
  onCatalog?: (() => void) | undefined;
  offline: boolean;
};

/** Offres: the branch's offers (part 6's F18). */
export function OffersList(props: OffersListProps) {
  return (
    <Screen testID="offers" tabbed header={props.header}>
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("offers.list.title")}
      </Txt>
      <Txt variant="sub">{tp("offers.list.line")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="offers" /> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="offers" /> : null}
      {props.items === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {props.items?.map((offer) => (
        <Card key={offer.id} testID={`offers-item-${offer.id}`}>
          <View style={styles.badges}>
            <Badge label={offer.badge} testID={`offers-badge-${offer.id}`} />
            {offer.alternative ? <Badge label={tp("leads.alternative")} /> : null}
          </View>
          <CardHead card={offer.card} />
          <Rows bare rows={[offer.total]} />
          <TimeLine when={offer.validUntil} testID={`offers-valid-${offer.id}`} />
          <Txt variant="sub" accessibilityLabel={offer.sentAt.spoken} testID={`offers-sent-${offer.id}`}>
            {offer.sentAt.text}
          </Txt>
          <Button
            kind="secondary"
            label={tp("offers.list.open")}
            spoken={tp("offers.list.openOn", { title: offer.title })}
            onPress={() => {
              props.onOpen(offer.id);
            }}
            testID={`offers-open-${offer.id}`}
          />
        </Card>
      ))}
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  stack: { gap: 8 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  centred: { textAlign: "center" },
  fixed: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.cream,
  },
  totalBox: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: color.cream,
  },
  photoRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  // The dashed box (part 6's `.actualphoto`): the actual item's photo, private, labelled apart from
  // the catalog's (T71).
  itemPhoto: {
    width: 96,
    minHeight: 96,
    padding: 8,
    borderRadius: radius.control,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.control,
    backgroundColor: color.cream,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  itemPhotoWide: { width: "100%", minHeight: 152 },
  // Its caption is 12 points, as the catalog's (src/ui/CatalogPhoto.tsx).
  missing: { ...type.tab },
});
