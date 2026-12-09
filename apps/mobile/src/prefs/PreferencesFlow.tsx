// B03's steps as a person moves through them (spec §2: "Phone verification → name → city → Mes
// zones → optional interests"; ux §04): the first name and the city, then the zones, or the
// guest's choices restored in their place (F13), then the interests; the inactive city (F14) in
// place of a step. Android's Back and the chevron go back one step; on step 1, they leave B03.
//
// Saves (T54): "Continuer" saves the first name if it changed (`PATCH /v1/me`); "Enregistrer mes
// zones" and F13's "Continuer" the city and zones together (`PUT /v1/me/zones`); "Terminer" the
// interests if they changed. Each sends `If-Match` with the version of the profile as last saved
// (src/api/profile.ts). A save retried after a lost answer meets VERSION_CONFLICT if the first one
// went through: the profile is read again, and if it holds what the save asked, the step goes on.
// A refusal keeps every choice on the screen; "Réessayer" repeats what failed, with the choices as
// they are when it's pressed.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BackHandler } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  categoriesQuery,
  holds,
  keepMe,
  localitiesQuery,
  meQuery,
  replaceMyZones,
  updateMe,
  zonesQuery,
  type MeChange,
  type ZonesChange,
} from "../api/profile.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import type { MeBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import {
  InactiveStep,
  InterestsStep,
  NameStep,
  RestoredStep,
  ZonesStep,
  type City,
  type Place,
  type Stopped,
} from "../screens/Preferences.tsx";
import type { GuestChoices } from "./guest.ts";
import { matches } from "./search.ts";

type StepName = "name" | "zones" | "restored" | "interests" | "inactive";
type Action = "name" | "zones" | "interests";

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };

const isRule = (error: unknown, code: string) => {
  const failure = error ? failureOf(error) : null;
  return failure?.kind === "rule" && failure.code === code;
};

