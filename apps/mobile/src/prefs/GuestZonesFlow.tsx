// A guest's zones on this phone (spec §2: "Guests browse and choose temporary zones"; handoff 2's
// F10, "Modifier mes zones"): an active city and its open zones, kept on the phone by "Enregistrer
// mes zones" (src/prefs/guest.ts, `keepGuest`), then back to Moi, or to Accueil when
// the zones at its top opened them. Nothing is sent: no account, so
// no command (the reads are the public geography lists). B03 offers them back after sign-in.
// Leaving with changes asks first, as Mes préférences does (src/prefs/leave.ts), the question over
// the screen, which stays as it was beneath it.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { type Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { useFocusOnClose } from "../ui/a11y.ts";
import { GuestZones, LeaveQuestion, type ZonesEditor } from "../screens/MyPreferences.tsx";
import type { Stopped } from "../screens/Preferences.tsx";
import type { GuestChoices } from "./guest.ts";
import { useLeaveGuard } from "./leave.ts";
import { usePlaces } from "./places.ts";
import { failureOf, stoppedKind } from "./save.ts";
import { keepGuest } from "./scope.ts";
import { changeLines, type Choices } from "./words.ts";

export function GuestZonesFlow({
  guest,
  tabbed = true,
}: {
  guest: GuestChoices | null;
  /** Under the tabs (Moi), or over them (Accueil's zones). */
  tabbed?: boolean;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const places = usePlaces({ city: guest?.locality ?? null, zones: guest?.zones ?? [] });
  const [none, setNone] = useState(false);
  const [cityError, setCityError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const backRef = useRef<ComponentRef<typeof Pressable>>(null);

  const before: Choices = { name: "", city: guest?.locality ?? null, zones: guest?.zones ?? [] };
  const now: Choices = { name: "", city: places.city, zones: places.chosen };
  // A first choice counts as a change once a zone is ticked: the city alone, guessed as the only
  // active one, isn't the guest's doing.
  const lines = guest === null && now.zones.length === 0 ? [] : changeLines(before, now, true);
  const guard = useLeaveGuard(lines.length > 0, busy);
  useFocusOnClose(guard.asking, backRef);

  /** Where it was opened from, or, from its address alone, the page it belongs to. */
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(tabbed ? "/moi" : "/accueil");
  };
  async function save(): Promise<boolean> {
    setFailed(false);
    if (!places.city) {
      setCityError(tb("prefs.cityMissing"));
      return false;
    }
    if (places.zoneList === null) return false;
    if (places.chosen.length === 0) {
      setNone(true);
      return false;
    }
    setBusy(true);
    try {
      await keepGuest(client, { locality: places.city, zones: places.chosen });
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // A list never read: failed, or waiting for a connection the phone doesn't have.
  const readFailed = [places.cities, places.zones].find(
    (query) => query.data === undefined && (query.error || query.fetchStatus === "paused") && !places.cityClosed,
  );
  const listStopped: Stopped | null = readFailed
    ? {
        kind: readFailed.error ? stoppedKind(failureOf(readFailed.error)) : "offline",
        retry: () => void readFailed.refetch(),
      }
    : null;

  const editor: ZonesEditor = {
    cities: places.active,
    city: places.city ? { ...places.city, active: true } : null,
    open: places.open,
    onOpen: places.toggleOpen,
    onCity: (city) => {
      if (busy) return;
      setCityError(undefined);
      setNone(false);
      places.pickCity(city);
    },
    error: cityError,
    zones: places.zoneList,
    shown: places.shown,
    selected: places.chosen.map((zone) => zone.id),
    onToggle: (id) => {
      if (busy) return;
      setNone(false);
      places.toggle(id);
    },
    onAll: () => {
      if (busy) return;
      setNone(false);
      places.toggleAll();
    },
    search: places.search,
    onSearch: places.setSearch,
    cityClosed: places.cityClosed,
    noCity: places.active?.length === 0,
    none,
  };

  const screen = (
    <GuestZones
      tabbed={tabbed}
      onBack={back}
      backRef={backRef}
      listStopped={listStopped}
      // Keeping the choices on the phone failed (its storage refused them): said in words, the
      // choices still on the screen; nothing was sent, so no service is at fault.
      refusal={failed ? tb("settings.guestSaveFailed") : undefined}
      editor={editor}
      busy={busy}
      onSave={() => {
        void save().then((done) => {
          if (done) guard.leave(back);
        });
      }}
    />
  );

  return (
    <>
      <View style={guard.asking ? styles.hidden : styles.fill}>{screen}</View>
      {guard.asking ? (
        <LeaveQuestion
          tabbed={tabbed}
          header={tb("settings.guestHeader")}
          changed={{ zones: now.zones.map((zone) => zone.name) }}
          lines={lines}
          offline={false}
          busy={busy}
          onSave={() => {
            void save().then((done) => {
              if (done) guard.go();
              else guard.stay();
            });
          }}
          onDrop={guard.go}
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
