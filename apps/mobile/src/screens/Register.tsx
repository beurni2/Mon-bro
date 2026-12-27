// M01 · Inscription, from handoff 1's F21 to F23 (spec §18; ux §16) and handoff 4's part 6 (F01 to
// F03), under Espace Pro's header and, for its two steps, without the tab bar, as F21 and F22 draw
// them (F01 and F02 draw one under step 2: the step stays as F22, one form until it's left); the
// "Retour Android" line under each frame is the handoff's annotation, not part of the screen.
// - F21 · Entreprise (step 1 of 2): the business's name, its number (the shared phone field, +226)
//   and the categories it sells, "Continuer vers la boutique" and "Enregistrer le dossier".
// - F22 · Première boutique (step 2 of 2): the city and the zone (src/screens/Places.tsx's picker,
//   one zone: spec §2), the address, the hours ("Lundi–samedi · 8 h–18 h", FQ29: the editor under
//   the field is built from the components, one period for the days chosen), the façade's photo
//   card (src/screens/Attachments.tsx: the gallery or the camera, "Remplacer", "Retirer"), a card
//   for each document the last submission said is missing, the notice, "Soumettre le dossier" and
//   "Enregistrer et continuer plus tard". When the branch already exists ("Compléter mon dossier",
//   or a save that went through before the photo did), its city and zone are shown as kept, in the
//   fields' place but not fields (F01, F02): a branch keeps its zone (the contract's BranchChange). The documents come under « Documents demandés » (F02).
// - F23 · Dossier incomplet: the application saved, the time it was saved in branch time (T4), its
//   rows with "Enregistrée", "Ajoutée", "À ajouter" or "À renseigner" (a document row only when the
//   server asked for it), and "Compléter mon dossier" while something the form can add is missing;
//   what no form of the app can change yet says so.
// A failure no field is at fault for shows B02's panel (handoff 2's F02) above the dock with what was
// kept and "Réessayer"; offline, the actions are disabled with the reason beside them (T52).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { useRef, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { Day, Period } from "../api/pro.ts";
import { tp } from "../copy/index.ts";
import { dayWord, hoursLine, WEEK } from "../pro/words.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { PhoneField } from "../ui/PhoneField.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import {
  DocumentCard,
  PhotoCard,
  type DocumentCardProps,
  type DocumentKind,
  type PhotoCardProps,
} from "./Attachments.tsx";
import { CityPicker, type City, type PickerWords, type Place } from "./Places.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";

export type { City, Place };

/** What stopped a save or a read, with the way to try again; `nothingKept` when no saisie is on the
 * screen yet (a list couldn't be read). */
export type Stopped = { kind: "offline" | "unavailable"; retry: () => void; nothingKept?: boolean };

type Shared = {
  header: ReactNode;
  stopped?: Stopped | null | undefined;
  /** A refusal no field holds, said in words. */
  refusal?: string | undefined;
  offline?: boolean | undefined;
};

function Step({ step, title }: { step: 1 | 2; title: string }) {
  return (
    <View style={styles.heading}>
      <Txt variant="fine">{tp("register.step", { step })}</Txt>
      <Txt variant="title">{title}</Txt>
    </View>
  );
}

/** A refusal in words, and B02's panel with "Réessayer" when a save or a send stopped. */
export function Problems({ stopped, refusal, id = "register" }: Pick<Shared, "stopped" | "refusal"> & { id?: string }) {
  const title = stopped
    ? tp(stopped.kind === "offline" ? "stopped.offlineTitle" : "stopped.unavailableTitle")
    : undefined;
  const body = stopped
    ? stopped.nothingKept
      ? tp(stopped.kind === "offline" ? "stopped.offlineBody" : "stopped.unavailableBody")
      : tp(stopped.kind === "offline" ? "stopped.keptOffline" : "stopped.keptUnavailable")
    : undefined;
  useAnnounce(stopped?.kind ?? null, title && body ? `${title}. ${body}` : undefined);
  useAnnounce(refusal ?? null, refusal);
  return (
    <>
      {refusal ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID={`${id}-refusal`}>
          {refusal}
        </Txt>
      ) : null}
      {stopped && title ? (
        <FailurePanel
          tone="stopped"
          look="outlined"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={title}
          retry={{ label: tp("stopped.retry"), onPress: stopped.retry, testID: `${id}-retry` }}
          testID={`${id}-stopped`}
        >
          {body}
        </FailurePanel>
      ) : null}
    </>
  );
}

export function Offline({ offline }: { offline?: boolean | undefined }) {
  return offline ? <Txt variant="sub">{tp("stopped.offlineReason")}</Txt> : null;
}

