// M07 · a missing product proposed from Mes produits, and its review (cat §6.1, §6.2; FQ54; ux §16:
// "propose a missing product. Track review."; docs/plans/stage-2-app-mes-produits.md, slice 3b), as
// handoff 3's part 2 draws it:
// - F12 · Produit proposé: the product's name, its exact reference, its brand, the category and its
//   published attributes (each "Non renseigné" until chosen), the condition proposed, the pack (the
//   contract needs one; F12 draws none, built from Stage 1's fields), "Références proches du
//   catalogue" with "Choisir cette référence", the reference photo as private evidence, the consent
//   "Enregistrer dans cette boutique si le produit est approuvé tel que décrit", unticked until the
//   person ticks it; the branch above "Envoyer ma proposition" and "Garder le brouillon" (ux §16).
// - F13 · En revue, after sending; F14 · Informations demandées: Studio's question, "Votre réponse",
//   one more private photo, "Envoyer ma réponse"; F15 · Ma proposition: approved and registered once
//   (the registration's own state and availability).
// - Handoff 4's part 6 (docs/plans/stage-2a-app-frames.md): F24, the proposal waiting, with its
//   exchanges and "Retirer ma proposition"; F25, approved or merged but not registered, with the
//   reason and the way to choose it in Mes produits; F26, refused with Studio's reason, and F27,
//   withdrawn, each with "Proposer à nouveau"; F28, the withdrawal, asked first. Under the state's
//   card, when it was sent and answered; the product in one card beside its photo.
// - F02's pending card is in src/screens/Products.tsx (`PendingCard`).
// No proposal shows a reference like F13's "CAT-4827": the contract has none (FQ48's reading). Every
// state comes from the flow (src/pro/ProposalsFlow.tsx); these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { SchemaAttribute } from "../requests/terms.ts";
import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow, Chip, RadioRow } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { AttachAction, PhotoProblem, type PhotoCardProps } from "./Attachments.tsx";
import { CardHead, EvidencePhoto, type CardView, type PhotoKind, type PhotoView } from "./Products.tsx";
import { Dock, ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** The units a pack's amount can be in (the contract's). */
export const SIZE_UNITS = ["g", "kg", "ml", "l"] as const;
export type SizeUnit = (typeof SIZE_UNITS)[number];

/** F12's fields, as typed. `attributes`: each attribute chosen or typed, by its key ("true" or
 * "false" for a yes-or-no one); one left out is "Non renseigné". */
export type ProposalFields = {
  category: string | null;
  product: string;
  brand: string;
  model: string;
  container: string;
  size: string;
  unit: SizeUnit | null;
  count: string;
  condition: "new" | "used";
  consent: boolean;
  attributes: Record<string, string>;
};

/** A field's error by its name, an attribute's as `attribute.<key>`, and `attributes` for all of them. */
export type ProposalErrors = Readonly<Record<string, string>>;

/** A time in branch time, and what a screen reader says for it (T4). */
export type When = { text: string; spoken: string };
export const whenOf = (at: string, now: string): When => ({
  text: formatDateTime(new Date(at), { now: new Date(now) }),
  spoken: formatFullDateTime(new Date(at)),
});

function AtLine({ words, at }: { words: (when: string) => string; at: When }) {
  return (
    <Txt variant="sub" accessibilityLabel={words(at.spoken)}>
      {words(at.text)}
    </Txt>
  );
}

/** A time beside its clock, in semibold small words, as part 6's frames write when the proposal was
 * sent and answered. */
function AtRow({ words, at, testID }: { words: (when: string) => string; at: When; testID: string }) {
  return (
    <View style={styles.inline} accessible accessibilityLabel={words(at.spoken)} testID={testID}>
      <Icon name="clock" size={20} color={color.ink} />
      <Txt variant="fine" style={styles.grow}>
        {words(at.text)}
      </Txt>
    </View>
  );
}

