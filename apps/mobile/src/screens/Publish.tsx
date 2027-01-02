// What a request to shops needs around its own page (src/screens/Listed.tsx; spec §4, §28; ai §7.2, §7.3; T8, T14, T17,
// T54, T65; ADR-097), first drawn for B07:
// - Zones, "Où chercher ?": Mes zones ticked and fixed, then the city's others, each added to this search only (T17), and
//   « Valider ».
// - Coordonnées détectées: the words that seem to hold contact details, before they go (spec §4, T14): change them, or
//   « Envoyer tel quel ».
// - Demande envoyée: how many shops, until when, and « Voir ma demande »; the same request when the answer came to a retry
//   of the same key (T54).
// - The count being read or stopped, and a press that sent nothing or may have, for the page that sends.
// The flows (src/requests/ListedFlow.tsx, PublishFlow.tsx) hold every piece of state; these screens only draw it.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { MOST_NAMED } from "../daily/dayWords.ts";
import { matches } from "../prefs/search.ts";
import { zonesLine } from "../prefs/words.ts";
import type { Zone } from "../api/intents.ts";
import {
  type AskedProduct,
  countText,
  quantityOf,
  shownOf,
  type ComposeProduct,
  type SchemaAttribute,
  type ShownValue,
  type Terms,
} from "../requests/terms.ts";
import { brandLine, valueText } from "../requests/termWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { entryOf } from "./Compose.tsx";
import { tooManyTitle, waitText } from "./failures.ts";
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

/** The count of the shops a request would reach (ai §7.3), while there's none to say: being read, a line of its own;
 * stopped, a notice, a rate limit's `wait` being the seconds still left, counted down by the flow. A zone closed since it
 * was added names the way to take it off (`onZones`). Once read, the page says it in its own words. */
export function CountStop({ count, onRetry, onZones }: { count: Count; onRetry: () => void; onZones: () => void }) {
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
  return null;
}

/** The budget and who sees it, wherever the buyer reads it: « Ton budget : 150 000 F CFA », for how many
 * when there's more than one, « Visible uniquement par toi » (T8; ADR-067). No shop reads any of it. */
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
  /** What a screen adds about the value (B05's tag and actions, handoff 4's part 1 F03). */
  children?: ReactNode;
}) {
  const amount = formatAmount(budget);
  return (
    <View style={styles.budget} testID="private-budget">
      <View style={styles.inline}>
        <Icon name="lock" color={color.ink} />
        <View style={styles.grow}>
          {before !== undefined ? (
            <View accessible accessibilityLabel={`${tb("edit.before")}, ${spokenAmount(before)}`}>
              <Txt variant="fine" tone="forest" style={styles.semibold}>
                {tb("edit.before")}
              </Txt>
              <Txt tone="secondary" style={[styles.semibold, styles.struck]} testID="private-budget-before">
                {formatAmount(before)}
              </Txt>
            </View>
          ) : null}
          <Txt variant="strong" testID="private-budget-amount">
            {quantity === 1
              ? tb("publish.yours", { amount })
              : tb("publish.yoursFor", { amount, count: countText(quantity) })}
          </Txt>
          <Txt variant="sub">{tb("publish.onlyYou")}</Txt>
        </View>
      </View>
      {children}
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
        {zonesLine(names)}
      </Txt>
    </View>
  );
}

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
  /** What the added ones are for, when it isn't a request: Le Prix du Jour's comparison (B11). */
  added?: { title: string; note: string } | undefined;
};

