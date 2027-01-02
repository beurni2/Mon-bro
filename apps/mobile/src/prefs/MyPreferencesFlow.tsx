// Mes préférences as a person changes them (docs/plans/stage-1-app-home-moi.md; handoff 1's F16
// and F17): the first name and Mes zones, changed on the screen until "Enregistrer mes préférences"
// saves them, the first name (`PATCH /v1/me`) then the city and zones together (`PUT /v1/me/zones`),
// each only if it changed and each with the version of the last answer (src/prefs/save.ts, T54).
// A zone change carries only the city and the zones: nothing else of the profile, and, by the
// contract, no existing request, plan membership or reservation changes with it (T17). A zone
// Studio archived since it was chosen stays in the profile's `archived_zones` until the next zone
// save (spec §2), so while one is named, saving sends the zones as they stand even with nothing
// else changed, and the notice goes. Leaving with changes asks first (src/prefs/leave.ts), the
// question over the screen, which stays as it was beneath it. A refusal keeps every change on the
// screen. Offline, nothing can be saved: the button says why, and F20's panel gives the time of the
// profile's last answer.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { type Pressable, StyleSheet, View } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { meQuery } from "../api/profile.ts";
import type { MeBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { useFocusOnClose } from "../ui/a11y.ts";
import { LeaveQuestion, Overview, type ZonesEditor } from "../screens/MyPreferences.tsx";
import { VoiceConsentCard } from "../screens/Voice.tsx";
import type { Stopped } from "../screens/Preferences.tsx";
import { useLeaveGuard } from "./leave.ts";
import { usePlaces } from "./places.ts";
import { failureOf, latestMe, saveProfile, stoppedKind, type Saved } from "./save.ts";
import { refreshMe } from "./scope.ts";
import { useConsentCard } from "./voice.ts";
import { archivedLine, changeLines, type Choices } from "./words.ts";

const sameIds = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.length === b.length && a.every((one) => b.some((other) => other.id === one.id));

export function MyPreferencesFlow({
  me,
  phoneSuffix,
  tabbed = true,
}: {
  me: MeBody;
  phoneSuffix: string;
  /** Under the tabs (Moi), or over them (Accueil's zones). */
  tabbed?: boolean;
}) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const router = useRouter();
  /** The profile as last saved: each save's answer replaces the cached one. */
  const cached = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: false }).data;
  const saved = cached?.data ?? me;

  /** The first name's field, null until "Modifier mon profil". */
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string>();
  const [editingZones, setEditingZones] = useState(false);
  const places = usePlaces({ city: saved.locality ?? null, zones: saved.zones }, editingZones);
  const [none, setNone] = useState(false);
  const [busy, setBusy] = useState(false);
  const backRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [failed, setFailed] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string>();
  const [justSaved, setJustSaved] = useState(false);
  // B29 / Transcription vocale (slice 4; FQ96): the account's consent, read here, withdrawn here.
  const consent = useConsentCard();

  const before: Choices = { name: saved.display_name ?? "", city: saved.locality ?? null, zones: saved.zones };
  const now: Choices = {
    name: nameDraft ?? before.name,
    city: editingZones ? places.city : before.city,
    zones: editingZones ? places.chosen : before.zones,
  };
  const lines = changeLines(before, now);
  const nameChanged = now.name.trim() !== before.name.trim();
  const zonesChanged = now.city?.id !== before.city?.id || !sameIds(now.zones, before.zones);
  const guard = useLeaveGuard(lines.length > 0, busy);
  useFocusOnClose(guard.asking, backRef);

  const clear = () => {
    setRefusal(undefined);
    setFailed(null);
    setJustSaved(false);
  };

  /** Whether a save went through; a refusal is said where it belongs. */
  function handled(result: Saved, action: "name" | "zones"): boolean {
    if (result.ok) return true;
    if (result.why === "conflict") setRefusal(tb("prefs.conflict"));
    if (result.why !== "failed") return false;
    const failure = result.failure;
    if (action === "name" && failure.kind === "invalid" && failure.param === "display_name")
      setNameError(tb("prefs.nameRefused"));
    else if (action === "zones" && failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") {
      // The zones open for changes, read again: the closed one drops out of what's ticked.
      setEditingZones(true);
      void places.zones.refetch();
      setRefusal(tb("prefs.zoneGone"));
    } else if (action === "zones" && failure.kind === "rule" && failure.code === "LOCALITY_NOT_ACTIVE") {
      setEditingZones(true);
      void places.cities.refetch();
      void places.zones.refetch();
      setRefusal(tb("settings.cityClosed"));
    } else setFailed(stoppedKind(failure));
    return false;
  }

  /** Saves what changed; answers whether everything on the screen is now saved. */
  async function save(): Promise<boolean> {
    clear();
    const name = now.name.trim();
    if (nameChanged && name === "") {
      setNameError(tb("prefs.nameMissing"));
      return false;
    }
    if (zonesChanged && places.zoneList === null) return false;
    if ((zonesChanged || saved.archived_zones.length > 0) && now.zones.length === 0) {
      setEditingZones(true);
      setNone(true);
      return false;
    }
    // A second press before the button shows it busy sends the same version again: it meets
    // VERSION_CONFLICT, the profile is read, and it holds what was asked, so it counts as done.
    setBusy(true);
    try {
      if (name !== (latestMe(client, me).display_name ?? "")) {
        const done = handled(await saveProfile(send, client, me, { display_name: name }), "name");
        if (!done) return false;
      }
      const latest = latestMe(client, me);
      const zonesToSave =
        now.city?.id !== latest.locality?.id || !sameIds(now.zones, latest.zones) || latest.archived_zones.length > 0;
      if (now.city && zonesToSave) {
        const change = { locality_id: now.city.id, zone_ids: now.zones.map((zone) => zone.id) };
        const done = handled(await saveProfile(send, client, me, change), "zones");
        if (!done) return false;
      }
    } finally {
      setBusy(false);
    }
    // Everything on the screen is the profile now: the fields close on it.
    setNameDraft(null);
    setEditingZones(false);
    places.reset();
    setNone(false);
    setJustSaved(true);
    return true;
  }

  const retrySave = () => {
    void save();
  };

  /** The panel for a read the open card needs. */
  function listStopped(): Stopped | null {
    if (!editingZones) return null;
    for (const query of [places.cities, places.zones]) {
      // A list never read: failed, or waiting for a connection the phone doesn't have.
      const paused = query.fetchStatus === "paused";
      if (query.data !== undefined || (!query.error && !paused) || places.cityClosed) continue;
      return {
        kind: query.error ? stoppedKind(failureOf(query.error)) : "offline",
        retry: () => {
          clear();
          void query.refetch();
        },
      };
    }
    return null;
  }

  const editor: ZonesEditor | null = editingZones
    ? {
        cities: places.active,
        city: places.city ? { ...places.city, active: true } : null,
        open: places.open,
        onOpen: places.toggleOpen,
        onCity: (city) => {
          if (busy) return;
          clear();
          setNone(false);
          places.pickCity(city);
        },
        zones: places.zoneList,
        shown: places.shown,
        selected: now.zones.map((zone) => zone.id),
        onToggle: (id) => {
          if (busy) return;
          clear();
          setNone(false);
          places.toggle(id);
        },
        onAll: () => {
          if (busy) return;
          clear();
          setNone(false);
          places.toggleAll();
        },
        search: places.search,
        onSearch: places.setSearch,
        cityClosed: places.cityClosed,
        noCity: places.active?.length === 0,
        none,
      }
    : null;

  const overview = (
    <Overview
      tabbed={tabbed}
      voice={
        <VoiceConsentCard
          card={consent.card}
          now={new Date().toISOString()}
          onWithdraw={consent.withdraw}
          onRetry={consent.retry}
        />
      }
      onBack={() => {
        // Through the router, so the leave guard holds it while there are changes or a save.
        router.back();
      }}
      backRef={backRef}
      stopped={failed ? { kind: failed, retry: retrySave } : null}
      listStopped={listStopped()}
      refusal={refusal}
      offline={!online}
      stale={
        online
          ? null
          : {
              refreshedAt: cached?.at ?? null,
              onRetry: () => void refreshMe(client, send),
            }
      }
      name={before.name}
      phoneSuffix={phoneSuffix}
      nameField={
        nameDraft === null
          ? null
          : {
              value: nameDraft,
              onChange: (text) => {
                clear();
                setNameDraft(text);
                setNameError(undefined);
              },
              error: nameError,
            }
      }
      onEditName={() => {
        clear();
        setNameDraft(before.name);
      }}
      city={now.city?.name ?? ""}
      zones={now.zones.map((zone) => zone.name)}
      pending={zonesChanged}
      archived={saved.archived_zones.length > 0 ? archivedLine(saved.archived_zones) : null}
      editor={editor}
      onEditZones={() => {
        clear();
        setEditingZones(true);
      }}
      saved={justSaved}
      loading={false}
      busy={busy}
      onSave={retrySave}
    />
  );

  // The question goes over the screen, which stays mounted beneath it as it was (its fields, the
  // city list, the search), hidden, so closing the question returns to it unchanged.
  return (
    <>
      <View style={guard.asking ? styles.hidden : styles.fill}>{overview}</View>
      {guard.asking ? (
        <LeaveQuestion
          tabbed={tabbed}
          changed={{
            name: nameChanged ? now.name.trim() : undefined,
            zones: zonesChanged ? now.zones.map((zone) => zone.name) : undefined,
          }}
          lines={lines}
          offline={!online}
          busy={busy}
          onSave={() => {
            void save().then((done) => {
              if (done) guard.go();
              else guard.stay();
            });
          }}
          onDrop={() => {
            setNameDraft(null);
            setEditingZones(false);
            places.reset();
            guard.go();
          }}
          onStay={() => {
            if (!busy) guard.stay();
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: "none" },
});
