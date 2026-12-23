// B07 · Trouve-moi ça, the second of its two pages and what follows (spec §4, §28; ai §7.2, §7.3;
// T8, T14, T17, T54, T65; docs/plans/simple-publish.md; ADR-067):
// - Aperçu boutique, "Vérifie ta recherche": what shops will read (T14); the zones and « Ajouter une
//   zone »; how many branches in them registered a matching product, naming none (ai §7.3; T73); the
//   budget apart, "Visible uniquement par toi" (T8; ux §06); the expiry; "Publier ma recherche".
// - Zones, "Où chercher ?", opened from there: Mes zones ticked and fixed (the request is published to
//   them), then the city's others, each added to this request only (T17), and « Valider ».
// - Aucune boutique: none eligible, nothing published or sent (ai §7.2): change the terms, add a
//   zone, or keep the draft.
// - Coordonnées détectées: the description that seems to hold contact details, before it goes
//   (spec §4, T14): "Modifier ma description" or "Publier tel quel".
// - Recherche publiée, and Envoi en double when the answer came to a retry of the same key (T54):
//   one request, opened by "Voir ma recherche". The request's short reference (FQ48) heads its line.
// The count being read or stopped, and a publish that stopped, are said on "Vérifie ta recherche".
// The flow (src/requests/PublishFlow.tsx) holds every piece of state; these screens only draw it.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { Zone } from "../api/intents.ts";
import {
  budgetOf,
  countText,
  quantityOf,
  shownOf,
  type ComposeProduct,
  type SchemaAttribute,
  type ShownValue,
  type Terms,
} from "../requests/terms.ts";
import { brandLine, checkRows, productLine, valueText } from "../requests/termWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { entryOf } from "./Compose.tsx";
import { tooManyTitle } from "./failures.ts";
import { ProductLines } from "./Find.tsx";
import { ZoneBoxes, type Place } from "./Places.tsx";

/** The count as it stands: being read, read, or stopped (`zoneClosed`: a zone added closed since). */
export type Count =
  | { kind: "loading" }
  | { kind: "read"; eligible: number }
  | { kind: "offline" }
  | { kind: "failed" }
  | { kind: "zoneClosed" }
  | { kind: "rateLimited"; wait: number | null };

/** How many branches the request can reach now (ai §7.3), naming none (T73): those that registered a
 * matching product, never a stock or a price confirmed. */
const reachText = (count: number) =>
  count === 1 ? tb("publish.reachOne") : tb("publish.reach", { count: countText(count) });

/** The count: one line once read. Being read, a line of its own; stopped, a notice, a rate limit's
 * `wait` being the seconds still left, counted down by the flow. A zone closed since it was added
 * names the way to take it off (`onZones`). */
function CountLine({ count, onRetry, onZones }: { count: Count; onRetry: () => void; onZones: () => void }) {
  if (count.kind === "loading")
    return (
      <Txt variant="sub" accessibilityLiveRegion="polite" testID="publish-counting">
        {tb("publish.counting")}
      </Txt>
    );
  if (count.kind === "zoneClosed")
    return (
      <FailurePanel
        tone="stopped"
        look="notice"
        icon="warning"
        title={tb("publish.countFailedTitle")}
        retry={{ label: tb("publish.toZones"), onPress: onZones, testID: "publish-count-to-zones" }}
        testID="publish-count-zone-closed"
      >
        {tb("publish.zoneClosed")}
      </FailurePanel>
    );
  if (count.kind === "rateLimited")
    return (
      <FailurePanel
        tone="wait"
        look="notice"
        icon="clock"
        title={tooManyTitle(count.wait)}
        testID="publish-count-limited"
      >
        {tb(count.wait === null ? "publish.countLimitedLater" : "publish.countLimited")}
      </FailurePanel>
    );
  if (count.kind === "offline" || count.kind === "failed")
    return (
      <FailurePanel
        tone="stopped"
        look="notice"
        icon={count.kind === "offline" ? "offline" : "warning"}
        title={count.kind === "offline" ? tb("publish.countOfflineTitle") : tb("publish.countFailedTitle")}
        retry={{ label: tb("publish.retry"), onPress: onRetry, testID: "publish-count-retry" }}
        testID="publish-count-stopped"
      >
        {count.kind === "offline" ? tb("publish.countOfflineBody") : tb("publish.countFailedBody")}
      </FailurePanel>
    );
  return (
    <View style={styles.inline} testID="publish-count">
      <Icon name="shop" color={color.forest} />
      <Txt variant="strong" tone="forest" style={styles.grow} accessibilityLiveRegion="polite">
        {reachText(count.eligible)}
      </Txt>
    </View>
  );
}

