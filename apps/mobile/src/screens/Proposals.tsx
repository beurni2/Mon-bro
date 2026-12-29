// M07 · a missing product proposed from Mes produits, and its review (cat §6.1, §6.2; FQ54; ux §16:
// "propose a missing product. Track review."; docs/plans/stage-2-app-mes-produits.md, slice 3b), as
// handoff 3's part 2 draws it:
// - F12 · Produit proposé, as the founder chose it on 29 December 2026 (ADR-089;
//   docs/plans/stage-6-app-listing.md): the product's name with its model or size, its brand, its
//   category, Neuf or D'occasion, and a photo that only Mon Bro sees. Studio completes the rest. The page
//   says that Mon Bro will add the product to the shop: sending it is the consent (cat §6.2).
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

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Card, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { AttachAction, PhotoProblem, type PhotoCardProps } from "./Attachments.tsx";
import { CardHead, EvidencePhoto, type PhotoView } from "./Products.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** F12's fields, as typed. No condition is chosen for the shop. */
export type ProposalFields = {
  category: string | null;
  product: string;
  brand: string;
  condition: "new" | "used" | null;
};

/** A field's error by its name. */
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
 * labelled box (the photo itself never shown again, kept by id alone), "Joindre…" and, built from
 * components, "Prendre une photo". F12 (`alone`) has no box until there's a photo: the camera first, then
 * the gallery, and who sees it. */
