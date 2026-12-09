// Mes préférences as a person changes them (docs/plans/stage-1-app-home-moi.md; handoff 1's F16
// and F17): the first name and Mes zones, changed on the screen until "Enregistrer mes préférences"
// saves them, the first name (`PATCH /v1/me`) then the city and zones together (`PUT /v1/me/zones`),
// each only if it changed and each with the version of the last answer (src/prefs/save.ts, T54).
// A zone change carries only the city and the zones: nothing else of the profile, and, by the
// contract, no existing request, plan membership or reservation changes with it (T17). Leaving
// with changes asks first (src/prefs/leave.ts). A refusal keeps every change on the screen.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { meQuery } from "../api/profile.ts";
import type { MeBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { LeaveQuestion, Overview, type ZonesEditor } from "../screens/MyPreferences.tsx";
import type { Stopped } from "../screens/Preferences.tsx";
import { useLeaveGuard } from "./leave.ts";
import { usePlaces } from "./places.ts";
import { failureOf, latestMe, saveProfile, stoppedKind, type Saved } from "./save.ts";
import { archivedLine, changeLines, type Choices } from "./words.ts";

const sameIds = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.length === b.length && a.every((one) => b.some((other) => other.id === one.id));

export function MyPreferencesFlow({ me, phoneSuffix }: { me: MeBody; phoneSuffix: string }) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const router = useRouter();
  /** The profile as last saved: each save's answer replaces the cached one. */
  const saved = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: false }).data?.data ?? me;

  /** The first name's field, null until "Modifier mon profil". */
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string>();
  const [editingZones, setEditingZones] = useState(false);
  const places = usePlaces({ city: saved.locality ?? null, zones: saved.zones });
  const [none, setNone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string>();
  const [justSaved, setJustSaved] = useState(false);

  const before: Choices = { name: saved.display_name ?? "", city: saved.locality ?? null, zones: saved.zones };
  const now: Choices = {
    name: nameDraft ?? before.name,
    city: editingZones ? places.city : before.city,
    zones: editingZones ? places.chosen : before.zones,
  };
  const lines = changeLines(before, now);
  const nameChanged = now.name.trim() !== before.name.trim();
  const zonesChanged = now.city?.id !== before.city?.id || !sameIds(now.zones, before.zones);
  const guard = useLeaveGuard(lines.length > 0);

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
      void places.zones.refetch();
      setRefusal(tb("prefs.zoneGone"));
    } else if (action === "zones" && failure.kind === "rule" && failure.code === "LOCALITY_NOT_ACTIVE") {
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
    if (zonesChanged && now.zones.length === 0) {
      setNone(true);
      return false;
    }
    setBusy(true);
    if (name !== (latestMe(client, me).display_name ?? "")) {
      const done = handled(await saveProfile(send, client, me, { display_name: name }), "name");
      if (!done) {
        setBusy(false);
        return false;
      }
    }
    const latest = latestMe(client, me);
    if (now.city && (now.city.id !== latest.locality?.id || !sameIds(now.zones, latest.zones))) {
      const change = { locality_id: now.city.id, zone_ids: now.zones.map((zone) => zone.id) };
      const done = handled(await saveProfile(send, client, me, change), "zones");
      if (!done) {
        setBusy(false);
        return false;
      }
    }
    setBusy(false);
    // Everything on the screen is the profile now: the fields close on it.
    setNameDraft(null);
    setEditingZones(false);
    places.reset();
    setNone(false);
    setJustSaved(true);
    return true;
  }

  /** The panel for what stopped: a save first, then a read the open card needs. */
  function stopped(): Stopped | null {
    if (failed) return { kind: failed, retry: () => void save() };
    if (!editingZones) return null;
    for (const query of [places.cities, places.zones]) {
      if (query.data !== undefined || !query.error || places.cityClosed) continue;
      return {
        kind: stoppedKind(failureOf(query.error)),
        retry: () => {
          clear();
          void query.refetch();
        },
      };
    }
    return null;
  }

  if (guard.asking)
    return (
      <LeaveQuestion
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
        onStay={guard.stay}
      />
    );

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
        search: places.search,
        onSearch: places.setSearch,
        cityClosed: places.cityClosed,
        noCity: places.active?.length === 0,
        none,
      }
    : null;

  return (
    <Overview
      onBack={() => {
        // Through the router, so the leave guard holds it while there are changes.
        router.back();
      }}
      stopped={stopped()}
      refusal={refusal}
      offline={!online && lines.length > 0}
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
      onSave={() => void save()}
    />
  );
}