export type BusinessStepProps = Shared & {
  name: string;
  onName: (name: string) => void;
  nameError?: string | undefined;
  phone: string;
  onPhone: (digits: string) => void;
  phoneError?: string | undefined;
  /** The catalog's categories; null while they're read. */
  categories: readonly Place[] | null;
  chosen: readonly string[];
  onCategory: (id: string) => void;
  categoriesError?: string | undefined;
  onContinue: () => void;
  onSave: () => void;
  busy?: boolean | undefined;
};

export type CategoriesProps = {
  /** The catalog's categories; null while they're read. */
  categories: readonly Place[] | null;
  chosen: readonly string[];
  onCategory: (id: string) => void;
  error?: string | undefined;
};

/** The categories a business sells (F21), as chips: M01's first step, and M02 when Studio asks for
 * them again. `waiting`: no failure is said for the list, so it's still being read. */
export function Categories(props: CategoriesProps & { waiting: boolean; disabled?: boolean; id: string }) {
  const { categories, chosen, onCategory, error, waiting, disabled, id } = props;
  return (
    <>
      <Txt variant="section">{tp("register.categories")}</Txt>
      {categories === null ? (
        waiting ? (
          <Txt variant="sub">{tp("loading")}</Txt>
        ) : null
      ) : (
        <View style={styles.chips} accessibilityLabel={tp("register.categories")}>
          {categories.map((one) => (
            <Chip
              key={one.id}
              label={one.name}
              checked={chosen.includes(one.id)}
              disabled={disabled}
              onPress={() => {
                onCategory(one.id);
              }}
              testID={`${id}-category-${one.id}`}
            />
          ))}
        </View>
      )}
      {error ? (
        <Txt variant="sub" tone="critical" testID={`${id}-categories-error`}>
          {error}
        </Txt>
      ) : null}
    </>
  );
}

/** F21 · Entreprise. */
export function BusinessStep(props: BusinessStepProps) {
  const { name, onName, nameError, phone, onPhone, phoneError, categories, chosen, onCategory, categoriesError } =
    props;
  // The first invalid field takes the focus and is said (ux §03); the categories, which aren't a
  // field, are said only when they're the first.
  const categoriesFirst = categoriesError && !nameError && !phoneError ? categoriesError : undefined;
  useAnnounce(categoriesFirst ?? null, categoriesFirst);
  return (
    <Screen
      testID="register-business"
      header={props.header}
      dock={
        <>
          <Offline offline={props.offline} />
          <Button
            label={tp("register.continue")}
            onPress={props.onContinue}
            busy={Boolean(props.busy)}
            busyLabel={tp("register.busy")}
            testID="register-continue"
          />
          <Button
            kind="text"
            label={tp("register.saveBusiness")}
            onPress={props.onSave}
            disabled={Boolean(props.busy)}
            testID="register-save-business"
          />
        </>
      }
    >
      <Step step={1} title={tp("register.businessTitle")} />
      <TextField
        label={tp("register.name")}
        value={name}
        onChange={onName}
        error={nameError}
        maxLength={80}
        autoComplete="organization"
        textContentType="organizationName"
        testID="register-name"
      />
      <PhoneField
        label={tp("register.phone")}
        country={tp("register.country")}
        countryLabel={tp("register.countryLabel")}
        value={phone}
        onChange={onPhone}
        error={phoneError}
        focusOnError={!nameError}
        testID="register-phone"
      />
      <Categories
        categories={categories}
        chosen={chosen}
        onCategory={onCategory}
        error={categoriesError}
        waiting={!props.stopped}
        id="register"
      />
      <Txt variant="sub">{tp("register.canSave")}</Txt>
      <Problems stopped={props.stopped} refusal={props.refusal} />
    </Screen>
  );
}

export type HoursEditor = {
  open: boolean;
  onOpen: () => void;
  days: readonly Day[];
  onDay: (day: Day) => void;
  opens: string;
  onOpens: (text: string) => void;
  closes: string;
  onCloses: (text: string) => void;
  daysError?: string | undefined;
  opensError?: string | undefined;
  closesError?: string | undefined;
  onDone: () => void;
  onClear: () => void;
};

/** The hours' field, and under it, once opened, the days and one period (built from the components:
 * sheet 08's chips and sheet 10a's fields). */
