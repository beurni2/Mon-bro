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
//   F25 · Offre refusée, and, built from components, sent, withdrawn, expired, reserved and ended.
// - Offres (`OffersList`, built from components): the branch's offers, newest sent first.
// No screen here ever says whether the buyer sees an offer (T8): an offer above the buyer's budget
// reads exactly like any other. Every word and state comes from the flow (src/pro/OffersFlow.tsx) and
// src/pro/offerWords.ts; these screens only draw it.
import { formatAmount } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import type { GuidedField, ProposalView } from "../pro/offerGuided.ts";
import { TimeLine, type MatchView, type Row, type Said, type When } from "./Leads.tsx";
import { ProposalCard } from "./OfferGuide.tsx";
import { ProStalePanel, type ProStale } from "./Pro.tsx";
import { CardHead, Dock, RoleLine, type CardView } from "./Products.tsx";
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
 * them as fields). */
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
      <Icon name="image" color={color.ink} size={24} />
      <Txt variant="fine" tone="ink" style={styles.centred}>
        {tp("offers.compose.photo")}
      </Txt>
      <Txt variant="sub" style={styles.centred}>
        {tp("offers.compose.photoMissing")}
      </Txt>
    </View>
  );
}

/** "Votre produit correspondant", then each match; a choice when several matched. */
function MatchChoice({
  matches,
  chosen,
  onChoose,
  error,
}: {
  matches: readonly MatchView[];
  chosen: string | null;
  onChoose: (registration: string) => void;
  error?: string | undefined;
}) {
  const several = matches.length > 1;
  return (
    <Card testID="offer-matches">
      <View style={styles.badges}>
        <Badge label={tp("leads.yours")} />
      </View>
      {several ? (
        <Txt variant="strong" accessibilityRole="header">
          {tp("offers.compose.choose")}
        </Txt>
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

/** F22 · Rédaction. */
export function OfferCompose(props: ComposeProps) {
  const { view, fields, errors, guide } = props;
  const first = (Object.keys(errors) as OfferField[])[0];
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
        disabled={props.offline || waiting !== null}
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
        />
      )}
      {registrationCard && errors.registration ? (
        <Txt variant="sub" tone="critical" testID="offer-error-registration">
          {errors.registration}
        </Txt>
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
        testID="offer-confirm"
      />
      {errors.confirm ? (
        <Txt variant="sub" tone="critical" testID="offer-error-confirm">
          {errors.confirm}
        </Txt>
      ) : null}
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
          attempt={props.attempt}
          testID="offer-unit-price"
        />
      )}
      {priceCard && (errors.unitPrice ?? errors.total) ? (
        <Txt variant="sub" tone="critical" testID="offer-error-unitPrice">
          {errors.unitPrice ?? errors.total}
        </Txt>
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
        attempt={props.attempt}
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
          id="offer-warranty"
        />
      )}
      {view.warrantyRequired ? <Txt variant="sub">{tp("offers.compose.warrantyRequired")}</Txt> : null}
      {errors.warranty ? (
        <Txt variant="sub" tone="critical" testID="offer-error-warranty">
          {errors.warranty}
        </Txt>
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
          id="offer-validity"
        />
      )}
      {errors.validity ? (
        <Txt variant="sub" tone="critical" testID="offer-error-validity">
          {errors.validity}
        </Txt>
      ) : null}
      <Txt variant="section" accessibilityRole="header">
        {tp("offers.compose.photos")}
      </Txt>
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
      <Problems refusal={props.refusal} id="offer" />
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
  /** "Offre version 2 · Envoyée le 2 décembre à 09:20". */
  line: Said;
  card: OfferCardView;
  reconfirm: ReconfirmView | null;
  /** Which actions the state allows. */
  revise: boolean;
  withdraw: boolean;
  backToLeads: boolean;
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
  /** The withdrawal asked first, then sent. */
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
  /** M06 / Conversation (6c): the thread with the buyer, while the lead takes one or once open. */
  onConversation?: (() => void) | undefined;
  offline: boolean;
};

/** M06 by the offer's state. */
export function OfferPage(props: OfferPageProps) {
  const { view } = props;
  const held = props.offline || props.busy !== null;
  const reconfirm = view?.reconfirm ?? null;
  const dock = view?.revise ? (
    <Dock place={props.place}>
      <Button label={tp("offers.page.revise")} onPress={props.onRevise} disabled={held} testID="offer-revise" />
    </Dock>
  ) : undefined;
  return (
    <Screen testID={view ? "offer-page" : "offer-page-waiting"} tabbed header={props.header} dock={dock}>
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {view?.title ?? (props.gone ? tp("offers.page.titles.ended") : tp("loading"))}
      </Txt>
      {props.done ? <StatusCard icon="check" title={props.done} edge="confirmed" testID="offer-done" /> : null}
      {props.gone ? <Txt testID="offer-gone">{tp("offers.page.gone")}</Txt> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="offer-page" /> : null}
      {view?.status ? (
        <StatusCard icon={view.status.icon} title={view.status.title} testID="offer-status">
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
          <Txt variant="sub" accessibilityLabel={view.line.spoken} testID="offer-line">
            {view.line.text}
          </Txt>
          <OfferCardBlock view={view.card} testID="offer-card" />
        </>
      ) : null}
      {view && props.onConversation ? (
        <Link label={tp("thread.open")} onPress={props.onConversation} chevron testID="offer-thread" />
      ) : null}
      {view?.withdraw && !props.asking ? (
        <Button
          kind="text"
          label={tp("offers.page.withdraw")}
          onPress={props.onAskWithdraw}
          disabled={held}
          testID="offer-withdraw"
        />
      ) : null}
      {view?.withdraw && props.asking ? (
        <StatusCard icon="warning" title={tp("offers.page.withdrawTitle")} edge="warn" testID="offer-withdraw-ask">
          <Txt>{tp("offers.page.withdrawBody")}</Txt>
          <Button
            label={tp("offers.page.withdrawConfirm")}
            onPress={props.onWithdraw}
            busy={props.busy === "withdraw"}
            disabled={props.offline}
            testID="offer-withdraw-confirm"
          />
          <Button
            kind="text"
            label={tp("offers.page.withdrawCancel")}
            onPress={props.onKeep}
            disabled={props.busy !== null}
            testID="offer-withdraw-cancel"
          />
        </StatusCard>
      ) : null}
      <Problems stopped={props.commandStopped} refusal={props.refusal} id="offer-command" />
      {/* F25 draws the way back as a link under the offer, with no dock. */}
      {view?.backToLeads && !view.revise ? (
        <Link label={tp("leads.back")} onPress={props.onLeads} chevron testID="offer-leads" />
      ) : null}
      <Offline offline={props.offline} />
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

/** Offres: the branch's offers (built from components). */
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
        <View key={offer.id} style={styles.stack}>
          <Card testID={`offers-item-${offer.id}`}>
            <View style={styles.badges}>
              <Badge label={offer.badge} testID={`offers-badge-${offer.id}`} />
              {offer.alternative ? <Badge label={tp("leads.alternative")} /> : null}
            </View>
            <CardHead card={offer.card} />
            <Rows bare rows={[offer.total]} />
            <TimeLine when={offer.validUntil} testID={`offers-valid-${offer.id}`} />
          </Card>
          <Button
            kind="secondary"
            label={tp("offers.list.open")}
            spoken={tp("offers.list.openOn", { title: offer.title })}
            onPress={() => {
              props.onOpen(offer.id);
            }}
            testID={`offers-open-${offer.id}`}
          />
        </View>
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
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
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
  // F22's dashed box: the actual item's photo, private, labelled apart from the catalog's (T71).
  itemPhoto: {
    width: 96,
    minHeight: 96,
    padding: 8,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: hairline.card,
    backgroundColor: color.cream,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  itemPhotoWide: { width: "100%", minHeight: 200 },
});
