// M20 · Fiche de la boutique, in Espace Pro's Boutique tab (ux §17: "Edit profile, hours, address and
// branch details. Preview public display."; docs/plans/stage-1-app-pro-storefront.md), from handoff 1's
// frames:
// - F40 · Fiche: "Nom commercial", "Ville et zone" (kept: a branch keeps its zone), "Adresse physique",
//   "Modifier les horaires", "Aperçu public", "Enregistrer la fiche". F40's "Téléphone de la boutique"
//   is left out: the contract has no branch number, and the business number is never public.
// - F41 · Horaires: a card for each run of days with the same hours ("Lundi à samedi"), "Ouverture",
//   "Fermeture", "Fermé", "Ajouter un créneau", F41's notice, "Enregistrer les horaires";
//   "Régler chaque jour" splits a card (built from components, new copy).
// - F42 · Aperçu public: the server's public projection only (T9), F42's badge while unpublished, the
//   standing, the address and hours, the categories, "Aucun Plan d’offre actif", "Revenir à la fiche".
// - Photo et présentation: the photo a shop is known by, what it says of itself, written and recorded
//   (docs/plans/stage-6-app-shop-presentation.md), from the product's page the founder approved on 29 December 2026.
// Handoff 4's part 6 (F47, F48) says why a save is held above it, and draws the ways to the hours, the preview and back as text buttons.
// Offline, what was read shows with the time of its last answer and the saves are held (T52).
import { useRef, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { Standing } from "../api/storefront.ts";
import { daysTitle, type Group, type HoursErrors, type Slot } from "../pro/hours.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Notice, StatusCard, useStacked } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { useBroughtUp } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { ShopFace } from "../ui/ShopFace.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { PhotoProblem, type AttachError } from "./Attachments.tsx";
import { OwnDetails, type OwnDetailsView } from "./OwnDetails.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";
import { Said, type ShopSaysView } from "./ShopSays.tsx";

type Saving = {
  header: ReactNode;
  /** What's shown couldn't be read again: the time of its last answer and "Réessayer" (T52). */
  stale?: ProStale | null | undefined;
  busy?: boolean | undefined;
  /** A save that stopped, with "Réessayer". */
  stopped?: Stopped | null | undefined;
  /** A refusal no field holds, said in words. */
  refusal?: string | undefined;
  /** Offline: the save held, the reason beside it. */
  offline?: boolean | undefined;
};

export type FicheProps = Saving & {
  name: string;
  onName: (text: string) => void;
  nameError?: string | undefined;
  city: string;
  zone: string;
  address: string;
  onAddress: (text: string) => void;
  addressError?: string | undefined;
  onHours: () => void;
  onPresentation: () => void;
  /** « Photo et présentation » was left before its save was known to be done. */
  unsure?: boolean | undefined;
  onPreview: () => void;
  onSave: () => void;
};

/** F40 · Fiche. */
export function StorefrontFiche(props: FicheProps) {
  const unsure = tp("storefront.presentation.unsure");
  useAnnounce(props.unsure ? unsure : null, unsure);
  const held = Boolean(props.busy) || Boolean(props.offline);
  return (
    <Screen
      testID="fiche"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Offline offline={props.offline} />
          <Button
            label={tp("storefront.saveFiche")}
            onPress={props.onSave}
            busy={Boolean(props.busy)}
            busyLabel={tp("storefront.savingFiche")}
            disabled={held}
            testID="fiche-save"
          />
        </Dock>
      }
    >
      {props.stale ? <ProStalePanel stale={props.stale} id="fiche" /> : null}
      <Txt variant="title">{tp("storefront.ficheTitle")}</Txt>
      <TextField
        label={tp("storefront.name")}
        value={props.name}
        onChange={props.onName}
        error={props.nameError}
        maxLength={80}
        editable={!props.busy}
        testID="fiche-name"
      />
      <View style={styles.stack}>
        <Txt variant="strong">{tp("storefront.place")}</Txt>
        <View
          accessible
          accessibilityLabel={tp("storefront.placeSpoken", { city: props.city, zone: props.zone })}
          testID="fiche-place"
          style={styles.field}
        >
          <Icon name="pin" color={color.forest} />
          <Txt style={styles.grow}>{tp("storefront.placeValue", { city: props.city, zone: props.zone })}</Txt>
        </View>
      </View>
      <TextField
        label={tp("storefront.address")}
        value={props.address}
        onChange={props.onAddress}
        error={props.addressError}
        focusOnError={!props.nameError}
        maxLength={200}
        autoCapitalize="sentences"
        editable={!props.busy}
        testID="fiche-address"
      />
      <Button kind="text" label={tp("storefront.toHours")} onPress={props.onHours} testID="fiche-hours" />
      <Button
        kind="text"
        label={tp("storefront.toPresentation")}
        onPress={props.onPresentation}
        testID="fiche-presentation"
      />
      {props.unsure ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="fiche-unsure">
          {unsure}
        </Txt>
      ) : null}
      <Button kind="text" label={tp("storefront.toPreview")} onPress={props.onPreview} testID="fiche-preview" />
      <Problems stopped={props.stopped} refusal={props.refusal} id="fiche" />
    </Screen>
  );
}