/** "Visible uniquement par toi": the budget for the quantity, which no shop reads (T8). */
export function PrivateBudget({
  budget,
  quantity,
  before,
  children,
}: {
  budget: number;
  quantity: number;
  /** The budget before an edit changed it, struck under « Avant » above the new one (handoff 4's
   * part 4 F25). */
  before?: number | undefined;
  /** What a screen adds about the value before « Ton budget reste privé. » (B05's tag and actions,
   * handoff 4's part 1 F03). */
  children?: ReactNode;
}) {
  return (
    <View style={styles.private} testID="private-budget">
      <View style={styles.inline}>
        <Icon name="lock" color={color.ink} />
        <Txt variant="strong" style={styles.grow}>
          {tb("publish.onlyYou")}
        </Txt>
      </View>
      {before !== undefined ? (
        <View accessible accessibilityLabel={`${tb("edit.before")}, ${formatAmount(before)}`}>
          <Txt variant="fine" tone="forest" style={styles.semibold}>
            {tb("edit.before")}
          </Txt>
          <Txt tone="secondary" style={[styles.semibold, styles.struck]} testID="private-budget-before">
            {formatAmount(before)}
          </Txt>
        </View>
      ) : null}
      <Txt variant="fine" tone="forest" style={styles.semibold}>
        {tb("publish.budget")}
      </Txt>
      <Txt variant="section" testID="private-budget-amount">
        {formatAmount(budget)}
      </Txt>
      <Txt variant="sub">
        {quantity === 1 ? tb("compose.budgetForOne") : tb("compose.budgetFor", { count: countText(quantity) })}
      </Txt>
      {children}
      <Txt variant="sub">{tb("compose.budgetPrivate")}</Txt>
    </View>
  );
}

/** The budget on the check page, apart from what shops read (T8): the amount, for how many, and who
 * sees it. */
function OwnBudget({ budget, quantity }: { budget: number; quantity: number }) {
  const amount = formatAmount(budget);
  return (
    <View style={styles.inline} testID="private-budget">
      <Icon name="lock" color={color.ink} />
      <View style={styles.grow}>
        <Txt variant="strong" testID="private-budget-amount">
          {quantity === 1
            ? tb("publish.yours", { amount })
            : tb("publish.yoursFor", { amount, count: countText(quantity) })}
        </Txt>
        <Txt variant="sub">{tb("publish.onlyYou")}</Txt>
      </View>
    </View>
  );
}

/** A dated line with its clock: "Expire le 9 décembre à 10 h", heard with the full date (T4). */
export function DateLine({ text, spoken, testID }: { text: string; spoken: string; testID?: string }) {
  return (
    <View style={styles.inline} accessible accessibilityLabel={spoken} testID={testID}>
      <Icon name="clock" color={color.ink} />
      <Txt variant="sub" style={[styles.grow, styles.semibold]}>
        {text}
      </Txt>
    </View>
  );
}

/** The zones with their pin, "Gounghin · Pissy · Patte d’Oie". */
export function ZonesLine({ names, testID }: { names: readonly string[]; testID?: string }) {
  return (
    <View style={styles.inline} testID={testID}>
      <Icon name="pin" color={color.forest} />
      <Txt variant="strong" tone="forest" style={[styles.grow, styles.semibold]}>
        {names.join(" · ")}
      </Txt>
    </View>
  );
}