/** The reference photo, private evidence for the catalog team (T71), as F12 and F14 draw it: its
 * labelled box (the photo itself never shown again, kept by id alone), "Ajouter une preuve privée"
 * (F14: "Joindre…") and, built from components, "Prendre une photo"; F12 heads it and says who sees it. */
function EvidenceField({
  photo,
  locked,
  heading,
  join,
  testID,
}: {
  photo: Omit<PhotoCardProps, "testID" | "of">;
  locked?: boolean | undefined;
  heading?: boolean | undefined;
  join?: boolean | undefined;
  testID: string;
}) {
  const disabled = photo.disabled === true || Boolean(locked);
  const title = tp("attach.evidenceTitle");
  return (
    <View style={styles.stack} testID={testID}>
      {heading ? <Txt variant="section">{title}</Txt> : null}
      <EvidencePhoto />
      {photo.state === "none" ? (
        <>
          <Button
            kind="secondary"
            icon="image"
            label={tp(join ? "attach.evidenceJoin" : "attach.evidenceAdd")}
            onPress={photo.onGallery}
            disabled={disabled}
            testID={`${testID}-gallery`}
          />
          <AttachAction
            label={tp("attach.camera")}
            onPress={photo.onCamera}
            disabled={disabled}
            testID={`${testID}-camera`}
          />
          {heading ? (
            <Txt variant="sub" testID={`${testID}-line`}>
              {tp("attach.evidenceNone")}
            </Txt>
          ) : null}
        </>
      ) : (
        <>
          <Txt variant="sub" testID={`${testID}-line`}>
            {tp("attach.evidenceChosen")}
          </Txt>
          <AttachAction
            label={tp("attach.replace")}
            of={title}
            onPress={photo.onGallery}
            disabled={disabled}
            testID={`${testID}-replace`}
          />
          <AttachAction
            label={tp("attach.remove")}
            of={title}
            onPress={photo.onRemove}
            disabled={disabled}
            testID={`${testID}-remove`}
          />
        </>
      )}
      <PhotoProblem error={photo.error} testID={testID} />
    </View>
  );
}

/** A catalog variant close to what's typed (F12), and how it differs ("taille S"). */
export type NearView = CardView & { differs?: string | undefined };

export type ProposalFormProps = {
  header: ReactNode;
  role?: string | undefined;
  /** "Maison Awa · Gounghin". */
  place: string;
  /** The catalog's categories, as F12 names them ("Vêtements · Polos"); null while they're read. */
  categories: readonly { id: string; name: string }[] | null;
  /** The chosen category's published attributes; null while they're read; `failed` when they can't be. */
  attributes: readonly SchemaAttribute[] | null;
  attributesFailed?: (() => void) | null | undefined;
  fields: ProposalFields;
  onField: <K extends keyof ProposalFields>(field: K, value: ProposalFields[K]) => void;
  onAttribute: (key: string, value: string | null) => void;
  errors: ProposalErrors;
  /** Which picker is open: "category", or an attribute's key. */
  open: string | null;
  onOpen: (which: string | null) => void;
  near: readonly NearView[];
  onNear?: ((id: string) => void) | undefined;
  /** The reference photo; null for a role the server won't take a photo from. */
  photo: Omit<PhotoCardProps, "testID" | "of"> | null;
  busy?: boolean | undefined;
  /** A try nobody knows the end of: the form holds what it sent, for "Réessayer" to send it again. */
  locked?: boolean | undefined;
  offline?: boolean | undefined;
  stopped?: Stopped | null | undefined;
  refusal?: string | undefined;
  onSend: () => void;
  onKeep: () => void;
};

const FIELD_ORDER = ["product", "model", "brand", "category"] as const;
const PACK_ORDER = ["container", "size", "unit", "count"] as const;

/** One of the category's attributes: a choice or yes-or-no as a picker with "Non renseigné" first,
 * a number typed in its unit. */
