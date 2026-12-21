// B07 · Trouve-moi ça, where to look and what shops will read (spec §4, §28; ai §7.2, §7.3; T8, T14,
// T17, T54, T65; docs/plans/stage-2-app-requests.md, part 4c), as handoff 3's part 1 draws it:
// - F13 · Zones par défaut: "Où chercher ?", Mes zones ticked and fixed (the request is published to
//   them), "Ajouter des zones à cette recherche", what stays in Mes zones, and the count of branches
//   in these zones that registered a matching product (ai §7.3; T73), "Voir l’aperçu boutique".
// - F14 · Zones ajoutées: "Pour cette recherche", each zone added to this request only (T17).
// - F16 · Aucune boutique: none eligible, "Aucun produit correspondant n’a encore été trouvé dans tes
//   zones.", nothing published or sent (ai §7.2): change the terms, add zones, or keep the draft.
// - F15 · Aperçu boutique, "Vérifie ta recherche": what shops will read, apart from "Visible
//   uniquement par toi" with the budget (T8, T14; ux §06); the count; the expiry; "Publier ma
//   recherche".
// - F17 · Coordonnées détectées: the description that seems to hold contact details, before it goes
//   (spec §4, T14): "Modifier ma description" or "Publier tel quel".
// - F19 · Recherche publiée, and F18 · Envoi en double when the answer came to a retry of the same
//   key (T54): one request, opened by "Voir ma recherche".
// Built from components: the city's other zones open to add, the count being read or stopped, and
// a publish that stopped. The flow (src/requests/PublishFlow.tsx) holds every piece of state; these
// screens only draw it. The request's short reference (FQ48) heads F19's and F18's line, as the
// frames draw « Recherche RCH-4827 », once the server has drawn it at publication.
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
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { ProductHead } from "./Compose.tsx";
import { tooManyTitle } from "./failures.ts";
import { ZoneBoxes, type Place } from "./Places.tsx";

/** The count as it stands: being read, read, or stopped (`zoneClosed`: a zone added closed since). */
export type Count =
  | { kind: "loading" }
  | { kind: "read"; eligible: number }
  | { kind: "offline" }
  | { kind: "failed" }
  | { kind: "zoneClosed" }
  | { kind: "rateLimited"; wait: number | null };

/** "Gounghin, Pissy et Patte d’Oie". */
export function zoneList(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")}${tb("publish.and")}${names.at(-1) ?? ""}`;
}

/** How many branches the request reaches (ai §7.3's words), naming none (T73). */
const reachText = (count: number) =>
  count === 1 ? tb("publish.countOne") : tb("publish.count", { count: countText(count) });

/** The count's card: its forest edge, what it says, and what shops will confirm. A zone closed
 * since it was added names the way to take it off (`onZones`, from the preview; on B07's zones the
 * buyer unticks it there). Being read, it's a line of its own (handoff 4's part 3, F19); stopped,
 * the notice those frames draw (F20, F21), a rate limit's `wait` being the seconds still left,
 * counted down by the flow. */