/** Seven days from the server's time, as the server will fix it at publishing (spec §4; T1). */
export const EXPIRY_DAYS = 7;
const expiryFrom = (serverTime: string) => new Date(Date.parse(serverTime) + EXPIRY_DAYS * 24 * 60 * 60 * 1000);

/** A requirement as "Exigences" writes it: a feature by its name ("Wi-Fi"), a value with its
 * attribute's ("Résolution 4K"). */
const requiredText = (label: string, value: ShownValue) =>
  value.kind === "yes" ? label : `${label} ${valueText(value)}`;

/** "Smart TV · Wi-Fi obligatoires": what the product requires and what the buyer requires. */
export function requirementsLine(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  terms: Terms,
): string | null {
  const shown = shownOf(product, schema, terms);
  const items = [
    ...shown.features.map((one) => one.label),
    ...shown.required.map((one) => requiredText(one.label, one.value)),
  ];
  if (items.length === 0) return null;
  const joined = items.join(" · ");
  return items.length === 1
    ? tb("publish.requiredOne", { items: joined })
    : tb("publish.requiredMany", { items: joined });
}

/** What the zones' picker needs: the zones fixed, those added, and the city's others. */
export type ZoneChoiceProps = {
  /** Mes zones, or the request's own, ticked and fixed. */
  defaults: readonly Zone[];
  /** The zones added to this request only. */
  extra: readonly Zone[];
  /** The city's open zones not among the fixed; null while they're read, or once their read stopped. */
  others: readonly Place[] | null;
  othersStopped: boolean;
  onToggle: (zone: Zone) => void;
  search: string;
  onSearch: (text: string) => void;
  /** The fixed zones' title: "Tes zones par défaut" (B07), or "Zones de cette recherche" (B08). */
  defaultsTitle?: string | undefined;
};

/** The zones fixed, those added, then the city's others to tick, under « Rechercher une zone ». */
export function ZoneChoice(props: ZoneChoiceProps) {
  const shownOthers = props.others?.filter((zone) =>
    zone.name.toLowerCase().includes(props.search.trim().toLowerCase()),
  );
  return (
    <>
      <Card testID="publish-defaults">
        <Txt variant="section">{props.defaultsTitle ?? tb("publish.defaults")}</Txt>
        {props.defaults.map((zone) => (
          <CheckRow
            key={zone.id}
            label={zone.name}
            spoken={tb("publish.defaultSpoken", { zone: zone.name })}
            checked
            disabled
            onPress={() => undefined}
            testID={`publish-default-${zone.id}`}
          />
        ))}
      </Card>
      {props.extra.length > 0 ? (
        <Card testID="publish-extra">
          <Badge label={tb("publish.added")} />
          {props.extra.map((zone) => (
            <CheckRow
              key={zone.id}
              label={zone.name}
              checked
              onPress={() => {
                props.onToggle(zone);
              }}
              testID={`publish-extra-${zone.id}`}
            />
          ))}
          <Txt variant="sub">{props.extra.length === 1 ? tb("publish.addedNote") : tb("publish.addedNoteMany")}</Txt>
        </Card>
      ) : null}
      <View style={styles.stackWide} testID="publish-others">
        {props.others !== null && props.others.length === 0 ? (
          <Txt variant="sub">{tb("publish.addNone")}</Txt>
        ) : (
          <ZoneBoxes
            zones={props.others}
            shown={shownOthers ?? []}
            selected={props.extra.map((zone) => zone.id)}
            onToggle={(zoneId) => {
              const zone = props.others?.find((one) => one.id === zoneId);
              if (zone) props.onToggle(zone);
            }}
            search={props.search}
            onSearch={props.onSearch}
            stopped={props.othersStopped}
            id="publish"
            listInCard
          />
        )}
        {props.othersStopped ? <Txt variant="sub">{tb("publish.addFailed")}</Txt> : null}
      </View>
    </>
  );
}

/** B07 · Zones: "Où chercher ?", opened from "Vérifie ta recherche" and back to it. Each zone ticked
 * is kept at once. */