function Hours({ hours, editor, busy }: { hours: readonly Period[]; editor: HoursEditor; busy: boolean }) {
  const line = hoursLine(hours);
  const field = useRef<ComponentRef<typeof Pressable>>(null);
  useFocusOnClose(editor.open, field);
  return (
    <View style={styles.stack}>
      <Txt variant="strong">{tp("register.hours")}</Txt>
      <Pressable
        ref={field}
        onPress={busy ? undefined : editor.onOpen}
        accessibilityRole="button"
        accessibilityLabel={tp("register.hoursField", { hours: line ?? tp("register.hoursNone") })}
        accessibilityState={{ expanded: editor.open, disabled: busy }}
        testID="register-hours"
        style={({ pressed }) => [styles.field, pressed && styles.pressed]}
      >
        <Txt tone={line ? "ink" : "secondary"} style={styles.grow}>
          {line ?? tp("register.hoursNone")}
        </Txt>
      </Pressable>
      {editor.open ? (
        <Card testID="register-hours-editor">
          <Txt variant="strong">{tp("register.days")}</Txt>
          <View style={styles.chips}>
            {WEEK.map((day) => (
              <Chip
                key={day}
                label={dayWord(day)}
                checked={editor.days.includes(day)}
                onPress={() => {
                  editor.onDay(day);
                }}
                testID={`register-day-${day}`}
              />
            ))}
          </View>
          {editor.daysError ? (
            <Txt variant="sub" tone="critical">
              {editor.daysError}
            </Txt>
          ) : null}
          <TextField
            label={tp("register.opens")}
            value={editor.opens}
            onChange={editor.onOpens}
            hint={tp("register.timeHint")}
            error={editor.opensError}
            maxLength={8}
            testID="register-opens"
          />
          <TextField
            label={tp("register.closes")}
            value={editor.closes}
            onChange={editor.onCloses}
            hint={tp("register.timeHint")}
            error={editor.closesError}
            maxLength={8}
            returnKeyType="done"
            onSubmit={editor.onDone}
            testID="register-closes"
          />
          <Button
            kind="secondary"
            label={tp("register.hoursDone")}
            onPress={editor.onDone}
            testID="register-hours-done"
          />
          {hours.length > 0 ? (
            <Button
              kind="text"
              label={tp("register.hoursClear")}
              onPress={editor.onClear}
              testID="register-hours-clear"
            />
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

const cityWords = (): PickerWords => ({
  label: tp("register.city"),
  field: (city) => tp("register.cityField", { city }),
  none: tp("register.cityNone"),
  loading: tp("loading"),
  inactive: "",
});
export const zoneWords = (): PickerWords => ({
  label: tp("register.zone"),
  field: (zone) => tp("register.zoneField", { zone }),
  none: tp("register.zoneNone"),
  loading: tp("loading"),
  inactive: "",
});

/** The branch's city and zone once it exists (F01, F02): each under its label with its pin, where
 * step 2 chose it, read as "Ville, Ouagadougou" and changing nothing. */
function KeptPlace({ city, zone }: { city: string; zone: string }) {
  const places = [
    { label: tp("register.city"), name: city, spoken: tp("register.cityField", { city }) },
    { label: tp("register.zone"), name: zone, spoken: tp("register.zoneField", { zone }) },
  ];
  return (
    <View style={styles.places} testID="register-place-kept">
      {places.map((place) => (
        <View key={place.label} style={styles.stack} accessible accessibilityLabel={place.spoken}>
          <Txt variant="strong">{place.label}</Txt>
          <View style={[styles.field, styles.place]}>
            <Icon name="pin" color={color.ink} />
            <Txt style={styles.grow}>{place.name}</Txt>
          </View>
        </View>
      ))}
      <Txt variant="sub">{tp("register.placeKept")}</Txt>
    </View>
  );
}

export type BranchStepProps = Shared & {
  /** The branch exists: its city and zone are kept, shown, not chosen. */
  kept?: { city: string; zone: string } | null | undefined;
  /** The active cities; null while they're read. */
  cities: readonly City[] | null;
  city: City | null;
  citiesOpen: boolean;
  onCities: () => void;
  onCity: (city: City) => void;
  cityError?: string | undefined;
  /** The city's open zones; null while they're read, or before a city is chosen. */
  zones: readonly Place[] | null;
  zone: Place | null;
  zonesOpen: boolean;
  onZones: () => void;
  onZone: (zone: Place) => void;
  zoneError?: string | undefined;
  /** No city is open on Mon Bro, or the city chosen has no open zone. */
  noPlace?: "city" | "zone" | null | undefined;
  address: string;
  onAddress: (text: string) => void;
  addressError?: string | undefined;
  hours: readonly Period[];
  editor: HoursEditor;
  hoursError?: string | undefined;
  /** The façade's photo card (its actions are held while a save runs, and offline). */
  photo: Omit<PhotoCardProps, "testID" | "disabled">;
  /** A card for each document the last submission said is missing. */
  documents?: readonly Omit<DocumentCardProps, "testID" | "disabled">[] | undefined;
  busy: "submit" | "save" | null;
  onSubmit: () => void;
  onSaveLater: () => void;
  /** A further branch of a business that has one (M20, slice 7a): F22's form under Boutique's tab
   * bar, titled "Ajouter une boutique", with one action, "Ajouter la boutique", and nothing of the
   * application (built from F22, new copy). */
  further?: boolean | undefined;
  /** A further branch's name ("Nom commercial", as F40), first in its form. */
  name?: string | undefined;
  onName?: ((text: string) => void) | undefined;
  nameError?: string | undefined;
};

/** F22 · Première boutique. */
export function BranchStep(props: BranchStepProps) {
  const busy = props.busy !== null;
  const inactive = busy || Boolean(props.offline);
  useAnnounce(props.cityError ?? props.zoneError ?? null, props.cityError ?? props.zoneError);
  return (
    <Screen
      testID="register-branch"
      header={props.header}
      tabbed={Boolean(props.further)}
      dock={
        props.further ? (
          <>
            <Offline offline={props.offline} />
            <Button
              label={tp("storefront.addBranchSave")}
              onPress={props.onSaveLater}
              busy={props.busy === "save"}
              busyLabel={tp("register.busy")}
              disabled={inactive && props.busy !== "save"}
              testID="register-add-branch"
            />
          </>
        ) : (
          <Dock>
            <Offline offline={props.offline} />
            <Button
              label={tp("register.submit")}
              onPress={props.onSubmit}
              busy={props.busy === "submit"}
              busyLabel={tp("register.busy")}
              disabled={inactive && props.busy !== "submit"}
              testID="register-submit"
            />
            <Button
              kind="text"
              label={tp("register.saveLater")}
              onPress={props.onSaveLater}
              busy={props.busy === "save"}
              busyLabel={tp("register.busy")}
              disabled={inactive && props.busy !== "save"}
              testID="register-save-later"
            />
          </Dock>
        )
      }
    >
      {props.further ? (
        <>
          <Txt variant="title">{tp("storefront.addBranch")}</Txt>
          <TextField
            label={tp("storefront.name")}
            value={props.name ?? ""}
            onChange={(text) => {
              props.onName?.(text);
            }}
            error={props.nameError}
            maxLength={80}
            autoCapitalize="sentences"
            editable={!busy}
            testID="register-branch-name"
          />
        </>
      ) : (
        <Step step={2} title={tp("register.branchTitle")} />
      )}
      {props.kept ? (
        <KeptPlace {...props.kept} />
      ) : props.noPlace === "city" ? (
        <Notice>{tp("register.noCity")}</Notice>
      ) : (
        <>
          <CityPicker
            cities={props.cities}
            city={props.city}
            open={props.citiesOpen}
            onOpen={props.onCities}
            onCity={props.onCity}
            error={props.cityError}
            busy={busy}
            id="register"
            words={cityWords()}
          />
          {props.city ? (
            props.noPlace === "zone" ? (
              <Notice>{tp("register.noZone")}</Notice>
            ) : (
              <CityPicker
                cities={props.zones ? props.zones.map((zone) => ({ ...zone, active: true })) : null}
                city={props.zone ? { ...props.zone, active: true } : null}
                open={props.zonesOpen}
                onOpen={props.onZones}
                onCity={props.onZone}
                error={props.zoneError}
                busy={busy}
                id="register"
                kind="zone"
                words={zoneWords()}
              />
            )
          ) : null}
        </>
      )}
      <TextField
        label={tp("register.address")}
        value={props.address}
        onChange={props.onAddress}
        error={props.addressError}
        focusOnError={!props.nameError && !props.cityError && !props.zoneError}
        maxLength={200}
        autoComplete="street-address"
        textContentType="fullStreetAddress"
        editable={!busy}
        testID="register-address"
      />
      <Hours hours={props.hours} editor={props.editor} busy={busy} />
      {props.hoursError ? (
        <Txt variant="sub" tone="critical">
          {props.hoursError}
        </Txt>
      ) : null}
      <PhotoCard {...props.photo} disabled={inactive} testID="register-photo" />
      {props.documents?.length ? (
        <Txt variant="section">{tp(props.documents.length > 1 ? "attach.documentsTitle" : "attach.documentTitle")}</Txt>
      ) : null}
      {props.documents?.map((document) => (
        <DocumentCard
          key={document.kind}
          {...document}
          disabled={inactive}
          testID={`register-document-${document.kind}`}
        />
      ))}
      {props.further ? null : <Notice>{tp("register.pieces")}</Notice>}
      <Problems stopped={props.stopped} refusal={props.refusal} />
    </Screen>
  );
}

/** A row's state on F23. */
export type FileRow = "saved" | "added" | "toAdd" | "toFill";

export type FileProps = {
  header: ReactNode;
  /** When the application was saved (the merchant's `created_at`), and the server's now. */
  savedAt: string;
  now: string;
  business: string;
  zone: string;
  address: FileRow;
  photo: FileRow;
  /** The documents the server asked for, each "À ajouter". */
  documents?: readonly DocumentKind[] | undefined;
  /** The hours' line, or null when none is given ("À renseigner"). */
  hours: string | null;
  /** "Compléter mon dossier", while something this form can fill is missing. */
  onComplete?: (() => void) | undefined;
  /** "Soumettre le dossier", once the address and hours are given and no answer says what's still
   * missing (the last try didn't reach the server, or none was made). */
  onSubmit?: (() => void) | undefined;
  submitting?: boolean | undefined;
  /** What's shown couldn't be read again: the time of its last answer (T52). */
  stale?: ProStale | null | undefined;
  /** Something is missing that no form of the app can change yet: said honestly. */
  later?: boolean | undefined;
  /** The submission didn't reach the server. */
  notSent?: boolean | undefined;
  onBack: () => void;
  /** The way back's words: "Revenir à Moi" after M01, "Revenir à Boutique" from M02. */
  backLabel?: string | undefined;
  tabbed?: boolean | undefined;
  /** Read only (M02's "Voir mon dossier"): its own title, no status card. */
  view?: boolean | undefined;
};

/** F23 · Dossier incomplet, and the application as M02's "Voir mon dossier" shows it. */
export function File(props: FileProps) {
  const savedAt = new Date(props.savedAt);
  const rows = [
    { label: tp("file.business"), value: props.business },
    { label: tp("file.branch"), value: props.zone },
    { label: tp("file.address"), value: tp(`file.${props.address}`), testID: "file-address" },
    { label: tp("file.photo"), value: tp(`file.${props.photo}`), testID: "file-photo" },
    {
      label: tp("file.hours"),
      value: props.hours ?? tp("file.toFill"),
      long: props.hours ? ("value" as const) : undefined,
      testID: "file-hours",
    },
    ...(props.documents ?? []).map((kind) => ({
      label: tp(`attach.kind.${kind}`),
      value: tp("file.toAdd"),
      long: "label" as const,
      testID: `file-${kind}`,
    })),
  ];
  return (
    <Screen
      testID={props.view ? "file-view" : "file"}
      header={props.header}
      tabbed={Boolean(props.tabbed)}
      dock={
        <Dock>
          {props.onComplete ? (
            <Button label={tp("file.complete")} onPress={props.onComplete} testID="file-complete" />
          ) : props.onSubmit ? (
            <Button
              label={tp("register.submit")}
              onPress={props.onSubmit}
              busy={Boolean(props.submitting)}
              busyLabel={tp("register.busy")}
              testID="file-submit"
            />
          ) : null}
          <Button
            kind={props.onComplete || props.onSubmit ? "text" : "primary"}
            label={props.backLabel ?? tp("file.backToMe")}
            onPress={props.onBack}
            testID="file-back"
          />
        </Dock>
      }
    >
      {props.stale ? <ProStalePanel stale={props.stale} id="file" /> : null}
      <Txt variant="title">{props.view ? tp("file.viewTitle") : tp("file.title")}</Txt>
      {props.view ? null : (
        <StatusCard icon="document" title={tp("file.status")} testID="file-status">
          <Txt>{tp("file.body")}</Txt>
          <Txt variant="sub" accessibilityLabel={formatFullDateTime(savedAt)}>
            {formatDateTime(savedAt, { now: props.now })}
          </Txt>
        </StatusCard>
      )}
      <Rows rows={rows} testID="file-rows" />
      {props.notSent ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="file-not-sent">
          {tp("file.notSent")}
        </Txt>
      ) : null}
      {props.view ? null : <Txt variant="sub">{tp("file.after")}</Txt>}
      {props.later ? <Notice>{tp("file.later")}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 4 },
  stack: { gap: 8 },
  places: { gap: 8 },
  place: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  // F22's "Horaires" field: the city picker's box, the words at its start (handoff 1's `.field`).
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
  },
  pressed: { opacity: 0.7 },
});