export type PresentationProps = Saving & {
  /** The shop, for the letter in its photo's place. */
  name: string;
  /** What buyers know it by: the photo chosen here, else the one it has. */
  photo: {
    /** Its address, once it's known. */
    shown: string | null;
    had: boolean;
    chosen: boolean;
    error: AttachError | null;
    /** The save it stopped, which brings what's wrong with it into view; null when it stopped none. */
    stopped: number | null;
    onGallery: () => void;
    onCamera: () => void;
    onRemove: () => void;
  };
  details: OwnDetailsView;
  /** The count of the page's saves, said with what each one refuses. */
  attempt: number;
  onSave: () => void;
};

/** M20 / Photo et présentation: what makes a shop known at a glance, all optional, saved by one button
 * (docs/plans/stage-6-app-shop-presentation.md). */
export function StorefrontPresentation(props: PresentationProps) {
  const { photo } = props;
  const stacked = useStacked();
  const busy = Boolean(props.busy);
  // While it records, nothing opens over the page: that would end the message.
  const held = busy || props.details.voice.recording !== null;
  return (
    <Screen
      testID="presentation"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Offline offline={props.offline} />
          <Button
            label={tp("storefront.presentation.save")}
            onPress={props.onSave}
            busy={busy}
            busyLabel={tp("storefront.presentation.saving")}
            disabled={held || Boolean(props.offline)}
            testID="presentation-save"
          />
        </Dock>
      }
    >
      {props.stale ? <ProStalePanel stale={props.stale} id="presentation" /> : null}
      <Txt variant="title">{tp("storefront.presentation.title")}</Txt>
      <View style={stacked ? styles.stack : styles.known}>
        <ShopFace name={props.name} photo={photo.shown} size={88} own />
        <View style={stacked ? undefined : styles.grow}>
          <Txt variant="strong">{tp("storefront.presentation.photo")}</Txt>
          <Txt variant="sub">
            {tp("storefront.presentation.photoHint")}
            <Room />
          </Txt>
        </View>
      </View>
      <View style={styles.links}>
        <Link
          role="button"
          label={tp(photo.had ? "storefront.presentation.change" : "storefront.presentation.choose")}
          onPress={photo.onGallery}
          disabled={held}
          testID="presentation-photo-choose"
        />
        <Link
          role="button"
          label={tp("attach.camera")}
          onPress={photo.onCamera}
          disabled={held}
          testID="presentation-photo-camera"
        />
        {photo.chosen ? (
          <Link
            role="button"
            label={tp("attach.remove")}
            accessibilityLabel={tp("attach.actionOn", {
              action: tp("attach.remove"),
              what: tp("storefront.presentation.photo"),
            })}
            onPress={photo.onRemove}
            disabled={held}
            testID="presentation-photo-remove"
          />
        ) : null}
      </View>
      <PhotoStopped error={photo.error} stopped={photo.stopped} />
      <OwnDetails
        {...props.details}
        busy={busy}
        attempt={props.attempt}
        focusOnError
        words={{ label: tp("storefront.presentation.label"), hint: tp("storefront.presentation.hint") }}
      />
      <Problems stopped={props.stopped} refusal={props.refusal} id="presentation" />
    </Screen>
  );
}

/** What's wrong with the photo, brought into view and said again by the save it stops. */
function PhotoStopped({ error, stopped }: { error: AttachError | null; stopped: number | null }) {
  const block = useRef<ComponentRef<typeof View>>(null);
  useBroughtUp(stopped, block);
  if (!error) return null;
  return (
    <View ref={block} collapsable={false}>
      <PhotoProblem error={error} attempt={stopped ?? 0} testID="presentation-photo" />
    </View>
  );
}