export function ZonesForm({ onBack, ...choice }: ZoneChoiceProps & { onBack: () => void }) {
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("publish.backZones")}
      dock={<Button label={tb("publish.zonesDone")} onPress={onBack} testID="zones-done" />}
      testID="publish-zones"
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("publish.zonesTitle")}
      </Txt>
      <ZoneChoice {...choice} />
    </Screen>
  );
}

/** B07 · Aucune boutique: nothing is published or sent (ai §7.2; T65). */
export function NoneEligible({
  onBack,
  onEdit,
  onZones,
  onKeep,
}: {
  onBack: () => void;
  onEdit: () => void;
  onZones: () => void;
  onKeep: () => void;
}) {
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("publish.backPreview")}
      dock={<Button label={tb("publish.keepDraft")} onPress={onKeep} testID="publish-keep" />}
      testID="publish-none"
    >
      <StatusCard icon="search" title={tb("publish.noneTitle")} testID="publish-none-card">
        <Txt>{tb("publish.noneBody")}</Txt>
      </StatusCard>
      <Button kind="secondary" label={tb("publish.noneEdit")} onPress={onEdit} testID="publish-none-edit" />
      <Button kind="secondary" icon="plus" label={tb("publish.addOne")} onPress={onZones} testID="publish-add" />
    </Screen>
  );
}

/** Why the last press published nothing, or may not have: `lost`, sent and no answer came;
 * `rateLimited`, too many tries, with the server's wait (the seconds still left, counted down by the
 * flow), and `held` when a try with no answer before it is still held, so it may have published. */
export type PreviewStopped =
  | { kind: "offline" | "lost" | "failed" | "zoneClosed" | "photoLapsed" | "productMoved" }
  | { kind: "rateLimited"; wait: number | null; held: boolean };

export type PreviewProps = {
  onBack: () => void;
  product: ComposeProduct;
  schema: readonly SchemaAttribute[];
  terms: Terms;
  zones: readonly string[];
  count: Count;
  onRetryCount: () => void;
  /** The server's time of the count: the expiry is seven days from it. */
  serverTime: string | null;
  onEdit: () => void;
  /** B07's zones: « Ajouter une zone », or an added one that closed meanwhile to take off. */
  onZones: () => void;
  onPublish: () => void;
  busy: boolean;
  /** Why the last press didn't publish, when it didn't. */
  stopped?: PreviewStopped | null | undefined;
  onRetry: () => void;
};

/** A stop whose panel says « Réessayer »: the panel's button sends again, and the dock waits (handoff
 * 4's part 3, F22, F23). */
const retried = (stopped: PreviewStopped | null | undefined) =>
  stopped?.kind === "offline" || stopped?.kind === "lost" || stopped?.kind === "failed";

/** A try that may have published (its key still held): the page's own ways to change the request wait,
 * as F23 draws them, so its next press sends the same body under the same key. Going back to B06
 * keeps the draft, and a request changed there is a new one (T54). */
export const mayHavePublished = (stopped: PreviewStopped | null | undefined) =>
  stopped?.kind === "lost" || (stopped?.kind === "rateLimited" && stopped.held);

/** What shops will read of a request, as rows (F16's preview; part 4's edit review, F24): the
 * model's brand (unless `brand` is false, where the screen fixes it apart, part 4's F36), what the
 * product fixes, the requirements, the preferences, then the condition, quantity, warranty and
 * alternatives. `id` prefixes each row's test id. */
