// B29 · Mes préférences, from handoff 1's F16 to F18, under the top bar "Mes préférences" with its
// chevron and Moi's tab bar (F16). The "Retour Android" line under each frame is the handoff's
// annotation, not part of the screen.
// - F16 · Mes zones: "Profil" (Prénom, Numéro, "Modifier mon profil"), "Mes zones" (the city, the
//   zones, "Modifier mes zones"), the notice that a zone change applies to the next searches (T17)
//   and "Enregistrer mes préférences". F16's "Notifications" and "Confidentialité" cards wait for
//   their routes (none in the contract; deletion is Stage 8, spec §32): left out, not dead ends
//   (T53). "Modifier mon profil" opens the first name's field in its card, "Modifier mes zones"
//   the city and its zones in theirs; changes say "Modification en cours" until they're saved. A
//   zone Studio archived is named in the card.
// - Handoff 4's part 5 draws the states F16 leaves out: the zones open in their card (F24: the city
//   an outlined button, the search under its label, the count, "Modification en cours" on its pill),
//   a zone archived (F25), and offline, with the last refresh and "Réessayer" outlined (F27).
//   "Modifier mon profil" and "Modifier mes zones" are centred in their cards, as there.
// - F17 · Modifications non enregistrées: leaving with changes, the changed card and the question.
// - F18 · Récupération nécessaire: no route or answer in the contract asks for it yet, so it's a Lab
//   state, with "Récupérer mon compte" disabled and its reason beside it, as B02 / Numéro perdu.
// A guest's zones on the phone (Moi, invité → "Modifier mes zones") reuse the city and zones, as
// part 5's F26 draws them.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { selectedLine } from "../prefs/words.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { HANG, Room, ROOM_MARGIN, Txt } from "../ui/Txt.tsx";
import { CityPicker, ZoneBoxes, type CityPickerProps, type ZoneBoxesProps } from "./Places.tsx";
import { Action, Count, Frame, StoppedPanel, type Frame as FrameProps, type Stopped } from "./Preferences.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

/** The city and zones open for changes: the shared components' props, less their testID prefix. */
export type ZonesEditor = Omit<CityPickerProps, "id" | "busy" | "hint" | "look" | "stopped"> &
  Omit<ZoneBoxesProps, "id" | "stopped"> & {
    /** The city chosen closed since it was listed, or has no open zone. */
    cityClosed: boolean;
    /** No active city to choose (as on `dev` before Ouagadougou opens). */
    noCity: boolean;
    /** A save was asked with no zone ticked (F15's line and panel). */
    none: boolean;
  };

function Editor({ editor, busy, stopped, id }: { editor: ZonesEditor; busy: boolean; stopped: boolean; id: string }) {
  if (editor.noCity)
    return (
      <StatusCard icon="pin" title={tb("prefs.inactivePanel")} testID={`${id}-no-city`}>
        <Txt>{tb("settings.noCity")}</Txt>
      </StatusCard>
    );
  const count = selectedLine(editor.selected.length);
  return (
    <>
      <CityPicker {...editor} busy={busy} stopped={stopped} id={id} look="button" />
      {editor.city === null ? null : editor.cityClosed ? (
        <Txt variant="sub" testID={`${id}-city-closed`}>
          {tb("settings.cityClosed")}
        </Txt>
      ) : (
        <ZoneBoxes {...editor} stopped={stopped} id={id} />
      )}
      {editor.none ? (
        <>
          <Txt variant="sub" tone="critical">
            {tb("prefs.zonesNone")}
          </Txt>
          <FailurePanel tone="stopped" icon="warning" title={tb("prefs.zonesNoneTitle")} testID={`${id}-zones-none`}>
            {tb("prefs.zonesNoneBody")}
          </FailurePanel>
        </>
      ) : count ? (
        <Count>{count}</Count>
      ) : null}
    </>
  );
}

function Row({ label, value, last, spoken }: { label: string; value: string; last?: boolean; spoken?: string }) {
  return (
    <View style={[styles.row, last ? null : styles.rule]} accessible accessibilityLabel={spoken ?? `${label} ${value}`}>
      <Txt variant="sub">{label}</Txt>
      <Txt variant="strong" style={styles.value}>
        {value}
        <Room />
        {HANG}
      </Txt>
    </View>
  );
}

export type OverviewProps = FrameProps & {
  name: string;
  phoneSuffix: string;
  /** The first name's field, once "Modifier mon profil" is pressed. */
  nameField: { value: string; onChange: (name: string) => void; error?: string | undefined } | null;
  onEditName: () => void;
  city: string;
  /** The zones as they stand on the screen, changed or not. */
  zones: readonly string[];
  /** The zones differ from Mes zones as saved. */
  pending: boolean;
  /** Zones Studio archived since they were chosen, in words; none, null. */
  archived: string | null;
  /** The city and zones, once "Modifier mes zones" is pressed. */
  editor: ZonesEditor | null;
  /** The cities or the zones the open card needs couldn't be read. */
  listStopped?: Stopped | null | undefined;
  onEditZones: () => void;
  /** The last save went through: "Tes préférences sont enregistrées." */
  saved: boolean;
  /** The profile is still being read. */
  loading: boolean;
  /** Offline, with the time of the profile's last answer (F20's panel). */
  stale?: Stale | null | undefined;
  busy: boolean;
  onSave: () => void;
  /** Stage 2A slice 4: B29 / Transcription vocale (src/screens/Voice.tsx `VoiceConsentCard`). */
  voice?: ReactNode | undefined;
  /** Under the tabs, as in Moi (by default), or over them. */
  tabbed?: boolean | undefined;
};