function AttributeField(props: {
  attribute: SchemaAttribute;
  value: string | undefined;
  onChange: (value: string | null) => void;
  open: boolean;
  onOpen: () => void;
  error?: string | undefined;
  focusOnError: boolean;
  disabled: boolean;
}) {
  const { attribute } = props;
  const id = `propose-attribute-${attribute.key}`;
  if (attribute.type === "number")
    return (
      <TextField
        label={attribute.label}
        hint={attribute.unit ? tp("proposals.numberIn", { unit: attribute.unit }) : tp("proposals.number")}
        value={props.value ?? ""}
        onChange={(value) => {
          props.onChange(value.trim() === "" ? null : value);
        }}
        error={props.error}
        focusOnError={props.focusOnError}
        editable={!props.disabled}
        keyboardType="decimal-pad"
        maxLength={12}
        testID={id}
      />
    );
  const options =
    attribute.type === "choice"
      ? attribute.choices.map((one) => ({ value: one.value, label: one.label }))
      : [
          { value: "true", label: tp("proposals.yes") },
          { value: "false", label: tp("proposals.no") },
        ];
  return (
    <View style={styles.stack}>
      <Picker
        label={attribute.label}
        value={props.value ?? ""}
        options={[{ value: "", label: tp("proposals.unknown") }, ...options]}
        open={props.open}
        onOpen={props.onOpen}
        onChoose={(value) => {
          props.onChange(value === "" ? null : value);
        }}
        disabled={props.disabled}
        id={id}
      />
      {props.error ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID={`${id}-error`}>
          {props.error}
        </Txt>
      ) : null}
    </View>
  );
}