export function termsRows(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  terms: Terms,
  id = "preview",
  brand = true,
): { label: string; value: string; testID: string }[] {
  const shown = shownOf(product, schema, terms);
  const requirements = requirementsLine(product, schema, terms);
  const quantity = quantityOf(terms.quantity) ?? 1;
  return [
    ...(brand && product.kind === "variant" && product.brand
      ? [{ label: tb("publish.brand"), value: product.brand, testID: `${id}-brand` }]
      : []),
    ...shown.fixed.map((one) => ({ label: one.label, value: one.display, testID: `${id}-fixed-${one.key}` })),
    ...(requirements ? [{ label: tb("publish.requirements"), value: requirements, testID: `${id}-required` }] : []),
    ...shown.preferences.map((one) => ({
      label: tb("publish.preference", { label: one.label }),
      value: one.value ? valueText(one.value) : tb("publish.dontKnow"),
      testID: `${id}-preference-${one.key}`,
    })),
    { label: tb("publish.condition"), value: tb(`compose.conditions.${terms.condition}`), testID: `${id}-condition` },
    { label: tb("publish.quantity"), value: countText(quantity), testID: `${id}-quantity` },
    { label: tb("publish.warranty"), value: tb(`compose.warranties.${terms.warranty}`), testID: `${id}-warranty` },
    {
      label: tb("publish.alternatives"),
      value: terms.alternatives ? tb("publish.alternativesYes") : tb("publish.alternativesNo"),
      testID: `${id}-alternatives`,
    },
  ];
}

/** The private reference photo as shops will see it (F16): a dashed box, and who sees it. */
export function PhotoBox() {
  return (
    <>
      <View style={[styles.photoBox, styles.dashed]} accessible accessibilityLabel={tb("publish.photo")}>
        <Icon name="image" color={color.ink} size={24} />
        <Txt variant="sub">{tb("publish.photo")}</Txt>
      </View>
      <Txt variant="sub">{tb("publish.photoNote")}</Txt>
    </>
  );
}

/** B07 · Aperçu boutique: what shops will read, then the zones, the count, what only the buyer sees
 * and the expiry (T8, T14). Stopped, as handoff 4's part 3 draws it (F22 to F24): the notice above,
 * the dock held while the notice's « Réessayer » sends again or the server's wait runs, and
 * « Modifier ma recherche » a text button, held after a try with no answer. */