/** F16 · Mes zones. */
export function Overview(props: OverviewProps) {
  const { name, phoneSuffix, nameField, onEditName, city, zones, pending, archived, editor, onEditZones } = props;
  const { saved, loading, busy, onSave, listStopped } = props;
  // The zones changed to another city's, not read: nothing could be saved yet.
  const unread = pending && editor !== null && editor.zones === null;
  useAnnounce(saved ? "saved" : null, tb("settings.saved"));
  return (
    <Frame
      {...props}
      header={tb("settings.header")}
      tabbed={props.tabbed ?? true}
      testID="settings"
      dock={
        <Action
          label={tb("settings.save")}
          onPress={onSave}
          busy={busy}
          offline={props.offline}
          disabled={loading || unread}
          unread={unread ? listStopped?.kind : undefined}
          testID="settings-save"
        />
      }
    >
      {props.stale ? (
        <StalePanel stale={props.stale} id="settings" look="notice" body={tb("pickup.offlineBody")} />
      ) : null}
      {loading ? (
        props.stopped ? null : (
          <Txt variant="sub">{tb("prefs.loading")}</Txt>
        )
      ) : (
        <>
          <Card testID="settings-profile">
            <Txt variant="section">{tb("settings.profileTitle")}</Txt>
            {nameField ? (
              <TextField
                label={tb("settings.nameRow")}
                value={nameField.value}
                onChange={nameField.onChange}
                error={nameField.error}
                maxLength={60}
                autoComplete="given-name"
                textContentType="givenName"
                editable={!busy}
                testID="settings-name-field"
              />
            ) : (
              <Row label={tb("settings.nameRow")} value={name} />
            )}
            <Row
              label={tb("me.numberRow")}
              value={tb("me.numberValue", { suffix: phoneSuffix })}
              spoken={tb("me.numberSpoken", { suffix: phoneSuffix })}
              last={!!nameField}
            />
            {nameField ? null : (
              <Button
                kind="text"
                label={tb("settings.editProfile")}
                onPress={onEditName}
                disabled={busy}
                testID="settings-edit-name"
              />
            )}
          </Card>
          <Card testID="settings-zones">
            <Txt variant="section">{tb("settings.zonesTitle")}</Txt>
            {editor ? (
              <Editor editor={editor} busy={busy} stopped={Boolean(listStopped)} id="settings" />
            ) : (
              <>
                {city ? <Txt variant="sub">{city}</Txt> : null}
                {zones.length > 0 ? <Txt>{zones.join(" · ")}</Txt> : null}
              </>
            )}
            {pending ? <Badge label={tb("settings.pending")} testID="settings-pending" /> : null}
            {archived ? (
              <View style={styles.archived} testID="settings-archived">
                <Txt variant="strong" accessibilityRole="header">
                  {archived}
                </Txt>
                <Txt variant="sub">{tb("settings.archivedBody")}</Txt>
              </View>
            ) : null}
            {editor ? null : (
              <Button
                kind="text"
                label={tb("settings.editZones")}
                onPress={onEditZones}
                disabled={busy}
                testID="settings-edit-zones"
              />
            )}
          </Card>
          {/* The zones open and their list not read: said under their card, not after the ones below it. */}
          {listStopped ? <StoppedPanel stopped={listStopped} /> : null}
          <Notice>{tb("settings.zonesInfo")}</Notice>
          {props.voice}
          {saved ? (
            <Txt variant="strong" tone="forest" testID="settings-saved">
              {tb("settings.saved")}
            </Txt>
          ) : null}
        </>
      )}
    </Frame>
  );
}

export type LeaveProps = {
  /** The cards as changed: the zones with their city, the first name. */
  changed: { zones?: readonly string[] | undefined; name?: string | undefined };
  /** One sentence per change (src/prefs/words.ts `changeLines`). */
  lines: readonly string[];
  /** Offline, a save can't leave the phone: "Enregistrer et quitter" is disabled with the reason. */
  offline: boolean;
  /** "Enregistrer et quitter" is under way. */
  busy: boolean;
  onSave: () => void;
  onDrop: () => void;
  onStay: () => void;
  /** The screen's own title, for a guest's zones ("Mes zones"); Mes préférences' by default. */
  header?: string | undefined;
  /** Under the tabs, as in Moi (by default), or over them. */
  tabbed?: boolean | undefined;
};