/** F12 · Produit proposé. */
export function ProposalForm(props: ProposalFormProps) {
  const { fields, errors, onField } = props;
  const held = Boolean(props.busy) || Boolean(props.locked);
  const firstText = [...FIELD_ORDER, ...PACK_ORDER].find((field) => errors[field] !== undefined);
  const firstAttribute = firstText
    ? undefined
    : props.attributes?.find((one) => errors[`attribute.${one.key}`] !== undefined)?.key;
  const text = (field: "product" | "brand" | "model" | "container" | "size" | "count") => ({
    value: fields[field],
    onChange: (value: string) => {
      onField(field, value);
    },
    error: errors[field],
    focusOnError: firstText === field,
    editable: !held,
    testID: `propose-${field}`,
  });
  const toggle = (which: string) => {
    props.onOpen(props.open === which ? null : which);
  };
  return (
    <Screen
      testID="propose"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("proposals.send")}
            onPress={props.onSend}
            busy={Boolean(props.busy)}
            busyLabel={tp("proposals.busy")}
            disabled={Boolean(props.offline)}
            testID="propose-send"
          />
          <Button
            kind="text"
            label={tp("proposals.keep")}
            onPress={props.onKeep}
            disabled={held}
            testID="propose-keep"
          />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("proposals.title")}</Txt>
      <TextField label={tp("proposals.name")} maxLength={80} autoCapitalize="sentences" {...text("product")} />
      <TextField
        label={tp("proposals.model")}
        hint={tp("proposals.modelHint")}
        maxLength={60}
        autoCapitalize="characters"
        {...text("model")}
      />
      <TextField label={tp("proposals.brand")} hint={tp("proposals.brandHint")} maxLength={60} {...text("brand")} />
      <View style={styles.stack}>
        {props.categories ? (
          <Picker
            label={tp("proposals.category")}
            value={fields.category ?? ""}
            options={[
              ...(fields.category === null ? [{ value: "", label: tp("proposals.categoryNone") }] : []),
              ...props.categories.map((one) => ({ value: one.id, label: one.name })),
            ]}
            open={props.open === "category"}
            onOpen={() => {
              toggle("category");
            }}
            onChoose={(value) => {
              if (value !== "") onField("category", value);
              props.onOpen(null);
            }}
            disabled={held}
            id="propose-category"
          />
        ) : (
          <Txt variant="sub">{tp("loading")}</Txt>
        )}
        {errors.category ? (
          <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="propose-category-error">
            {errors.category}
          </Txt>
        ) : null}
      </View>
      {fields.category !== null && props.attributesFailed ? (
        <View style={styles.stack}>
          <Txt variant="sub" tone="critical" testID="propose-attributes-failed">
            {tp("proposals.attributesFailed")}
          </Txt>
          <Link
            role="button"
            label={tp("stopped.retry")}
            onPress={props.attributesFailed}
            testID="propose-attributes-retry"
          />
        </View>
      ) : fields.category !== null && props.attributes === null ? (
        <Txt variant="sub">{tp("loading")}</Txt>
      ) : null}
      {props.attributes?.map((attribute) => (
        <AttributeField
          key={attribute.key}
          attribute={attribute}
          value={fields.attributes[attribute.key]}
          onChange={(value) => {
            props.onAttribute(attribute.key, value);
            props.onOpen(null);
          }}
          open={props.open === attribute.key}
          onOpen={() => {
            toggle(attribute.key);
          }}
          error={errors[`attribute.${attribute.key}`]}
          focusOnError={firstAttribute === attribute.key}
          disabled={held}
        />
      ))}
      {errors.attributes ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="propose-attributes-error">
          {errors.attributes}
        </Txt>
      ) : null}
      <View style={styles.stack} accessibilityRole="radiogroup" accessibilityLabel={tp("proposals.condition")}>
        <Txt variant="strong">{tp("proposals.condition")}</Txt>
        {(["new", "used"] as const).map((condition) => (
          <RadioRow
            key={condition}
            label={tp(`products.condition.${condition}`)}
            checked={fields.condition === condition}
            onPress={() => {
              onField("condition", condition);
            }}
            disabled={held}
            testID={`propose-condition-${condition}`}
          />
        ))}
      </View>
      <Txt variant="section">{tp("catalog.pack")}</Txt>
      <TextField
        label={tp("catalog.container")}
        hint={tp("catalog.containerHint")}
        maxLength={40}
        autoCapitalize="none"
        {...text("container")}
      />
      <TextField
        label={tp("catalog.size")}
        hint={tp("catalog.sizeHint")}
        keyboardType="decimal-pad"
        maxLength={9}
        {...text("size")}
      />
      <View style={styles.stack}>
        <Txt variant="strong">{tp("catalog.unit")}</Txt>
        <View style={styles.chips}>
          {SIZE_UNITS.map((unit) => (
            <Chip
              key={unit}
              label={unit}
              spoken={tp(`catalog.unitSpoken.${unit}`)}
              checked={fields.unit === unit}
              onPress={() => {
                onField("unit", fields.unit === unit ? null : unit);
              }}
              disabled={held}
              testID={`propose-unit-${unit}`}
            />
          ))}
        </View>
        {errors.unit ? (
          <Txt variant="sub" tone="critical" testID="propose-unit-error">
            {errors.unit}
          </Txt>
        ) : null}
      </View>
      <TextField label={tp("catalog.count")} keyboardType="number-pad" maxLength={4} {...text("count")} />
      {props.near.length > 0 ? (
        <View style={styles.stack} testID="propose-near">
          <Txt variant="section">{tp("proposals.near")}</Txt>
          {props.near.map((card) => (
            <Card key={card.id} testID={`propose-near-${card.id}`}>
              <CardHead card={card} />
              {card.differs ? <Txt variant="sub">{card.differs}</Txt> : null}
              {props.onNear ? (
                <Button
                  kind="secondary"
                  label={tp("proposals.choose")}
                  hint={tp("proposals.chooseOn", { title: card.named })}
                  onPress={() => {
                    props.onNear?.(card.id);
                  }}
                  disabled={held}
                  testID={`propose-near-choose-${card.id}`}
                />
              ) : null}
            </Card>
          ))}
          <Txt variant="sub">{tp("proposals.nearHint")}</Txt>
        </View>
      ) : null}
      {props.photo ? <EvidenceField photo={props.photo} locked={props.locked} heading testID="propose-photo" /> : null}
      <CheckRow
        label={tp("proposals.consent")}
        checked={fields.consent}
        onPress={() => {
          onField("consent", !fields.consent);
        }}
        disabled={held}
        testID="propose-consent"
      />
      <Problems stopped={props.stopped} refusal={props.refusal} id="propose" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