function EvidenceField({
  photo,
  locked,
  alone,
  testID,
}: {
  photo: Omit<PhotoCardProps, "testID" | "of">;
  locked?: boolean | undefined;
  alone?: boolean | undefined;
  testID: string;
}) {
  const disabled = photo.disabled === true || Boolean(locked);
  const title = tp("attach.evidenceTitle");
  return (
    <View style={styles.stack} testID={testID}>
      {alone && photo.state === "none" ? null : <EvidencePhoto />}
      {alone && photo.state === "none" ? (
        <>
          <Button
            kind="secondary"
            icon="image"
            label={tp("attach.camera")}
            onPress={photo.onCamera}
            disabled={disabled}
            testID={`${testID}-camera`}
          />
          <AttachAction
            label={tp("attach.evidenceAdd")}
            onPress={photo.onGallery}
            disabled={disabled}
            testID={`${testID}-gallery`}
          />
          <Txt variant="sub" testID={`${testID}-line`}>
            {tp("attach.evidenceNone")}
          </Txt>
        </>
      ) : photo.state === "none" ? (
        <>
          <Button
            kind="secondary"
            icon="image"
            label={tp("attach.evidenceJoin")}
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

export type ProposalFormProps = {
  header: ReactNode;
  /** The catalog's categories, as F12 names them ("Vêtements · Polos"); null while they're read. */
  categories: readonly { id: string; name: string }[] | null;
  fields: ProposalFields;
  onField: <K extends keyof ProposalFields>(field: K, value: ProposalFields[K]) => void;
  errors: ProposalErrors;
  /** Whether the categories are open. */
  open: boolean;
  onOpen: (open: boolean) => void;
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

/** F12 · Produit proposé. */
export function ProposalForm(props: ProposalFormProps) {
  const { fields, errors, onField } = props;
  const held = Boolean(props.busy) || Boolean(props.locked);
  const text = (field: "product" | "brand") => ({
    value: fields[field],
    onChange: (value: string) => {
      onField(field, value);
    },
    error: errors[field],
    focusOnError: errors[field] !== undefined && (field === "product" || errors.product === undefined),
    editable: !held,
    testID: `propose-${field}`,
  });
  return (
    <Screen
      testID="propose"
      tabbed
      header={props.header}
      dock={
        <Dock>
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
      <Txt variant="title">{tp("proposals.title")}</Txt>
      <Txt testID="propose-then">{tp("proposals.then")}</Txt>
      <TextField
        label={tp("proposals.name")}
        hint={tp("proposals.nameHint")}
        maxLength={80}
        autoCapitalize="sentences"
        {...text("product")}
      />
      <TextField label={tp("proposals.brand")} maxLength={60} {...text("brand")} />
      <View style={styles.stack}>
        {props.categories ? (
          <Picker
            label={tp("proposals.category")}
            value={fields.category ?? ""}
            options={[
              ...(fields.category === null ? [{ value: "", label: tp("proposals.categoryNone") }] : []),
              ...props.categories.map((one) => ({ value: one.id, label: one.name })),
            ]}
            open={props.open}
            onOpen={() => {
              props.onOpen(!props.open);
            }}
            onChoose={(value) => {
              if (value !== "") onField("category", value);
              props.onOpen(false);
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
      <View style={styles.stack}>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={tp("proposals.condition")}>
          {(["new", "used"] as const).map((condition) => (
            <Chip
              key={condition}
              role="radio"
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
        {errors.condition ? (
          <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="propose-condition-error">
            {errors.condition}
          </Txt>
        ) : null}
      </View>
      {props.photo ? <EvidenceField photo={props.photo} locked={props.locked} alone testID="propose-photo" /> : null}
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
};

function ProposalCard({ product, place }: { product: ProposalCardView; place?: string | undefined }) {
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
        <CardHead card={{ id: "proposal", title, line, named, photo }} />
      )}
      {product.rows.length > 0 ? <Rows bare rows={product.rows} /> : null}
      {place ? <Txt variant="sub">{place}</Txt> : null}
    </Card>
  );
}

export type ProposalSentProps = {
  header: ReactNode;
  /** Its branch, when it isn't the one the header names. */
  place?: string | undefined;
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
        <Dock>
          <Button label={tp("proposals.sent.see")} onPress={props.onSee} testID="proposal-see" />
        </Dock>
      }
    >
      <Txt variant="title">{tp("proposals.sent.title")}</Txt>
      <Txt>{tp("proposals.sent.body")}</Txt>
      <AtLine words={(when) => tp("proposals.sent.at", { when })} at={props.sentAt} />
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
          <Dock>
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
      <Txt variant="title">{tp("proposals.asked.title")}</Txt>
      <Txt variant="sub">{props.product}</Txt>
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
          {props.photo ? <EvidenceField photo={props.photo} locked={props.locked} testID="proposal-photo" /> : null}
        </>
      ) : null}
      <Notice>{tp("proposals.asked.kept")}</Notice>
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
  /** Its branch, when it isn't the one the header names. */
  place?: string | undefined;
  testID: string;
  title: string;
  /** Where it stands and what it means for the shop, unless the title and the reason say it all. */
  status?: { icon: IconName; title: string; lines: readonly string[] } | undefined;
  /** When it was sent, and when Studio decided. */
  sentAt: When;
  decidedAt?: When | undefined;
  product: ProposalCardView;
  /** Studio's reason, with a refusal only. */
  reason?: string | undefined;
  exchanges: readonly ExchangeView[];
  /** The page's last line while it waits: what its approval will do. */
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
          <Dock>
            <Button label={action.label} onPress={action.onPress} testID={action.testID} />
          </Dock>
        ) : onWithdraw ? (
          <Dock>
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
      <Txt variant="title">{props.title}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="proposal" /> : null}
      <Said text={props.said} />
      {props.status ? (
        <StatusCard icon={props.status.icon} title={props.status.title} testID="proposal-status">
          {props.status.lines.map((line) => (
            <Txt key={line}>{line}</Txt>
          ))}
        </StatusCard>
      ) : null}
      <View style={styles.stack}>
        <AtRow words={(when) => tp("proposals.sent.at", { when })} at={props.sentAt} testID="proposal-sent-at" />
        {props.decidedAt ? (
          <AtRow
            words={(when) => tp("proposals.view.decidedAt", { when })}
            at={props.decidedAt}
            testID="proposal-decided-at"
          />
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
        <Dock>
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
