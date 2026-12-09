// B03 · Préférences, from handoff 1's F10 to F15: the first name and the city (step 1), the zones
// (step 2), the optional interests (step 3); the guest's choices restored in place of step 2
// (F13), and the inactive city (F14). Each under the top bar "Préférences" with its back chevron.
// The "Retour Android" line under each frame is the handoff's annotation, not part of the screen.
// The city's list opens under its field, one choice per city (sheet 08's single choice), an
// inactive city with "Localité non desservie" under its name: built from the components, for the
// next handoff. The steps are the route's (app/preferences.tsx); these only show them.
//
// A failure no field is at fault for (offline, the service down) shows B02's panel (handoff 2's
// F02) above the dock, with what was kept and "Réessayer", which repeats what failed. Offline, the
// step's button is disabled with the reason beside it (T52).
import { type ComponentRef, type ReactNode, useEffect, useRef } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { selectedLine, summaryLine } from "../prefs/words.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { CheckRow, Chip, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen, Spacer } from "../ui/Screen.tsx";
import { SearchField, TextField } from "../ui/TextField.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type Place = { id: string; name: string };
export type City = Place & { active: boolean };

/** What stopped a read or a save, with the way to try it again. */
export type Stopped = { kind: "offline" | "unavailable"; retry: () => void };

type Frame = {
  onBack: () => void;
  stopped?: Stopped | null | undefined;
  /** A refusal said in words: a zone or a category no longer offered, the profile changed elsewhere. */
  refusal?: string | undefined;
  /** Offline: the step's button is disabled, with the reason beside it. */
  offline?: boolean | undefined;
};

function Frame({
  onBack,
  stopped,
  refusal,
  dock,
  children,
  testID,
}: Frame & { dock: ReactNode; children: ReactNode; testID: string }) {
  const title = stopped ? tb(stopped.kind === "offline" ? "prefs.offlineTitle" : "prefs.unavailableTitle") : undefined;
  const body = stopped ? tb(stopped.kind === "offline" ? "prefs.offlineBody" : "prefs.unavailableBody") : undefined;
  useAnnounce(stopped?.kind ?? null, title && body ? `${title}. ${body}` : undefined);
  useAnnounce(refusal ?? null, refusal);
  return (
    <Screen title={tb("prefs.header")} onBack={onBack} backLabel={tb("prefs.back")} dock={dock} testID={testID}>
      {children}
      {refusal ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="prefs-refusal">
          {refusal}
        </Txt>
      ) : null}
      {stopped && title ? (
        <FailurePanel
          tone="stopped"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={title}
          retry={{ label: tb("prefs.retry"), onPress: stopped.retry, testID: "prefs-retry" }}
          testID="prefs-stopped"
        >
          {body}
        </FailurePanel>
      ) : null}
    </Screen>
  );
}

function Step({ step, title }: { step: 1 | 2 | 3; title: string }) {
  return (
    <View style={styles.heading}>
      <Txt variant="fine">{tb("prefs.step", { step })}</Txt>
      <Txt variant="title" accessibilityRole="header">
        {title}
      </Txt>
    </View>
  );
}

function Action({
  label,
  onPress,
  busy,
  offline,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean | undefined;
  offline?: boolean | undefined;
  /** Not yet: what the step needs is still being read, or couldn't be. */
  disabled?: boolean | undefined;
  testID: string;
}) {
  return (
    <>
      {offline ? <Txt variant="sub">{tb("prefs.offlineReason")}</Txt> : null}
      <Button
        label={label}
        onPress={onPress}
        busy={Boolean(busy)}
        busyLabel={tb("prefs.busy")}
        disabled={Boolean(offline) || Boolean(disabled)}
        testID={testID}
      />
    </>
  );
}

const Loading = () => <Txt variant="sub">{tb("prefs.loading")}</Txt>;

export type NameStepProps = Frame & {
  name: string;
  onName: (name: string) => void;
  nameError?: string | undefined;
  /** Every city, active first; null while they're being read. */
  cities: readonly City[] | null;
  city: City | null;
  citiesOpen: boolean;
  onCities: () => void;
  onCity: (city: City) => void;
  cityError?: string | undefined;
  busy: boolean;
  onContinue: () => void;
  /** "Continuer" held: the profile is still being read, or couldn't be. */
  waiting?: boolean | undefined;
};