/** A proposal's product as its screens show it: its name, its line, and its rows. */
export type ProposalCardView = {
  title: string;
  line: string;
  rows: readonly { label: string; value: string; testID?: string }[];
  /** The catalog's photo of the product a proposal became; null for the labelled missing-photo state,
   * and for a product only described yet (the shop's own photo is private evidence, T71); undefined
   * while the catalog's product isn't read: nothing is said of its photo. */
  photo: PhotoView | undefined;
  /** What the missing photo's box says it would be: « exacte » for the catalog's product, nothing for
   * one only described yet. */
  photoKind: PhotoKind | null;
};

function ProposalCard({ product, place }: { product: ProposalCardView; place: string }) {
  const { title, line, photo } = product;
  const named = line ? tp("products.named", { title, line }) : title;
  return (
    <Card testID="proposal-summary">
      {photo === undefined ? (
        <>
          <Txt variant="section">{title}</Txt>
          {line ? <Txt variant="sub">{line}</Txt> : null}
        </>
      ) : (
        <CardHead card={{ id: "proposal", title, line, named, photo, photoKind: product.photoKind }} />
      )}
      <Rows bare rows={product.rows} />
      <Txt variant="sub">{place}</Txt>
    </Card>
  );
}

export type ProposalSentProps = {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  product: ProposalCardView;
  sentAt: When;
  consent: boolean;
  onSee: () => void;
};

/** F13 · En revue. */
export function ProposalSent(props: ProposalSentProps) {
  return (
    <Screen
      testID="proposal-sent"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button label={tp("proposals.sent.see")} onPress={props.onSee} testID="proposal-see" />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("proposals.sent.title")}</Txt>
      <StatusCard icon="clock" title={tp("proposals.sent.status")}>
        <Txt>{tp("proposals.sent.body")}</Txt>
        <AtLine words={(when) => tp("proposals.sent.at", { when })} at={props.sentAt} />
      </StatusCard>
      <ProposalCard product={props.product} place={props.place} />
      <Txt variant="sub" testID="proposal-consent">
        {tp(props.consent ? "proposals.consentGiven" : "proposals.consentNone")}
      </Txt>
    </Screen>
  );
}

/** One of Studio's requests or the shop's answers, as the exchanges list it. */
export type ExchangeView = { kind: "request" | "answer"; message: string; at: When };

/** "Équipe catalogue · 2 décembre à 09:15", "Votre réponse · 2 décembre à 09:20". */
const exchangeHead = (one: ExchangeView, when: string) =>
  tp(one.kind === "request" ? "proposals.view.request" : "proposals.view.answer", { when });

function Exchanges({ exchanges }: { exchanges: readonly ExchangeView[] }) {
  if (exchanges.length === 0) return null;
  return (
    <View style={styles.stack} testID="proposal-exchanges">
      <Txt variant="section">{tp("proposals.view.exchanges")}</Txt>
      {exchanges.map((one, index) => (
        <Card key={`${one.kind}-${String(index)}`}>
          <Txt variant="fine" accessibilityLabel={exchangeHead(one, one.at.spoken)}>
            {exchangeHead(one, one.at.text)}
          </Txt>
          <Txt>{one.message}</Txt>
        </Card>
      ))}
    </View>
  );
}

/** The commands' line for a proposal from another branch than the active one (an owner reading it). */
function Elsewhere({ text }: { text?: string | undefined }) {
  return text ? (
    <Txt variant="sub" testID="proposal-elsewhere">
      {text}
    </Txt>
  ) : null;
}

/** What a command said once it came back changed or refused (the proposal read again). */
function Said({ text }: { text?: string | null | undefined }) {
  return text ? (
    <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="proposal-said">
      {text}
    </Txt>
  ) : null;
}