export type HoursProps = Saving & {
  groups: readonly Group[];
  errors: HoursErrors;
  /** The branch and its zone, for F41's notice. */
  branch: string;
  zone: string;
  onSlot: (group: number, slot: number, field: keyof Slot, text: string) => void;
  onClosed: (group: number) => void;
  onAddSlot: (group: number) => void;
  onRemoveSlot: (group: number) => void;
  onSplit: (group: number) => void;
  onSave: () => void;
};

/** One run of days: its periods or "Fermé", and what changes it. */
function DaysCard({ group, at, props, first }: { group: Group; at: number; props: HoursProps; first: string | null }) {
  const days = daysTitle(group.days);
  const held = Boolean(props.busy);
  const key = (slot: number, field: keyof Slot) => `${String(at)}.${String(slot)}.${field}`;
  const error = (slot: number, field: keyof Slot) => props.errors[key(slot, field)];
  return (
    <Card testID={`hours-group-${String(at)}`}>
      <Txt variant="section">{days}</Txt>
      {group.closed
        ? null
        : group.slots.map((slot, index) => (
            <View key={index} style={styles.stack}>
              {index > 0 ? <Txt variant="strong">{tp("storefront.secondSlot")}</Txt> : null}
              <TextField
                label={tp("storefront.opens")}
                spoken={tp("storefront.slotSpoken", {
                  field:
                    index > 0 ? `${tp("storefront.secondSlot")}, ${tp("storefront.opens")}` : tp("storefront.opens"),
                  days,
                })}
                value={slot.opens}
                onChange={(text) => {
                  props.onSlot(at, index, "opens", text);
                }}
                error={error(index, "opens")}
                focusOnError={key(index, "opens") === first}
                autoCapitalize="none"
                maxLength={8}
                editable={!held}
                testID={`hours-${String(at)}-${String(index)}-opens`}
              />
              <TextField
                label={tp("storefront.closes")}
                spoken={tp("storefront.slotSpoken", {
                  field:
                    index > 0 ? `${tp("storefront.secondSlot")}, ${tp("storefront.closes")}` : tp("storefront.closes"),
                  days,
                })}
                value={slot.closes}
                onChange={(text) => {
                  props.onSlot(at, index, "closes", text);
                }}
                error={error(index, "closes")}
                focusOnError={key(index, "closes") === first}
                autoCapitalize="none"
                maxLength={8}
                editable={!held}
                testID={`hours-${String(at)}-${String(index)}-closes`}
              />
            </View>
          ))}
      <CheckRow
        label={tp("storefront.closed")}
        spoken={tp("storefront.closedOn", { days })}
        checked={group.closed}
        disabled={held}
        onPress={() => {
          props.onClosed(at);
        }}
        testID={`hours-${String(at)}-closed`}
      />
      {!group.closed && group.slots.length < 2 ? (
        <Link
          label={tp("storefront.addSlot")}
          accessibilityLabel={tp("storefront.addSlotOn", { days })}
          role="button"
          disabled={held}
          onPress={() => {
            props.onAddSlot(at);
          }}
          testID={`hours-${String(at)}-add`}
        />
      ) : null}
      {!group.closed && group.slots.length > 1 ? (
        <Link
          label={tp("storefront.removeSlot")}
          accessibilityLabel={tp("storefront.removeSlotOn", { days })}
          role="button"
          disabled={held}
          onPress={() => {
            props.onRemoveSlot(at);
          }}
          testID={`hours-${String(at)}-remove`}
        />
      ) : null}
      {group.days.length > 1 ? (
        <Link
          label={tp("storefront.split")}
          accessibilityLabel={tp("storefront.splitOn", { days })}
          role="button"
          disabled={held}
          onPress={() => {
            props.onSplit(at);
          }}
          testID={`hours-${String(at)}-split`}
        />
      ) : null}
    </Card>
  );
}

/** The first field refused, in the cards' order (ux §03: the first invalid field focused and announced). */
function firstError(groups: readonly Group[], errors: HoursProps["errors"]): string | null {
  for (const [at, group] of groups.entries())
    for (const index of group.slots.keys())
      for (const field of ["opens", "closes"] as const) {
        const key = `${String(at)}.${String(index)}.${field}`;
        if (errors[key]) return key;
      }
  return null;
}