/** F10 · Nom et ville. */
export function NameStep(props: NameStepProps) {
  const { name, onName, nameError, cities, city, citiesOpen, onCities, onCity, cityError, busy, onContinue, waiting } =
    props;
  useAnnounce(cityError ?? null, cityError);
  // The list closes once a city is chosen, or with Back: focus goes back to the field (T51).
  const field = useRef<ComponentRef<typeof Pressable>>(null);
  const wasOpen = useRef(citiesOpen);
  useEffect(() => {
    if (wasOpen.current && !citiesOpen && field.current)
      AccessibilityInfo.sendAccessibilityEvent(field.current, "focus");
    wasOpen.current = citiesOpen;
  }, [citiesOpen]);
  return (
    <Frame
      {...props}
      testID="prefs-name"
      dock={
        <Action
          label={tb("prefs.continue")}
          onPress={onContinue}
          busy={busy}
          offline={props.offline}
          disabled={waiting}
          testID="prefs-continue"
        />
      }
    >
      <Step step={1} title={tb("prefs.nameTitle")} />
      <TextField
        label={tb("prefs.nameLabel")}
        value={name}
        onChange={onName}
        error={nameError}
        maxLength={60}
        autoComplete="given-name"
        textContentType="givenName"
        editable={!busy && !waiting}
        onSubmit={onContinue}
        testID="prefs-name-field"
      />
      <View style={styles.stack}>
        <Txt variant="strong">{tb("prefs.cityLabel")}</Txt>
        <Pressable
          ref={field}
          onPress={cities && !busy ? onCities : undefined}
          accessibilityRole="button"
          accessibilityLabel={tb("prefs.cityField", { city: city?.name ?? tb("prefs.cityNone") })}
          accessibilityState={{ expanded: citiesOpen, disabled: !cities || busy }}
          testID="prefs-city"
          style={[styles.field, cityError ? styles.invalid : null]}
        >
          <Icon name="pin" color={color.ink} />
          <Txt tone={city ? "ink" : "secondary"} style={styles.grow}>
            {cities ? (city?.name ?? tb("prefs.cityNone")) : tb("prefs.loading")}
          </Txt>
        </Pressable>
        {citiesOpen && cities ? (
          <View accessibilityRole="radiogroup" accessibilityLabel={tb("prefs.cityLabel")} testID="prefs-cities">
            {cities.map((one) => (
              <RadioRow
                key={one.id}
                label={one.name}
                line={one.active ? undefined : tb("prefs.cityInactive")}
                checked={city?.id === one.id}
                onPress={() => {
                  onCity(one);
                }}
                testID={`prefs-city-${one.id}`}
              />
            ))}
          </View>
        ) : null}
        {cityError ? (
          <Txt variant="sub" tone="critical">
            {cityError}
          </Txt>
        ) : (
          <Txt variant="sub">{tb("prefs.cityHint")}</Txt>
        )}
      </View>
    </Frame>
  );
}

export type ZonesStepProps = Frame & {
  city: string;
  /** The city's open zones; null while they're being read. */
  zones: readonly Place[] | null;
  selected: readonly string[];
  onToggle: (zoneId: string) => void;
  search: string;
  onSearch: (text: string) => void;
  /** The zones the search leaves shown. */
  shown: readonly Place[];
  /** "Enregistrer mes zones" was pressed with none chosen (F15). */
  none: boolean;
  busy: boolean;
  onSave: () => void;
};

/** F11 · Zones, and F15 · Aucune zone. */
export function ZonesStep(props: ZonesStepProps) {
  const { city, zones, selected, onToggle, search, onSearch, shown, none, busy, onSave } = props;
  const count = selectedLine(selected.length);
  useAnnounce(none ? "none" : null, tb("prefs.zonesNone"));
  return (
    <Frame
      {...props}
      testID="prefs-zones"
      dock={
        <Action
          label={tb("prefs.zonesSave")}
          onPress={onSave}
          busy={busy}
          offline={props.offline}
          disabled={zones === null}
          testID="prefs-zones-save"
        />
      }
    >
      <Step step={2} title={tb("prefs.zonesTitle")} />
      <Txt>{tb("prefs.zonesLead")}</Txt>
      <Txt variant="fine">{tb("prefs.zonesCity", { city })}</Txt>
      <SearchField label={tb("prefs.zonesSearch")} value={search} onChange={onSearch} testID="prefs-zones-search" />
      {zones === null ? (
        props.stopped ? null : (
          <Loading />
        )
      ) : shown.length === 0 && search.trim() !== "" ? (
        <Card testID="prefs-zones-not-found">
          <Txt variant="strong">{tb("prefs.zonesNotFound")}</Txt>
          <Txt variant="sub">{tb("prefs.zonesNotFoundBody")}</Txt>
          <Link
            label={tb("prefs.zonesClear")}
            chevron
            role="button"
            onPress={() => {
              onSearch("");
            }}
            testID="prefs-zones-clear"
          />
        </Card>
      ) : (
        <View>
          {shown.map((zone) => (
            <CheckRow
              key={zone.id}
              label={zone.name}
              checked={selected.includes(zone.id)}
              onPress={() => {
                onToggle(zone.id);
              }}
              testID={`prefs-zone-${zone.id}`}
            />
          ))}
        </View>
      )}
      {none ? (
        <>
          <Txt variant="sub" tone="critical" style={styles.underBoxes}>
            {tb("prefs.zonesNone")}
          </Txt>
          <FailurePanel tone="stopped" icon="warning" title={tb("prefs.zonesNoneTitle")} testID="prefs-zones-none">
            {tb("prefs.zonesNoneBody")}
          </FailurePanel>
        </>
      ) : (
        <>
          {count ? <Txt variant="sub">{count}</Txt> : null}
          {zones !== null ? <Notice>{tb("prefs.zonesInfo")}</Notice> : null}
        </>
      )}
    </Frame>
  );
}