export type ProposalAskedProps = {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  product: string;
  /** Studio's latest request. */
  request: { message: string; at: When };
  /** The exchanges before it, oldest first. */
  earlier: readonly ExchangeView[];
  answer: string;
  onAnswer: (text: string) => void;
  answerError?: string | undefined;
  /** One more private photo; null for a role the server won't take one from, or a proposal with four. */
  photo: Omit<PhotoCardProps, "testID" | "of"> | null;
  consent: boolean;
  busy?: boolean | undefined;
  locked?: boolean | undefined;
  offline?: boolean | undefined;
  stopped?: Stopped | null | undefined;
  refusal?: string | undefined;
  said?: string | null | undefined;
  stale?: ProStale | null | undefined;
  /** Answering and withdrawing, for someone at the proposal's branch who may; else `elsewhere`. */
  onSend?: (() => void) | undefined;
  onWithdraw?: (() => void) | undefined;
  elsewhere?: string | undefined;
};

/** F14 · Informations demandées. */
export function ProposalAsked(props: ProposalAskedProps) {
  const held = Boolean(props.busy) || Boolean(props.locked);
  const { onSend } = props;
  return (
    <Screen
      testID="proposal-asked"
      tabbed
      header={props.header}
      dock={
        onSend ? (
          <Dock place={props.place}>
            <Button
              label={tp("proposals.asked.send")}
              onPress={onSend}
              busy={Boolean(props.busy)}
              busyLabel={tp("proposals.asked.busy")}
              disabled={Boolean(props.offline)}
              testID="proposal-answer-send"
            />
          </Dock>
        ) : undefined
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("proposals.asked.title")}</Txt>
      <View style={styles.badges}>
        <Badge label={tp("catalog.status.needs_information")} testID="proposal-status" />
      </View>
      <Txt variant="sub">{tp("proposals.asked.of", { product: props.product })}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="proposal" /> : null}
      <Said text={props.said} />
      <Exchanges exchanges={props.earlier} />
      <Card testID="proposal-request">
        <Txt variant="strong">{tp("proposals.asked.from")}</Txt>
        <Txt>{props.request.message}</Txt>
        <View style={styles.inline}>
          <Icon name="clock" size={20} color={color.forest} />
          <Txt variant="strong" tone="forest" accessibilityLabel={props.request.at.spoken} testID="proposal-request-at">
            {props.request.at.text}
          </Txt>
        </View>
      </Card>
      {onSend ? (
        <>
          <TextField
            label={tp("proposals.asked.answer")}
            value={props.answer}
            onChange={props.onAnswer}
            error={props.answerError}
            editable={!held}
            multiline
            maxLength={500}
            autoCapitalize="sentences"
            testID="proposal-answer"
          />
          {props.photo ? (
            <EvidenceField photo={props.photo} locked={props.locked} join testID="proposal-photo" />
          ) : null}
        </>
      ) : null}
      <Notice>{tp(props.consent ? "proposals.asked.kept" : "proposals.asked.keptNoConsent")}</Notice>
      <Problems stopped={props.stopped} refusal={props.refusal} id="proposal" />
      <Elsewhere text={props.elsewhere} />
      {props.onWithdraw ? (
        <Link
          role="button"
          label={tp("proposals.view.withdraw")}
          onPress={props.onWithdraw}
          disabled={held || Boolean(props.offline)}
          testID="proposal-withdraw"
        />
      ) : null}
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

export type ProposalViewProps = {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  testID: string;
  title: string;
  status: { icon: IconName; title: string; lines: readonly string[] };
  /** When it was sent, and when Studio decided; `undecided` while it waits for Studio. */
  sentAt: When;
  decidedAt?: When | undefined;
  undecided?: boolean | undefined;
  product: ProposalCardView;
  /** Studio's reason, with a refusal only. */
  reason?: string | undefined;
  exchanges: readonly ExchangeView[];
  /** The page's last line: the consent's reach, or where its availability is managed. */
  foot?: string | undefined;
  said?: string | null | undefined;
  elsewhere?: string | undefined;
  stale?: ProStale | null | undefined;
  /** The dock's action ("Voir dans Mes produits", "Proposer à nouveau", "Choisir ce produit…"). */
  action?: { label: string; onPress: () => void; testID: string } | undefined;
  /** "Retirer ma proposition" in the dock, while it waits for Studio. */
  onWithdraw?: (() => void) | undefined;
  offline?: boolean | undefined;
};

/** Ma proposition, waiting for Studio, decided or withdrawn (F15; handoff 4's part 6, F24 to F27). */
export function ProposalView(props: ProposalViewProps) {
  const { action, onWithdraw } = props;
  return (
    <Screen
      testID={props.testID}
      tabbed
      header={props.header}
      dock={
        action ? (
          <Dock place={props.place}>
            <Button label={action.label} onPress={action.onPress} testID={action.testID} />
          </Dock>
        ) : onWithdraw ? (
          <Dock place={props.place}>
            <Button
              label={tp("proposals.view.withdraw")}
              onPress={onWithdraw}
              disabled={Boolean(props.offline)}
              testID="proposal-withdraw"
            />
          </Dock>
        ) : undefined
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{props.title}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="proposal" /> : null}
      <Said text={props.said} />
      <StatusCard icon={props.status.icon} title={props.status.title} testID="proposal-status">
        {props.status.lines.map((line) => (
          <Txt key={line}>{line}</Txt>
        ))}
      </StatusCard>
      <View style={styles.stack}>
        <AtRow words={(when) => tp("proposals.sent.at", { when })} at={props.sentAt} testID="proposal-sent-at" />
        {props.decidedAt ? (
          <AtRow
            words={(when) => tp("proposals.view.decidedAt", { when })}
            at={props.decidedAt}
            testID="proposal-decided-at"
          />
        ) : props.undecided ? (
          <Txt variant="sub" testID="proposal-undecided">
            {tp("proposals.view.undecided")}
          </Txt>
        ) : null}
      </View>
      {props.reason ? (
        <Card testID="proposal-reason">
          <Txt variant="section">{tp("proposals.rejected.reason")}</Txt>
          <Txt>{props.reason}</Txt>
        </Card>
      ) : null}
      <ProposalCard product={props.product} place={props.place} />
      <Exchanges exchanges={props.exchanges} />
      {props.foot ? (
        <Txt variant="sub" testID="proposal-foot">
          {props.foot}
        </Txt>
      ) : null}
      <Elsewhere text={props.elsewhere} />
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

export type ProposalWithdrawProps = {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  product: string;
  busy?: boolean | undefined;
  offline?: boolean | undefined;
  stopped?: Stopped | null | undefined;
  refusal?: string | undefined;
  onConfirm: () => void;
  onKeep: () => void;
};

/** F28 of handoff 4's part 6 · "Retirer cette proposition ?", asked before the withdrawal. After a try
 * nobody knows the end of, "Réessayer" is the way to send it again (T54). */
export function ProposalWithdraw(props: ProposalWithdrawProps) {
  return (
    <Screen
      testID="proposal-withdrawing"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("proposals.withdraw.confirm")}
            onPress={props.onConfirm}
            busy={Boolean(props.busy)}
            busyLabel={tp("proposals.withdraw.busy")}
            disabled={Boolean(props.offline) || Boolean(props.stopped)}
            testID="proposal-withdraw-confirm"
          />
          <Button
            kind="secondary"
            label={tp("proposals.withdraw.keep")}
            onPress={props.onKeep}
            disabled={Boolean(props.busy)}
            testID="proposal-withdraw-keep"
          />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("proposals.withdraw.title")}</Txt>
      {/* Above the cards: while it stands, its "Réessayer" is the only way to send again. */}
      <Problems stopped={props.stopped} refusal={props.refusal} id="proposal-withdraw" />
      <Card>
        <Txt variant="strong">{props.product}</Txt>
      </Card>
      <StatusCard icon="warning" title={tp("proposals.withdraw.confirm")}>
        <Txt>{tp("proposals.withdraw.body")}</Txt>
      </StatusCard>
      <Offline offline={props.offline} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  grow: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