export function Preview(props: PreviewProps) {
  const { product, schema, terms } = props;
  const quantity = quantityOf(terms.quantity) ?? 1;
  const expiry = props.serverTime ? expiryFrom(props.serverTime) : null;
  const stopped = props.stopped;
  const waiting = stopped?.kind === "rateLimited" && (stopped.wait ?? 0) > 0;
  // Nothing is published before its count is read, « Réessayer » included; a try that may have
  // published sends the same request again whatever the count.
  const countable = props.count.kind === "read" && props.count.eligible > 0;
  const description = terms.description.trim();
  return (
    <Screen
      title={tb("find.title")}
      onBack={props.onBack}
      backLabel={tb("publish.backPreview")}
      dock={
        <Button
          label={tb("publish.publish")}
          onPress={props.onPublish}
          busy={props.busy}
          busyLabel={tb("publish.publishing")}
          disabled={!countable || retried(stopped) || waiting}
          testID="preview-publish"
        />
      }
      testID="preview"
    >
      <Txt variant="sub">{tb("publish.step2")}</Txt>
      <Txt variant="title" accessibilityRole="header">
        {tb("publish.previewTitle")}
      </Txt>
      {stopped?.kind === "rateLimited" ? (
        // Nothing to press here: "Publier ma recherche" sends again once the wait is over, and only
        // when pressed (F24).
        <FailurePanel
          tone="wait"
          look="notice"
          icon="clock"
          title={tooManyTitle(stopped.wait)}
          testID="preview-rateLimited"
        >
          {tb(stopped.held ? "publish.lostBody" : "publish.rateLimitedBody")}
        </FailurePanel>
      ) : stopped ? (
        stopped.kind === "offline" || stopped.kind === "lost" || stopped.kind === "failed" ? (
          <FailurePanel
            tone="stopped"
            look="notice"
            icon={stopped.kind === "failed" ? "warning" : stopped.kind === "lost" ? "clock" : "offline"}
            title={tb(`publish.${stopped.kind}Title`)}
            retry={
              countable || stopped.kind === "lost"
                ? { label: tb("publish.retry"), onPress: props.onRetry, testID: "preview-retry" }
                : undefined
            }
            testID={stopped.kind === "lost" ? "preview-lost" : "preview-stopped"}
          >
            {tb(`publish.${stopped.kind}Body`)}
          </FailurePanel>
        ) : (
          <FailurePanel
            tone="stopped"
            look="notice"
            icon="warning"
            title={tb("publish.failedTitle")}
            retry={
              stopped.kind === "zoneClosed"
                ? { label: tb("publish.toZones"), onPress: props.onZones, testID: "preview-to-zones" }
                : stopped.kind === "photoLapsed"
                  ? { label: tb("publish.edit"), onPress: props.onEdit, testID: "preview-to-photo" }
                  : undefined
            }
            testID={`preview-${stopped.kind}`}
          >
            {stopped.kind === "zoneClosed"
              ? tb("publish.zoneClosed")
              : stopped.kind === "photoLapsed"
                ? tb("publish.photoLapsed")
                : tb("publish.productMoved")}
          </FailurePanel>
        )
      ) : null}
      <Card testID="preview-shops">
        <Txt variant="strong" tone="forest" accessibilityRole="header">
          {tb("publish.shopsSee")}
        </Txt>
        <ProductLines entry={entryOf(product)} line={productLine(product)} />
        <Rows bare rows={checkRows(product, schema, terms)} />
        {description === "" ? null : (
          <View style={styles.ruled}>
            <Txt variant="sub">{tb("publish.description")}</Txt>
            <Txt testID="preview-description">{description}</Txt>
          </View>
        )}
        {terms.photoId ? (
          <View style={[styles.inline, styles.ruled]} testID="preview-photo">
            <Icon name="image" color={color.ink} />
            <View style={styles.grow}>
              <Txt>{tb("publish.photo")}</Txt>
              <Txt variant="sub">{tb("publish.photoNote")}</Txt>
            </View>
          </View>
        ) : null}
      </Card>
      <View>
        <ZonesLine names={props.zones} testID="preview-zones" />
        <Link
          label={tb("publish.addOne")}
          role="button"
          onPress={props.onZones}
          disabled={mayHavePublished(stopped)}
          testID="publish-add"
        />
      </View>
      <CountLine count={props.count} onRetry={props.onRetryCount} onZones={props.onZones} />
      <OwnBudget budget={budgetOf(terms.budget) ?? 0} quantity={quantity} />
      {expiry ? (
        <DateLine
          text={tb("publish.expires", { date: formatDateTime(expiry, { now: props.serverTime ?? expiry }) })}
          spoken={tb("publish.expires", { date: formatFullDateTime(expiry) })}
          testID="preview-expires"
        />
      ) : null}
      {stopped ? (
        <Button
          kind="text"
          label={tb("publish.edit")}
          onPress={props.onEdit}
          disabled={mayHavePublished(stopped)}
          testID="preview-edit"
        />
      ) : (
        <Link label={tb("publish.edit")} chevron onPress={props.onEdit} testID="preview-edit" />
      )}
    </Screen>
  );
}

/** B07 · Coordonnées détectées: the description as shops would read it, before it goes (T14). */
export function ContactWarning({
  onBack,
  description,
  onEdit,
  onPublish,
  held,
  busy,
}: {
  onBack: () => void;
  description: string;
  onEdit: () => void;
  onPublish: () => void;
  /** No count yet, or none eligible: nothing can go. */
  held: boolean;
  busy: boolean;
}) {
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("publish.backContact")}
      dock={
        <View style={styles.stack}>
          <Button label={tb("publish.contactEdit")} onPress={onEdit} testID="contact-edit" />
          <Button
            kind="text"
            label={tb("publish.contactPublish")}
            onPress={onPublish}
            busy={busy}
            busyLabel={tb("publish.publishing")}
            disabled={held}
            testID="contact-publish"
          />
        </View>
      }
      testID="contact"
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("publish.contactTitle")}
      </Txt>
      <StatusCard icon="warning" edge="warn" title={tb("publish.contactWarn")} testID="contact-warning">
        <Txt>{tb("publish.contactBody")}</Txt>
        <Txt variant="sub">{tb("publish.contactNote")}</Txt>
      </StatusCard>
      <Txt variant="strong">{tb("publish.contactText")}</Txt>
      <View style={styles.flagged} testID="contact-text">
        <Txt>{description}</Txt>
      </View>
    </Screen>
  );
}