/** The zones fixed, those added, then the city's others to tick, under « Rechercher une zone ». */
export function ZoneChoice(props: ZoneChoiceProps) {
  const shownOthers = props.others?.filter((zone) => matches(zone.name, props.search));
  return (
    <>
      <Card testID="publish-defaults">
        <Txt variant="section">{props.defaultsTitle ?? tb("publish.defaults")}</Txt>
        {/* Fixed rows can't be used: past four, they're named in a line, the zones to add in reach under it (ADR-113). */}
        {props.defaults.length > MOST_NAMED ? (
          <Txt testID="publish-defaults-line">{zonesLine(props.defaults.map((zone) => zone.name))}</Txt>
        ) : (
          props.defaults.map((zone) => (
            <CheckRow
              key={zone.id}
              label={zone.name}
              spoken={tb("publish.defaultSpoken", { zone: zone.name })}
              checked
              disabled
              onPress={() => undefined}
              testID={`publish-default-${zone.id}`}
            />
          ))
        )}
      </Card>
      {props.extra.length > 0 ? (
        <Card testID="publish-extra">
          <Badge label={props.added?.title ?? tb("publish.added")} />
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
          <Txt variant="sub">
            {props.added?.note ?? tb(props.extra.length === 1 ? "publish.addedNote" : "publish.addedNoteMany")}
          </Txt>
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

/** B07 · Zones: "Où chercher ?", opened from "Vérifie ta recherche" and back to it, or from Le Prix du
 * Jour (`header`). Each zone ticked is kept at once. */
export function ZonesForm({
  onBack,
  header,
  ...choice
}: ZoneChoiceProps & { onBack: () => void; header?: { title: string; back: string } | undefined }) {
  return (
    <Screen
      title={header?.title ?? tb("find.title")}
      onBack={onBack}
      backLabel={header?.back ?? tb("publish.backZones")}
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

/** Why the last press published nothing, or may not have: `lost`, sent and no answer came;
 * `rateLimited`, too many tries, with the server's wait (the seconds still left, counted down by the
 * flow), and `held` when a try with no answer before it is still held, so it may have published. */
export type PublishStopped =
  | { kind: "offline" | "lost" | "failed" | "none" | "zoneClosed" | "photoLapsed" | "productMoved" | "openLimit" }
  /** As many as one sends in twenty-four hours (FQ173), with the server's wait until the next, in seconds. */
  | { kind: "dayLimit"; wait: number }
  | { kind: "rateLimited"; wait: number | null; held: boolean };

/** A try that may have published (its key still held): the page's own ways to change the request wait,
 * as F23 draws them, so its next press sends the same body under the same key. Going back to B06
 * keeps the draft, and a request changed there is a new one (T54). */
export const mayHavePublished = (stopped: PublishStopped | null | undefined) =>
  stopped?.kind === "lost" || (stopped?.kind === "rateLimited" && stopped.held);

/** A stop whose panel says « Réessayer »: the panel's button sends again, and the dock waits (handoff
 * 4's part 3, F22, F23). */
export const retried = (stopped: PublishStopped | null) =>
  stopped?.kind === "offline" || stopped?.kind === "lost" || stopped?.kind === "failed";

/** Why the last press sent nothing, or may have. */
export function PublishStop({
  stopped,
  onRetry,
  onZones,
  onPhoto,
  onSearches,
}: {
  stopped: PublishStopped;
  /** Null when there's nobody to send it to now. */
  onRetry: (() => void) | null;
  onZones: () => void;
  onPhoto: () => void;
  onSearches: () => void;
}) {
  // Nothing to press here: « Envoyer ma demande » sends again once the wait is over, and only when pressed (F24).
  if (stopped.kind === "rateLimited")
    return (
      <FailurePanel
        tone="wait"
        look="notice"
        icon="clock"
        title={tooManyTitle(stopped.wait)}
        testID="publish-rateLimited"
      >
        {tb(stopped.held ? "publish.lostBody" : "publish.rateLimitedBody")}
      </FailurePanel>
    );
  // Said in hours, since nothing counts them down here: « Envoyer ma demande » asks the server again.
  if (stopped.kind === "dayLimit")
    return (
      <FailurePanel
        tone="wait"
        look="notice"
        icon="clock"
        title={tb("publish.dayLimitTitle")}
        testID="publish-dayLimit"
      >
        {tb("publish.dayLimitBody", {
          time: stopped.wait < 3600 ? tb("publish.underAnHour") : waitText(stopped.wait),
        })}
      </FailurePanel>
    );
  if (stopped.kind === "openLimit")
    return (
      <FailurePanel
        tone="stopped"
        look="notice"
        icon="info"
        title={tb("publish.openLimitTitle")}
        retry={{ label: tb("publish.toSearches"), onPress: onSearches, plain: true, testID: "publish-to-searches" }}
        testID="publish-openLimit"
      >
        {tb("publish.openLimitBody")}
      </FailurePanel>
    );
  const { kind } = stopped;
  if (kind === "offline" || kind === "lost" || kind === "failed")
    return (
      <FailurePanel
        tone="stopped"
        look="notice"
        icon={kind === "failed" ? "warning" : kind === "lost" ? "clock" : "offline"}
        title={tb(`publish.${kind}Title`)}
        retry={onRetry ? { label: tb("publish.retry"), onPress: onRetry, testID: "publish-retry" } : undefined}
        testID={`publish-${kind}`}
      >
        {tb(`publish.${kind}Body`)}
      </FailurePanel>
    );
  return (
    <FailurePanel
      tone="stopped"
      look="notice"
      icon="warning"
      title={tb("publish.failedTitle")}
      retry={
        kind === "zoneClosed"
          ? { label: tb("publish.toZones"), onPress: onZones, testID: "publish-to-zones" }
          : kind === "photoLapsed"
            ? { label: tb("publish.toPhoto"), onPress: onPhoto, testID: "publish-to-photo" }
            : undefined
      }
      testID={`publish-${kind}`}
    >
      {tb(`publish.${kind}`)}
    </FailurePanel>
  );
}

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

/** Coordonnées détectées: the buyer's words as shops would read them, before they go (T14). */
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
            busyLabel={tb("listed.sending")}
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

/** Demande envoyée: to how many shops, until when they may answer, and what was sent. */
export function Published({
  onBack,
  twice,
  product,
  line,
  eligible,
  zones,
  expiresAt,
  serverTime,
  onSee,
}: {
  onBack: () => void;
  /** The answer came to a retry of the same key: one request was made. */
  twice: boolean;
  product: AskedProduct;
  /** « Neuf · 1 pièce ». */
  line: string;
  eligible: number;
  zones: readonly string[];
  expiresAt: string;
  serverTime: string;
  onSee: () => void;
}) {
  const { kind } = product;
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("publish.backPublished")}
      dock={<Button label={tb("publish.see")} onPress={onSee} testID="published-see" />}
      testID="published"
    >
      <StatusCard
        icon="check"
        edge="confirmed"
        title={eligible === 1 ? tb("publish.sentOne") : tb("publish.sent", { count: countText(eligible) })}
        testID="published-reach"
      >
        <Txt
          accessibilityLabel={tb("publish.answers", { date: formatFullDateTime(expiresAt) })}
          testID="published-expires"
        >
          {tb("publish.answers", { date: formatDateTime(expiresAt, { now: serverTime }) })}
        </Txt>
        {twice ? (
          <Txt variant="sub" testID="published-double">
            {tb("publish.once")}
          </Txt>
        ) : null}
      </StatusCard>
      <Card testID="published-product">
        {kind === "wanted" ? (
          <>
            <Txt variant="section">{product.title}</Txt>
            <Txt variant="sub">{line}</Txt>
          </>
        ) : (
          <ProductLines
            entry={entryOf({ ...product, kind })}
            line={[brandLine({ ...product, kind }), line].filter(Boolean).join(" · ")}
          />
        )}
        <ZonesLine names={zones} testID="published-zones" />
      </Card>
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
  budget: { gap: 8 },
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