function CountCard({ count, onRetry, onZones }: { count: Count; onRetry: () => void; onZones?: () => void }) {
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
        retry={
          onZones ? { label: tb("publish.toZones"), onPress: onZones, testID: "publish-count-to-zones" } : undefined
        }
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
    <Card tone="neutral" style={styles.counted} testID="publish-count">
      <Txt variant="strong" tone="forest" accessibilityLiveRegion="polite">
        {reachText(count.eligible)}
      </Txt>
      <Txt variant="sub">{tb("publish.countNote")}</Txt>
    </Card>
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

/** The product's head in its card, as B06 draws it. */
function ProductCard({ product }: { product: ComposeProduct }) {
  return (
    <Card testID="publish-product">
      <ProductHead product={product} badgeInHead />
    </Card>
  );
}

export const valueText = (value: ShownValue): string => {
  switch (value.kind) {
    case "choice":
      return value.label;
    case "yes":
      return tb("publish.yes");
    case "no":
      return tb("publish.no");
    case "number": {
      const plain = value.unit ? `${value.value}\u00a0${value.unit}` : value.value;
      return value.comparison === "at_least"
        ? tb("publish.atLeast", { value: plain })
        : value.comparison === "at_most"
          ? tb("publish.atMost", { value: plain })
          : plain;
    }
  }
};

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

/** "Tes critères actuels" (F16): what the product fixes and requires, the condition and quantity,
 * the buyer's requirements as chips, and the zones. */
function Criteria({
  product,
  schema,
  terms,
  zones,
}: {
  product: ComposeProduct;
  schema: readonly SchemaAttribute[];
  terms: Terms;
  zones: readonly string[];
}) {
  const shown = shownOf(product, schema, terms);
  const line = [
    ...shown.fixed.map((one) => one.display),
    ...shown.features.map((one) => one.label),
    tb(`compose.conditions.${terms.condition}`),
    tb("mine.quantityLine", { count: countText(quantityOf(terms.quantity) ?? 1) }),
  ].join(" · ");
  return (
    <Card testID="publish-criteria">
      <Txt variant="section">{tb("publish.noneCriteria")}</Txt>
      <Txt>{line}</Txt>
      {shown.required.length > 0 ? (
        <View style={styles.chips}>
          {shown.required.map((one) => (
            <Badge
              key={one.key}
              label={tb("publish.requiredOne", { items: requiredText(one.label, one.value) })}
              testID={`publish-criteria-${one.key}`}
            />
          ))}
        </View>
      ) : null}
      <ZonesLine names={zones} />
    </Card>
  );
}

export type ZonesFormProps = {
  onBack: () => void;
  city: string | null;
  /** Mes zones, ticked and fixed. */
  defaults: readonly Zone[];
  /** The zones added to this request only. */
  extra: readonly Zone[];
  /** The city's open zones not in Mes zones; null while they're read, or once their read stopped. */
  others: readonly Place[] | null;
  othersStopped: boolean;
  adding: boolean;
  onAdding: () => void;
  onToggle: (zone: Zone) => void;
  search: string;
  onSearch: (text: string) => void;
  count: Count;
  onRetry: () => void;
  onNext: () => void;
};

/** What the zones' picker needs: the zones fixed, those added, and the city's others. */
export type ZoneChoiceProps = Pick<
  ZonesFormProps,
  "defaults" | "extra" | "others" | "othersStopped" | "adding" | "onAdding" | "onToggle" | "search" | "onSearch"
> & {
  withDefaults: boolean;
  /** The fixed zones' title: "Tes zones par défaut" (B07), or "Zones de cette recherche" (part 4e). */
  defaultsTitle?: string | undefined;
  /** Always open, with no button to open or close it (part 4e's own screen for adding zones). */
  open?: boolean | undefined;
};

/** The zones and their picker: shared by F13, F14 and F16, and by part 4e's zones added. */
export function ZoneChoice(props: ZoneChoiceProps) {
  const shownOthers = props.others?.filter((zone) =>
    zone.name.toLowerCase().includes(props.search.trim().toLowerCase()),
  );
  // The city's other zones to tick, under « Rechercher une zone »; their list in a card of its own
  // where part 4's F16 draws it (B08's zones to add), in B07's card otherwise.
  const others = (listInCard: boolean) => (
    <>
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
          labelled
          listInCard={listInCard}
        />
      )}
      {props.othersStopped ? <Txt variant="sub">{tb("publish.addFailed")}</Txt> : null}
    </>
  );
  return (
    <>
      {props.withDefaults ? (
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
      ) : null}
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
      {props.open ? null : (
        <Button kind="secondary" icon="plus" label={tb("publish.add")} onPress={props.onAdding} testID="publish-add" />
      )}
      {props.open ? (
        // Part 4's F16: « Rechercher une zone » under its label, then the city's other zones in a card.
        <View style={styles.stackWide} testID="publish-others">
          {others(true)}
        </View>
      ) : props.adding ? (
        <Card testID="publish-others">
          {others(false)}
          <Button kind="text" label={tb("publish.addClose")} onPress={props.onAdding} testID="publish-add-close" />
        </Card>
      ) : null}
    </>
  );
}

/** B07 · Étape 2 sur 3 (F13, F14), or F16 when no branch is eligible. */
export function ZonesForm(
  props: ZonesFormProps & {
    none?:
      | {
          product: ComposeProduct;
          schema: readonly SchemaAttribute[];
          terms: Terms;
          onEdit: () => void;
          onKeep: () => void;
        }
      | undefined;
  },
) {
  const names = [...props.defaults, ...props.extra].map((zone) => zone.name);
  if (props.none)
    return (
      <NoneEligible
        {...props.none}
        onBack={props.onBack}
        zones={names}
        choice={<ZoneChoice {...props} withDefaults={false} />}
      />
    );
  return (
    <Screen
      title={tb("find.title")}
      onBack={props.onBack}
      backLabel={tb("publish.backZones")}
      dock={
        <Button
          label={tb("publish.toPreview")}
          onPress={props.onNext}
          disabled={props.count.kind !== "read" || props.count.eligible === 0}
          testID="publish-to-preview"
        />
      }
      testID="publish-zones"
    >
      <Txt variant="sub">{tb("publish.step2")}</Txt>
      <Txt variant="title" accessibilityRole="header">
        {tb("publish.zonesTitle")}
      </Txt>
      <Txt variant="sub">
        {props.city ? tb("publish.zonesScope", { city: props.city }) : tb("publish.zonesScopeNoCity")}
      </Txt>
      <ZoneChoice {...props} withDefaults />
      <Notice>{tb("publish.kept", { zones: zoneList(props.defaults.map((zone) => zone.name)) })}</Notice>
      <CountCard count={props.count} onRetry={props.onRetry} />
    </Screen>
  );
}