/** F19 · Recherche publiée, or F18 · Envoi en double: the request as the server published it. */
export function Published({
  onBack,
  twice,
  reference,
  product,
  eligible,
  zones,
  createdAt,
  expiresAt,
  serverTime,
  onSee,
}: {
  onBack: () => void;
  /** The answer came to a retry of the same key: one request was made. */
  twice: boolean;
  /** The request's short reference, as the server drew it (FQ48). */
  reference: string;
  product: Pick<ComposeProduct, "kind" | "id" | "title" | "image"> & { brand?: string | undefined };
  eligible: number;
  zones: readonly string[];
  createdAt: string;
  expiresAt: string;
  serverTime: string;
  onSee: () => void;
}) {
  const now = { now: serverTime };
  // F19: « Recherche RCH7-K4TX · 2 décembre à 10 h »; F18: « … · publiée le 2 décembre à 10 h ».
  const lineOf = (date: string, said: string) =>
    tb(twice ? "publish.doubleReference" : "publish.reference", { reference: said, date });
  const published = lineOf(formatDateTime(createdAt, now), shownReference(reference));
  const publishedSpoken = lineOf(formatFullDateTime(createdAt), spokenReference(reference));
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("publish.backPublished")}
      dock={<Button label={tb("publish.see")} onPress={onSee} testID="published-see" />}
      testID="published"
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("publish.publishedTitle")}
      </Txt>
      {twice ? (
        <StatusCard icon="check" edge="confirmed" title={tb("publish.doubleTitle")} testID="published-double">
          <Txt>{tb("publish.doubleBody")}</Txt>
          <Txt variant="sub" accessibilityLabel={publishedSpoken} testID="published-line">
            {published}
          </Txt>
        </StatusCard>
      ) : (
        <StatusCard
          icon="check"
          edge="confirmed"
          title={eligible === 1 ? tb("publish.reachOne") : tb("publish.reach", { count: countText(eligible) })}
          testID="published-reach"
        >
          <Txt>{tb("publish.reachBody")}</Txt>
          <Txt variant="sub" accessibilityLabel={publishedSpoken} testID="published-line">
            {published}
          </Txt>
        </StatusCard>
      )}
      <Card>
        <ProductLines entry={entryOf(product)} line={brandLine(product)} />
      </Card>
      {twice ? (
        <Txt variant="sub" testID="published-recipients">
          {eligible === 1 ? tb("publish.recipientsOne") : tb("publish.recipients", { count: countText(eligible) })}
        </Txt>
      ) : (
        <ZonesLine names={zones} testID="published-zones" />
      )}
      <DateLine
        text={tb("publish.expires", { date: formatDateTime(expiresAt, now) })}
        spoken={tb("publish.expires", { date: formatFullDateTime(expiresAt) })}
        testID="published-expires"
      />
      {twice ? (
        <View style={[styles.done, styles.dashed]} accessible accessibilityLabel={tb("publish.published")}>
          <Txt variant="strong" tone="secondary">
            {tb("publish.published")}
          </Txt>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  stackWide: { gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  semibold: { fontFamily: "SourceSans3_600SemiBold" },
  struck: { textDecorationLine: "line-through" },
  ruled: { gap: 8, borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12 },
  private: {
    borderWidth: 1,
    borderColor: color.forest,
    borderRadius: radius.card,
    backgroundColor: color.surface,
    padding: 16,
    gap: 8,
  },
  photoBox: { minHeight: 160, alignItems: "center", justifyContent: "center", gap: 8, padding: 16 },
  dashed: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: hairline.card,
    borderRadius: radius.control,
    backgroundColor: color.cream,
  },
  flagged: {
    borderWidth: 2,
    borderColor: color.critical,
    borderRadius: radius.control,
    backgroundColor: color.surface,
    padding: 14,
  },
  done: { minHeight: 48, alignItems: "center", justifyContent: "center", padding: 12 },
});