export type InterestsStepProps = Frame & {
  /** The catalog's top-level categories; null while they're being read. */
  categories: readonly Place[] | null;
  selected: readonly string[];
  onToggle: (categoryId: string) => void;
  busy: boolean;
  onFinish: () => void;
  onSkip: () => void;
};

/** F12 · Intérêts: optional, and skippable. */
export function InterestsStep(props: InterestsStepProps) {
  const { categories, selected, onToggle, busy, onFinish, onSkip } = props;
  return (
    <Frame
      {...props}
      testID="prefs-interests"
      dock={
        <>
          <Action
            label={tb("prefs.finish")}
            onPress={onFinish}
            busy={busy}
            offline={props.offline}
            testID="prefs-finish"
          />
          <Button kind="text" label={tb("prefs.skip")} onPress={onSkip} disabled={busy} testID="prefs-skip" />
        </>
      }
    >
      <Step step={3} title={tb("prefs.interestsTitle")} />
      <Txt variant="sub">{tb("prefs.interestsLead")}</Txt>
      {categories === null ? (
        props.stopped ? null : (
          <Loading />
        )
      ) : (
        <View style={styles.chips}>
          {categories.map((category) => (
            <Chip
              key={category.id}
              label={category.name}
              checked={selected.includes(category.id)}
              onPress={() => {
                onToggle(category.id);
              }}
              testID={`prefs-interest-${category.id}`}
            />
          ))}
        </View>
      )}
      <Spacer />
      <Txt>{tb("prefs.interestsHint")}</Txt>
    </Frame>
  );
}

export type RestoredProps = Frame & {
  city: string;
  /** The guest's zones still open; null while the city's zones are being read. */
  zones: readonly string[] | null;
  onEdit: () => void;
  busy: boolean;
  onContinue: () => void;
};

/** F13 · Choix d'invité restaurés, in place of step 2. F13's "Ton lien est conservé" card and
 * "Continuer vers le Plan d'offre" come with shared links (W01, Stage 3). */
export function RestoredStep(props: RestoredProps) {
  const { city, zones, onEdit, busy, onContinue } = props;
  return (
    <Frame
      {...props}
      testID="prefs-restored"
      dock={
        <Action
          label={tb("prefs.continue")}
          onPress={onContinue}
          busy={busy}
          offline={props.offline}
          disabled={zones === null}
          testID="prefs-restored-continue"
        />
      }
    >
      <Txt variant="title" accessibilityRole="header" style={styles.titleOnly}>
        {tb("prefs.restoredTitle")}
      </Txt>
      <StatusCard icon="check" title={tb("prefs.restoredPanel")}>
        <Txt>{tb("prefs.restoredBody")}</Txt>
        {zones ? <Txt variant="sub">{summaryLine(city, zones.length)}</Txt> : null}
      </StatusCard>
      <Card>
        <Txt variant="section">{tb("prefs.myZones")}</Txt>
        {zones ? <Txt>{zones.join(" · ")}</Txt> : props.stopped ? null : <Loading />}
        <Link label={tb("prefs.editZones")} chevron role="button" onPress={onEdit} testID="prefs-restored-edit" />
      </Card>
    </Frame>
  );
}

export type InactiveProps = Omit<Frame, "offline"> & {
  city: string;
  /** The first open city, to choose in one tap; none open, no link. */
  openCity?: string | undefined;
  onPick?: (() => void) | undefined;
  onBrowse: () => void;
};

/** F14 · Localité inactive. F14's field reads "Localité non desservie"; this one names the city
 * chosen, which the line under it says is inactive. */
export function InactiveStep(props: InactiveProps) {
  const { city, openCity, onPick, onBrowse } = props;
  return (
    <Frame
      {...props}
      testID="prefs-inactive"
      dock={<Button label={tb("prefs.browse")} onPress={onBrowse} testID="prefs-browse" />}
    >
      <Txt variant="title" accessibilityRole="header" style={styles.titleOnly}>
        {tb("prefs.inactiveTitle")}
      </Txt>
      <View style={styles.stack}>
        <Txt variant="strong">{tb("prefs.inactiveLabel")}</Txt>
        <View style={styles.field}>
          <Txt style={styles.grow}>{city}</Txt>
        </View>
        <Txt variant="sub">{tb("prefs.inactiveLine")}</Txt>
      </View>
      <StatusCard icon="pin" title={tb("prefs.inactivePanel")}>
        <Txt>{tb("prefs.inactiveBody")}</Txt>
      </StatusCard>
      {openCity && onPick ? (
        <Link
          label={tb("prefs.inactivePick", { city: openCity })}
          role="button"
          onPress={onPick}
          testID="prefs-inactive-pick"
        />
      ) : null}
    </Frame>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 12, paddingTop: 8, marginBottom: 4 },
  titleOnly: { paddingTop: 8 },
  stack: { gap: 8 },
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
  invalid: { borderWidth: 2, borderColor: color.critical },
  grow: { flex: 1, minWidth: 0 },
  underBoxes: { marginLeft: 40 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
});