/** How a failed read or save is shown: offline, or the service not answering as it should. */
const stoppedKind = (failure: Failure): Stopped["kind"] => (failure.kind === "offline" ? "offline" : "unavailable");

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export function PreferencesFlow({
  me,
  guest,
  onLeave,
}: {
  me: MeBody;
  /** The guest's choices, taken from the phone as B03 opened (src/prefs/guest.ts). */
  guest: GuestChoices | null;
  onLeave: () => void;
}) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();

  const [step, setStep] = useState<StepName>("name");
  const [via, setVia] = useState<"zones" | "restored">("zones");
  const [name, setName] = useState(me.display_name ?? "");
  const [nameError, setNameError] = useState<string>();
  const [picked, setPicked] = useState<Place | null>(null);
  const [citiesOpen, setCitiesOpen] = useState(false);
  const [cityError, setCityError] = useState<string>();
  const [selected, setSelected] = useState<string[]>(() => me.zones.map((zone) => zone.id));
  const [search, setSearch] = useState("");
  const [none, setNone] = useState(false);
  /** The interests the buyer picked; until they pick, the profile's, as last saved. */
  const [picks, setPicks] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ kind: Stopped["kind"]; action: Action } | null>(null);
  const [refusal, setRefusal] = useState<string>();
  /** Whether the guest's choices apply: an account with no zones yet, as B03 opened. Fixed then, so
   * the profile each save returns (with zones, once they're saved) doesn't change where Back goes. */
  const [restorable] = useState(() => guest !== null && me.zones.length === 0);

  /** The profile as last saved: each save's answer replaces the cached one. `saved` follows it on
   * screen; `latest()` reads it at the moment a save is sent. */
  const saved = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: false }).data?.data ?? me;
  const latest = () => client.getQueryData<Fetched<MeBody>>(keys.me())?.data ?? me;
  const interests = picks ?? saved.interest_category_ids;

  const cities = useQuery({ queryKey: keys.localities(), queryFn: localitiesQuery(send) });
  const cityList: readonly City[] | null = cities.data?.data.items ?? null;
  const open = cityList?.filter((one) => one.active) ?? [];
  /** The city chosen: the buyer's pick, else the profile's, else the guest's, else the only open
   * city once the list is read. */
  const cityOf = (list: readonly City[] | null): Place | null => {
    const opened = list?.filter((one) => one.active) ?? [];
    return picked ?? me.locality ?? guest?.locality ?? (opened.length === 1 ? opened[0] : undefined) ?? null;
  };
  const city = cityOf(cityList);
  const listed = cityList && city ? cityList.find((one) => one.id === city.id) : undefined;
  /** Whether the city is open: unknown (null) until the list is read; a city not listed isn't. */
  const cityOpen = cityList === null ? null : listed?.active === true;

  const zones = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null && cityOpen !== false,
  });
  const zoneList = zones.data?.data.items ?? null;
  const openIds = zoneList ? new Set(zoneList.map((zone) => zone.id)) : null;
  /** The zones chosen that are still open: one that closed since is dropped from the save. */
  const chosen = openIds ? selected.filter((id) => openIds.has(id)) : selected;
  const shown = zoneList ? zoneList.filter((zone) => matches(zone.name, search)) : [];
  const cityClosed = isRule(zones.error, "LOCALITY_NOT_ACTIVE") || zoneList?.length === 0;

  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const categoryList = categories.data?.data.items ?? null;
  const topCategories = categoryList?.filter((category) => category.parent_id === undefined) ?? null;
  const offeredIds = categoryList ? new Set(categoryList.map((category) => category.id)) : null;
  const chosenInterests = offeredIds ? interests.filter((id) => offeredIds.has(id)) : interests;

  /** The guest's zones apply to an account with none yet, in the guest's own city; the ones still
   * open, once the zones are read (null until then). */
  const restoring = restorable && guest !== null && city?.id === guest.locality.id;
  const restored =
    restoring && zoneList ? zoneList.filter((zone) => guest.zones.some((one) => one.id === zone.id)) : null;

  let shownStep: StepName = step;
  if ((step === "zones" || step === "restored") && cityClosed) shownStep = "inactive";
  else if (step === "restored" && (!restoring || restored?.length === 0)) shownStep = "zones";

  const clear = () => {
    setRefusal(undefined);
    setFailed(null);
  };

  /** Saves a change; answers whether the step can go on. `refused` handles a refusal on its merits
   * and answers whether it did. */
  async function save(
    change: MeChange | ZonesChange,
    action: Action,
    refused: (failure: Failure) => boolean,
  ): Promise<boolean> {
    try {
      const version = latest().version;
      const answer =
        "locality_id" in change ? await replaceMyZones(send, version, change) : await updateMe(send, version, change);
      keepMe(client, answer);
      return true;
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "versionConflict") {
        const fresh = await client
          .query({ queryKey: keys.me(), queryFn: meQuery(send), staleTime: 0, retry: false })
          .catch(() => null);
        if (fresh && holds(fresh.data, change)) return true;
        setRefusal(tb("prefs.conflict"));
        return false;
      }
      // A session the server ended signs the phone out (src/api/client.ts); the route then leaves.
      if (failure.kind === "signedOut") return false;
      if (refused(failure)) return false;
      setFailed({ kind: stoppedKind(failure), action });
      return false;
    }
  }

  /** Where step 1 leads for a city: the inactive city, the guest's choices, or the zones. */
  function onward(to: Place, isOpen: boolean) {
    setCitiesOpen(false);
    // The city stays the one chosen, whatever a later read of the cities says.
    setPicked(to);
    if (!isOpen) {
      setStep("inactive");
      return;
    }
    if (restorable && guest !== null && to.id === guest.locality.id) {
      setSelected(guest.zones.map((zone) => zone.id));
      setStep("restored");
      return;
    }
    setStep("zones");
  }

  async function saveName() {
    clear();
    const trimmed = name.trim();
    setNameError(trimmed === "" ? tb("prefs.nameMissing") : undefined);
    if (trimmed === "") return;
    setBusy(true);
    // The cities, if they haven't arrived yet: which city, and whether it's open, depends on them.
    let list = cityList;
    if (list === null) {
      try {
        list = (await client.query({ queryKey: keys.localities(), queryFn: localitiesQuery(send) })).data.items;
      } catch (error) {
        setBusy(false);
        setFailed({ kind: stoppedKind(failureOf(error)), action: "name" });
        return;
      }
    }
    const to = cityOf(list);
    setCityError(to ? undefined : tb("prefs.cityMissing"));
    if (!to) {
      setBusy(false);
      return;
    }
    if (trimmed !== (latest().display_name ?? "")) {
      const done = await save({ display_name: trimmed }, "name", (failure) => {
        if (failure.kind !== "invalid" || failure.param !== "display_name") return false;
        setNameError(tb("prefs.nameRefused"));
        return true;
      });
      if (!done) {
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    onward(to, list.find((one) => one.id === to.id)?.active === true);
  }

  async function saveZones() {
    clear();
    // Which zones are still open decides what's sent: nothing before they're read.
    if (!city || zoneList === null) return;
    if (chosen.length === 0) {
      setNone(true);
      return;
    }
    setBusy(true);
    const done = await save({ locality_id: city.id, zone_ids: chosen }, "zones", (failure) => {
      if (failure.kind !== "rule") return false;
      if (failure.code === "LOCALITY_NOT_ACTIVE") {
        void cities.refetch();
        setStep("inactive");
        return true;
      }
      if (failure.code === "ZONE_NOT_ACTIVE") {
        void zones.refetch();
        setRefusal(tb("prefs.zoneGone"));
        setStep("zones");
        return true;
      }
      return false;
    });
    setBusy(false);
    if (!done) return;
    setNone(false);
    setVia(shownStep === "restored" ? "restored" : "zones");
    setStep("interests");
  }

  async function saveInterests() {
    clear();
    if (sameSet(chosenInterests, latest().interest_category_ids)) {
      onLeave();
      return;
    }
    setBusy(true);
    const done = await save({ interest_category_ids: chosenInterests }, "interests", (failure) => {
      if (failure.kind !== "missing" || failure.param !== "interest_category_ids") return false;
      void categories.refetch();
      setRefusal(tb("prefs.interestGone"));
      return true;
    });
    setBusy(false);
    if (done) onLeave();
  }

  const retry: Record<Action, () => void> = {
    name: () => void saveName(),
    zones: () => void saveZones(),
    interests: () => void saveInterests(),
  };

  /** The panel for what stopped: a save first, then the read the step shows. */
  function stoppedFor(query: { error: unknown; data: unknown; refetch: () => unknown }): Stopped | null {
    if (failed) return { kind: failed.kind, retry: retry[failed.action] };
    if (query.data !== undefined || !query.error || isRule(query.error, "LOCALITY_NOT_ACTIVE")) return null;
    return {
      kind: stoppedKind(failureOf(query.error)),
      retry: () => {
        clear();
        void query.refetch();
      },
    };
  }

  function back() {
    // A save under way decides where the step goes once it's answered.
    if (busy) return;
    clear();
    setNone(false);
    if (shownStep === "name" && citiesOpen) setCitiesOpen(false);
    else if (shownStep === "name") onLeave();
    else if (shownStep === "interests") setStep(via);
    else setStep("name");
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => {
      sub.remove();
    };
  });

  const offline = !online;

  if (shownStep === "inactive") {
    const other = open.find((one) => one.id !== city?.id);
    return (
      <InactiveStep
        onBack={back}
        city={listed?.name ?? city?.name ?? ""}
        openCity={other?.name}
        onPick={
          other
            ? () => {
                clear();
                setPicked(other);
                onward(other, true);
              }
            : undefined
        }
        onBrowse={onLeave}
      />
    );
  }

  if (shownStep === "restored") {
    return (
      <RestoredStep
        onBack={back}
        stopped={stoppedFor(zones)}
        refusal={refusal}
        offline={offline}
        city={city?.name ?? ""}
        zones={restored?.map((zone) => zone.name) ?? null}
        onEdit={() => {
          if (busy) return;
          clear();
          setStep("zones");
        }}
        busy={busy}
        onContinue={() => void saveZones()}
      />
    );
  }

  if (shownStep === "zones") {
    return (
      <ZonesStep
        onBack={back}
        stopped={stoppedFor(zones)}
        refusal={refusal}
        offline={offline}
        city={city?.name ?? ""}
        zones={zoneList}
        selected={chosen}
        onToggle={(id) => {
          if (busy) return;
          setNone(false);
          setRefusal(undefined);
          setSelected((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]));
        }}
        search={search}
        onSearch={setSearch}
        shown={shown}
        none={none}
        busy={busy}
        onSave={() => void saveZones()}
      />
    );
  }

  if (shownStep === "interests") {
    return (
      <InterestsStep
        onBack={back}
        stopped={stoppedFor(categories)}
        refusal={refusal}
        offline={offline && !sameSet(chosenInterests, latest().interest_category_ids)}
        categories={topCategories}
        selected={chosenInterests}
        onToggle={(id) => {
          if (busy) return;
          setRefusal(undefined);
          setPicks(interests.includes(id) ? interests.filter((one) => one !== id) : [...interests, id]);
        }}
        busy={busy}
        onFinish={() => void saveInterests()}
        onSkip={onLeave}
      />
    );
  }

  return (
    <NameStep
      onBack={back}
      stopped={stoppedFor(cities)}
      refusal={refusal}
      offline={offline}
      name={name}
      onName={(text) => {
        setName(text);
        setNameError(undefined);
      }}
      nameError={nameError}
      cities={cityList}
      city={listed ?? (city ? { ...city, active: true } : null)}
      citiesOpen={citiesOpen}
      onCities={() => {
        if (busy) return;
        setCitiesOpen((now) => !now);
      }}
      onCity={(one) => {
        if (busy) return;
        setPicked(one);
        setCityError(undefined);
        setCitiesOpen(false);
      }}
      cityError={cityError}
      busy={busy}
      onContinue={() => void saveName()}
    />
  );
}
