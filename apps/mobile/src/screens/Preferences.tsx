// B03 · Préférences, from handoff 1's F10 to F15: the first name and the city (step 1), the zones
// (step 2), the optional interests (step 3); the guest's choices restored in place of step 2
// (F13), and the inactive city (F14). Each under the top bar "Préférences" with its back chevron.
// The "Retour Android" line under each frame is the handoff's annotation, not part of the screen.
// Step 2 follows handoff 4's part 5, which draws it again (F23, B03 / Hors ligne): the lead and the
// city in the secondary line, the search under its label, the count in the small semibold line.
// The city and its zones are src/screens/Places.tsx's, shared with Mes préférences: the list
// of cities with "Localité non desservie" under an inactive one is built from the components, for the
// next handoff. The steps are the route's (app/preferences.tsx); these only show them.
//
// A failure no field is at fault for (offline, the service down) shows a notice above the dock, as
// part 5 draws it (F23, V04): the neutral edge, what was kept and "Réessayer" outlined, which repeats
// what failed. Offline, the step's button is disabled with the reason beside it (T52).
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { selectedLine, summaryLine } from "../prefs/words.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen, Spacer } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { CityPicker, ZoneBoxes, type City, type Place } from "./Places.tsx";

export type { City, Place };

/** What stopped a read or a save, with the way to try it again. `nothingKept`: the screen has no
 * choices yet to keep (the profile couldn't be read), so the panel doesn't say they're kept. */
export type Stopped = { kind: "offline" | "unavailable"; retry: () => void; nothingKept?: boolean };

export type Frame = {
  onBack: () => void;
  stopped?: Stopped | null | undefined;
  /** A refusal said in words: a zone or a category no longer offered, the profile changed elsewhere. */
  refusal?: string | undefined;
  /** Offline: the step's button is disabled, with the reason beside it. */
  offline?: boolean | undefined;
  /** The top bar's chevron, for a screen that returns the reader's focus to it. */
  backRef?: ComponentProps<typeof Screen>["backRef"];
};

function stoppedWords({ kind, nothingKept }: Stopped): { title: string; body: string } {
  const offline = kind === "offline";
  return {
    title: tb(offline ? "prefs.offlineTitle" : "prefs.unavailableTitle"),
    body: nothingKept
      ? tb(offline ? "prefs.readOfflineBody" : "prefs.readUnavailableBody")
      : tb(offline ? "prefs.offlineBody" : "prefs.unavailableBody"),
  };
}

/** What stopped, what was kept and "Réessayer" outlined (part 5's F23; V04 heads it with the
 * information sign when the service is down), said to a screen reader as it appears. */
export function StoppedPanel({ stopped }: { stopped: Stopped }) {
  const { title, body } = stoppedWords(stopped);
  useAnnounce(stopped.kind, `${title}. ${body}`);
  return (
    <FailurePanel
      tone="stopped"
      look="notice"
      icon={stopped.kind === "offline" ? "offline" : "info"}
      title={title}
      retry={{ label: tb("prefs.retry"), onPress: stopped.retry, testID: "prefs-retry" }}
      testID="prefs-stopped"
    >
      {body}
    </FailurePanel>
  );
}

/** A step's frame: the top bar with its chevron, the body, the refusal and the failure panel under
 * it, the dock. Mes préférences and a guest's zones use it too, with their own top bar's title and
 * the tab bar under them. */
export function Frame({
  onBack,
  stopped,
  refusal,
  dock,
  children,
  testID,
  header = tb("prefs.header"),
  tabbed = false,
  backRef,
}: Frame & { dock: ReactNode; children: ReactNode; testID: string; header?: string; tabbed?: boolean }) {
  useAnnounce(refusal ?? null, refusal);
  return (
    <Screen
      title={header}
      onBack={onBack}
      backLabel={tb("prefs.back")}
      dock={dock}
      testID={testID}
      tabbed={tabbed}
      backRef={backRef}
    >
      {children}
      {refusal ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="prefs-refusal">
          {refusal}
        </Txt>
      ) : null}
      {stopped ? <StoppedPanel stopped={stopped} /> : null}
    </Screen>
  );
}

function Step({ step, title, lead }: { step: 1 | 2 | 3; title: string; lead?: string }) {
  return (
    <View style={styles.heading}>
      <Txt variant="fine">{tb("prefs.step", { step })}</Txt>
      <View style={styles.major}>
        <Txt variant="title" accessibilityRole="header">
          {title}
        </Txt>
        {lead ? <Txt variant="sub">{lead}</Txt> : null}
      </View>
    </View>
  );
}

export function Action({
  label,
  onPress,
  busy,
  offline,
  disabled,
  unread,
  testID,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean | undefined;
  offline?: boolean | undefined;
  /** Not yet: what the step needs is still being read, or couldn't be. */
  disabled?: boolean | undefined;
  /** Held because a list the step needs couldn't be read, and why: what to do is said beside it, as
   * part 5's V04 draws « Réessaie plus tard. » (T52). */
  unread?: Stopped["kind"] | undefined;
  testID: string;
}) {
  const reason = offline
    ? tb("prefs.offlineReason")
    : unread
      ? tb(unread === "offline" ? "prefs.readOfflineBody" : "prefs.readUnavailableBody")
      : null;
  return (
    <>
      {reason ? <Txt variant="sub">{reason}</Txt> : null}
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

/** « 3 zones sélectionnées », said again to a screen reader as the boxes change (part 5's F23). */
export const Count = ({ children }: { children: string }) => (
  <Txt variant="fine" accessibilityLiveRegion="polite">
    {children}
  </Txt>
);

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
      <CityPicker
        cities={cities}
        city={city}
        open={citiesOpen}
        onOpen={onCities}
        onCity={onCity}
        error={cityError}
        hint={tb("prefs.cityHint")}
        busy={busy}
        stopped={Boolean(props.stopped)}
        id="prefs"
      />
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
          unread={zones === null ? props.stopped?.kind : undefined}
          testID="prefs-zones-save"
        />
      }
    >
      <Step step={2} title={tb("prefs.zonesTitle")} lead={tb("prefs.zonesLead")} />
      <Txt variant="sub">{tb("prefs.zonesCity", { city })}</Txt>
      <ZoneBoxes
        zones={zones}
        shown={shown}
        selected={selected}
        onToggle={onToggle}
        search={search}
        onSearch={onSearch}
        stopped={Boolean(props.stopped)}
        id="prefs"
      />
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
          {count ? <Count>{count}</Count> : null}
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
          unread={zones === null ? props.stopped?.kind : undefined}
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
  major: { gap: 6 },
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
  grow: { flex: 1, minWidth: 0 },
  underBoxes: { marginLeft: 40 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
});