/** F16 · Aucune boutique: nothing is published or sent (ai §7.2; T65). */
export function NoneEligible({
  onBack,
  product,
  schema,
  terms,
  zones,
  choice,
  onEdit,
  onKeep,
}: {
  onBack: () => void;
  product: ComposeProduct;
  schema: readonly SchemaAttribute[];
  terms: Terms;
  zones: readonly string[];
  /** "Ajouter des zones à cette recherche" and its picker. */
  choice: ReactNode;
  onEdit: () => void;
  onKeep: () => void;
}) {
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("publish.backZones")}
      dock={<Button label={tb("publish.keepDraft")} onPress={onKeep} testID="publish-keep" />}
      testID="publish-none"
    >
      <Txt variant="sub">{tb("publish.step2")}</Txt>
      <ProductCard product={product} />
      <Criteria product={product} schema={schema} terms={terms} zones={zones} />
      <StatusCard icon="search" title={tb("publish.noneTitle")} testID="publish-none-card">
        <Txt>{tb("publish.noneBody")}</Txt>
      </StatusCard>
      <Button kind="secondary" label={tb("publish.noneEdit")} onPress={onEdit} testID="publish-none-edit" />
      {choice}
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
  /** Back to B07's zones, when an added zone closed meanwhile. */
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

/** A try that may have published (its key still held): the preview's own way to change the request
 * waits, as F23 draws it, so its next press sends the same body under the same key. Going back to
 * B07's zones (F23's back note) keeps the draft, and a request changed there is a new one, as before
 * (T54). */
const mayHavePublished = (stopped: PreviewStopped | null | undefined) =>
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

/** F15 · Aperçu boutique: what shops will read, then what only the buyer sees (T8, T14). Stopped,
 * as handoff 4's part 3 draws it (F22 to F24): the notice above, the dock held while the notice's
 * « Réessayer » sends again or the server's wait runs, and « Modifier ma recherche » a text button,
 * held after a try with no answer. */
export function Preview(props: PreviewProps) {
  const { product, schema, terms } = props;
  const quantity = quantityOf(terms.quantity) ?? 1;
  const rows = termsRows(product, schema, terms);
  const expiry = props.serverTime ? expiryFrom(props.serverTime) : null;
  const stopped = props.stopped;
  const waiting = stopped?.kind === "rateLimited" && (stopped.wait ?? 0) > 0;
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
          disabled={props.count.kind !== "read" || props.count.eligible === 0 || retried(stopped) || waiting}
          testID="preview-publish"
        />
      }
      testID="preview"
    >
      <Txt variant="sub">{tb("publish.step3")}</Txt>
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
            retry={{ label: tb("publish.retry"), onPress: props.onRetry, testID: "preview-retry" }}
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
        <View>
          <Badge label={tb("publish.shopsSee")} />
        </View>
        <ProductHead product={product} badgeInHead />
        <Rows bare rows={rows} />
        <Txt variant="strong" style={styles.ruled}>
          {tb("publish.description")}
        </Txt>
        <Txt testID="preview-description">{terms.description.trim()}</Txt>
        {terms.photoId ? (
          <View style={styles.stack} testID="preview-photo">
            <Txt variant="section">{tb("publish.photo")}</Txt>
            <PhotoBox />
          </View>
        ) : null}
        <Txt variant="strong">{tb("publish.zones")}</Txt>
        <Txt testID="preview-zones">{props.zones.join(" · ")}</Txt>
      </Card>
      <PrivateBudget budget={budgetOf(terms.budget) ?? 0} quantity={quantity} />
      <CountCard count={props.count} onRetry={props.onRetryCount} onZones={props.onZones} />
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

/** F17 · Coordonnées détectées: the description as shops would read it, before it goes (T14). */
export function ContactWarning({
  onBack,
  description,
  budget,
  quantity,
  count,
  onRetryCount,
  serverTime,
  onEdit,
  onPublish,
  busy,
}: {
  onBack: () => void;
  description: string;
  budget: number;
  quantity: number;
  count: Count;
  onRetryCount: () => void;
  serverTime: string | null;
  onEdit: () => void;
  onPublish: () => void;
  busy: boolean;
}) {
  const expiry = serverTime ? expiryFrom(serverTime) : null;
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
            disabled={count.kind !== "read" || count.eligible === 0}
            testID="contact-publish"
          />
        </View>
      }
      testID="contact"
    >
      <Txt variant="sub">{tb("publish.step3")}</Txt>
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
      <PrivateBudget budget={budget} quantity={quantity} />
      <CountCard count={count} onRetry={onRetryCount} />
      {expiry ? (
        <DateLine
          text={tb("publish.expires", { date: formatDateTime(expiry, { now: serverTime ?? expiry }) })}
          spoken={tb("publish.expires", { date: formatFullDateTime(expiry) })}
        />
      ) : null}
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
        <ProductHead product={product} badgeInHead />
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  counted: { borderLeftColor: color.forest },
  ruled: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12 },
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