/** F41 · Horaires. */
export function StorefrontHours(props: HoursProps) {
  const first = firstError(props.groups, props.errors);
  return (
    <Screen
      testID="hours"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Offline offline={props.offline} />
          <Button
            label={tp("storefront.saveHours")}
            onPress={props.onSave}
            busy={Boolean(props.busy)}
            busyLabel={tp("storefront.savingHours")}
            disabled={Boolean(props.busy) || Boolean(props.offline)}
            testID="hours-save"
          />
        </Dock>
      }
    >
      {props.stale ? <ProStalePanel stale={props.stale} id="hours" /> : null}
      <Txt variant="title">{tp("storefront.hoursTitle")}</Txt>
      {props.groups.map((group, at) => (
        <DaysCard key={group.days.join("-")} group={group} at={at} props={props} first={first} />
      ))}
      <Notice>{tp("storefront.hoursNotice", { branch: props.branch, zone: props.zone })}</Notice>
      <Problems stopped={props.stopped} refusal={props.refusal} id="hours" />
    </Screen>
  );
}

export type PreviewProps = {
  header: ReactNode;
  stale?: ProStale | null | undefined;
  published: boolean;
  name: string;
  /** The shop's first photo, or none: its name's letter then. */
  photo?: string | null | undefined;
  /** What it tells of itself. */
  says?: Omit<ShopSaysView, "report" | "photos"> | null | undefined;
  zone: string;
  city: string;
  standing: Standing;
  address: string;
  landmark?: string | undefined;
  /** One line for each run of days ("Lundi–samedi · 8 h–18 h", "Dimanche · fermé"); empty when no
   * hours are given. */
  hours: readonly string[];
  /** The categories by name, in the projection's order; empty while they're read. */
  categories: readonly string[];
  onBack: () => void;
};

/** F42 · Aperçu public. */
export function StorefrontPreview(props: PreviewProps) {
  return (
    <Screen testID="preview" tabbed header={props.header}>
      {props.stale ? <ProStalePanel stale={props.stale} id="preview" /> : null}
      <Badge
        label={tp(props.published ? "storefront.previewBadgePublished" : "storefront.previewBadge")}
        testID="preview-badge"
      />
      <View style={styles.known}>
        <ShopFace name={props.name} photo={props.photo ?? null} size={56} own />
        <Txt variant="title" style={styles.grow} testID="preview-name">
          {props.name}
        </Txt>
      </View>
      <View style={styles.place} accessible testID="preview-place">
        <Icon name="pin" color={color.forest} />
        <Txt tone="forest" variant="strong" style={styles.grow}>
          {tp("storefront.previewPlace", { zone: props.zone, city: props.city })}
        </Txt>
      </View>
      {/* Before publication, no standing is claimed: the shop isn't verified yet, or was refused
          (T47; FQ42). */}
      <StatusCard
        icon="shop"
        title={tp(props.published ? `storefront.standing.${props.standing}.title` : "storefront.unpublished.title")}
        testID="preview-standing"
      >
        <Txt>{tp(props.published ? `storefront.standing.${props.standing}.line` : "storefront.unpublished.line")}</Txt>
      </StatusCard>
      <Card testID="preview-details">
        <Txt variant="section">{tp("storefront.addressTitle")}</Txt>
        <Txt testID="preview-address">{props.address}</Txt>
        {props.landmark ? <Txt variant="sub">{props.landmark}</Txt> : null}
        <Txt variant="section">{tp("storefront.hoursShort")}</Txt>
        {props.hours.length === 0 ? <Txt variant="sub">{tp("storefront.hoursNone")}</Txt> : null}
        {props.hours.map((line, index) => (
          <Txt key={line} variant={index === 0 ? "body" : "sub"} testID={`preview-hours-${String(index)}`}>
            {line}
          </Txt>
        ))}
      </Card>
      {props.says ? <Said {...props.says} quoted testID="preview-says" /> : null}
      {props.categories.length > 0 ? (
        <Txt variant="section" testID="preview-categories">
          {props.categories.join(" · ")}
        </Txt>
      ) : null}
      <Button kind="text" label={tp("storefront.backToFiche")} onPress={props.onBack} testID="preview-back" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  place: { flexDirection: "row", alignItems: "center", gap: 8 },
  known: { flexDirection: "row", alignItems: "center", gap: 14 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 24 },
  // F40's "Ville et zone": a field's box, the pin before the words, read only.
  field: {
    minHeight: touch,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});