/** F17 · Modifications non enregistrées: the changed card, then the question in a sheet. */
export function LeaveQuestion(props: LeaveProps) {
  const { changed, lines, offline, busy, onSave, onDrop, onStay, header, tabbed = true } = props;
  useAnnounce("asked", `${tb("settings.leaveTitle")} ${lines.join(" ")}`);
  return (
    <Screen
      title={header ?? tb("settings.header")}
      onBack={onStay}
      backLabel={tb("settings.leaveStay")}
      tabbed={tabbed}
      testID="settings-leave"
    >
      {changed.name !== undefined ? (
        <Card>
          <Txt variant="section">{tb("settings.profileTitle")}</Txt>
          <Row label={tb("settings.nameRow")} value={changed.name} last />
          <Txt variant="sub">{tb("settings.pending")}</Txt>
        </Card>
      ) : null}
      {changed.zones ? (
        <Card>
          <Txt variant="section">{tb("settings.zonesTitle")}</Txt>
          {changed.zones.length > 0 ? <Txt>{changed.zones.join(" · ")}</Txt> : null}
          <Txt variant="sub">{tb("settings.pending")}</Txt>
        </Card>
      ) : null}
      <View style={styles.sheet} accessibilityViewIsModal testID="settings-leave-sheet">
        <View style={styles.grabber} />
        <Txt variant="section" accessibilityRole="header">
          {tb("settings.leaveTitle")}
        </Txt>
        {lines.map((line) => (
          <Txt key={line}>{line}</Txt>
        ))}
        {offline ? <Txt variant="sub">{tb("prefs.offlineReason")}</Txt> : null}
        <Button
          label={tb("settings.leaveSave")}
          onPress={onSave}
          busy={busy}
          busyLabel={tb("prefs.busy")}
          disabled={offline}
          testID="settings-leave-save"
        />
        <Button
          kind="secondary"
          label={tb("settings.leaveDrop")}
          onPress={onDrop}
          disabled={busy}
          testID="settings-leave-drop"
        />
        <Button
          kind="text"
          label={tb("settings.leaveStay")}
          onPress={onStay}
          disabled={busy}
          testID="settings-leave-stay"
        />
      </View>
    </Screen>
  );
}

/** F18 · Récupération nécessaire. */
export function Recovery({ onBack, onSupport }: { onBack: () => void; onSupport: () => void }) {
  return (
    <Screen
      title={tb("settings.header")}
      onBack={onBack}
      backLabel={tb("settings.recoveryBack")}
      testID="settings-recovery"
      dock={
        <>
          <Txt variant="sub">{tb("signin.lostUnavailable")}</Txt>
          <Button label={tb("settings.recoverySubmit")} disabled testID="settings-recovery-submit" />
          <Button kind="text" label={tb("settings.recoveryBack")} onPress={onBack} testID="settings-recovery-back" />
        </>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("settings.recoveryTitle")}
      </Txt>
      <StatusCard icon="lock" title={tb("settings.recoveryPanel")}>
        <Txt>{tb("settings.recoveryBody")}</Txt>
        <Txt variant="sub">{tb("settings.recoveryFrom")}</Txt>
      </StatusCard>
      <Notice>{tb("settings.recoveryNotice")}</Notice>
      <Link label={tb("signin.support")} onPress={onSupport} testID="settings-recovery-support" />
    </Screen>
  );
}

export type GuestZonesProps = Omit<FrameProps, "stopped" | "offline"> & {
  editor: ZonesEditor;
  /** The cities or the zones couldn't be read. */
  listStopped?: Stopped | null | undefined;
  busy: boolean;
  onSave: () => void;
  /** Under the tabs, as in Moi (by default), or over them. */
  tabbed?: boolean | undefined;
};

/** A guest's zones on this phone (part 5's F26). */
export function GuestZones(props: GuestZonesProps): ReactNode {
  const { editor, busy, onSave, listStopped } = props;
  const unread = editor.city === null ? editor.cities === null : editor.zones === null;
  return (
    <Frame
      {...props}
      header={tb("settings.guestHeader")}
      tabbed={props.tabbed ?? true}
      testID="guest-zones"
      dock={
        <Action
          label={tb("prefs.zonesSave")}
          onPress={onSave}
          busy={busy}
          disabled={editor.noCity || unread}
          unread={unread ? listStopped?.kind : undefined}
          testID="guest-zones-save"
        />
      }
    >
      <View style={styles.major}>
        <Txt variant="title" accessibilityRole="header">
          {tb("settings.guestTitle")}
        </Txt>
        <Txt variant="sub">{tb("settings.guestLead")}</Txt>
      </View>
      <Editor editor={editor} busy={busy} stopped={Boolean(listStopped)} id="guest" />
      {listStopped ? <StoppedPanel stopped={listStopped} /> : null}
      {editor.noCity ? null : <Notice>{tb("settings.guestInfo")}</Notice>}
    </Frame>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    paddingVertical: 6,
  },
  rule: { borderBottomWidth: 1, borderBottomColor: hairline.card },
  value: { flexShrink: 1, textAlign: "right", marginRight: ROOM_MARGIN },
  archived: { gap: 8 },
  major: { gap: 6 },
  sheet: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.control,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    padding: 16,
    paddingTop: 12,
    gap: 12,
  },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: color.control },
});
