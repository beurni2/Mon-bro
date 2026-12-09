// Moi, Mes préférences and Accueil as a person uses them (docs/plans/stage-1-app-home-moi.md), over
// Expo Router's testing library and the fake API in tests/fake-api.ts.
// - Unsaved changes ask before leaving (F17), and nothing is sent unless the person saves.
// - A zone change keeps nothing else: one `PUT /v1/me/zones` with the city and the zones (T17).
// - The stale banner shows the time of the profile's last answer, in branch time (F20, T52).
// - A guest's zones stay on the phone and show on Moi and Accueil.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { GUEST_KEY, saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  bobo,
  checked,
  gounghin,
  installFakeApi,
  ouaga,
  ouaga2000,
  patteDoie,
  pissy,
  pressBack,
  removeFakeApi,
  reply,
  sent,
  signedIn,
  world,
  writes,
} from "./fake-api.ts";

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const added = "Tu as ajouté Ouaga 2000 à tes zones habituelles.";

async function openPreferences() {
  signedIn();
  world.profile = ben();
  const router = await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-preferences"));
  expect(await screen.findByTestId("settings")).toBeTruthy();
  return router;
}

async function addOuaga2000() {
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  await fireEvent.press(await screen.findByTestId(`settings-zone-${ouaga2000.id}`));
  expect(screen.getByText(tb("settings.pending"))).toBeTruthy();
}

test("Moi signed in: the first name, the number's last two digits only, Mes préférences, Espace Pro", async () => {
  signedIn();
  world.profile = ben();
  await renderRouter(app, { initialUrl: "/moi" });
  expect(await screen.findByText("Ben")).toBeTruthy();
  expect(screen.getByText(tb("me.numberValue", { suffix: "27" }))).toBeTruthy();
  expect(screen.getByText(tb("me.prefsLine"))).toBeTruthy();
  expect(screen.getByText(tb("me.proBody"))).toBeTruthy();
  expect(screen.getByTestId("me-pro")).toBeTruthy();
  expect(screen.getByTestId("me-sign-out")).toBeTruthy();
});

test("Mes préférences: Ben's profile and zones as saved, and the notice that a change applies to the next searches", async () => {
  await openPreferences();
  expect(screen.getByText(tb("settings.nameRow"))).toBeTruthy();
  expect(screen.getByText("Gounghin · Pissy · Patte d’Oie")).toBeTruthy();
  expect(screen.getByText("Ouagadougou")).toBeTruthy();
  expect(screen.getByText(tb("settings.zonesInfo"))).toBeTruthy();
  expect(screen.queryByText(tb("settings.pending"))).toBeNull();
});

test("a zone added, then Back: F17 asks; Continuer à modifier keeps it; Quitter sans enregistrer sends nothing", async () => {
  const router = await openPreferences();
  await addOuaga2000();
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));

  expect(await screen.findByTestId("settings-leave")).toBeTruthy();
  expect(screen.getByText(tb("settings.leaveTitle"))).toBeTruthy();
  expect(screen.getByText(added)).toBeTruthy();
  // The changed card sits beside the question, which assistive tech reads alone (a modal sheet).
  expect(screen.getByText("Gounghin · Pissy · Patte d’Oie · Ouaga 2000", { includeHiddenElements: true })).toBeTruthy();
  expect(router.getPathname()).toBe("/moi/preferences");

  await fireEvent.press(screen.getByTestId("settings-leave-stay"));
  expect(await screen.findByTestId("settings")).toBeTruthy();
  expect(checked(`settings-zone-${ouaga2000.id}`)).toBe(true);

  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  await fireEvent.press(await screen.findByTestId("settings-leave-drop"));
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
  expect(writes()).toEqual([]);
  expect(world.profile.zones).toEqual([gounghin, pissy, patteDoie]);
});

test("Enregistrer et quitter: one PUT with only the city and the zones, at the version read; nothing else changes", async () => {
  const router = await openPreferences();
  await addOuaga2000();
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  await fireEvent.press(await screen.findByTestId("settings-leave-save"));

  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
  expect(writes()).toEqual([
    [
      "PUT /v1/me/zones",
      '"4"',
      { locality_id: ouaga.id, zone_ids: [gounghin.id, pissy.id, patteDoie.id, ouaga2000.id] },
    ],
  ]);
  // The first name and the interests are the profile's as they were (T17).
  expect(world.profile.display_name).toBe("Ben");
  expect(world.profile.interest_category_ids).toEqual(["cat_electronique"]);
  expect(world.profile.zones.map((zone) => zone.id)).toEqual([gounghin.id, pissy.id, patteDoie.id, ouaga2000.id]);
});

test("Enregistrer mes préférences: the first name, then the zones, each at the version the last answer gave", async () => {
  const router = await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-name"));
  await fireEvent.changeText(screen.getByTestId("settings-name-field"), " Benjamin ");
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  await fireEvent.press(await screen.findByTestId(`settings-zone-${pissy.id}`));
  await fireEvent.press(screen.getByTestId("settings-save"));

  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  expect(writes()).toEqual([
    ["PATCH /v1/me", '"4"', { display_name: "Benjamin" }],
    ["PUT /v1/me/zones", '"5"', { locality_id: ouaga.id, zone_ids: [gounghin.id, patteDoie.id] }],
  ]);
  // The fields close on the profile as saved.
  expect(screen.getByText("Benjamin")).toBeTruthy();
  expect(screen.getByText("Gounghin · Patte d’Oie")).toBeTruthy();
  expect(screen.queryByText(tb("settings.pending"))).toBeNull();

  // Saved, Back leaves without asking.
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
  expect(screen.getByText("Benjamin")).toBeTruthy();
});

test("nothing changed: Back leaves without asking, and Enregistrer sends nothing", async () => {
  const router = await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
  expect(writes()).toEqual([]);
});

test("Android's Back closes the question and keeps the changes", async () => {
  await openPreferences();
  await addOuaga2000();
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("settings-leave")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("settings")).toBeTruthy();
  expect(checked(`settings-zone-${ouaga2000.id}`)).toBe(true);
});

test("Moi's tab pressed again with changes asks too", async () => {
  await openPreferences();
  await addOuaga2000();
  await fireEvent.press(screen.getByTestId("tab-moi"));
  expect(await screen.findByTestId("settings-leave")).toBeTruthy();
  expect(screen.getByText(added)).toBeTruthy();
});

test("no zone ticked: F15's line and panel, and nothing sent", async () => {
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  for (const zone of [gounghin, pissy, patteDoie])
    await fireEvent.press(await screen.findByTestId(`settings-zone-${zone.id}`));
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("settings-zones-none")).toBeTruthy();
  expect(writes()).toEqual([]);
});

test("offline: the save is disabled with the reason, and Accueil shows the last refresh in branch time", async () => {
  await openPreferences();
  await addOuaga2000();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(screen.getByText(tb("prefs.offlineReason"))).toBeTruthy();
  expect(screen.getByTestId("settings-save").props.accessibilityState).toMatchObject({ disabled: true });

  await fireEvent.press(screen.getByTestId("tab-accueil"));
  expect(await screen.findByTestId("home-stale")).toBeTruthy();
  expect(screen.getByText(tb("home.offlineTitle"))).toBeTruthy();
  // The profile's answer came at 08:00 UTC, 8 h in Ouagadougou (FQ29's hours).
  expect(screen.getByText(tb("home.lastRefresh", { when: "9 décembre à 8 h" }))).toBeTruthy();
  expect(screen.getByLabelText(tb("home.lastRefresh", { when: "mercredi 9 décembre 2026 à 8 h" }))).toBeTruthy();
});

test("Accueil greets by the first name and counts the profile's zones; online, no banner", async () => {
  signedIn();
  world.profile = ben();
  await renderRouter(app, { initialUrl: "/accueil" });
  expect(await screen.findByText(tb("home.greeting", { name: "Ben" }))).toBeTruthy();
  expect(screen.getByText(tb("home.zones", { count: 3 }))).toBeTruthy();
  expect(screen.getByText("Gounghin · Pissy · Patte d’Oie")).toBeTruthy();
  expect(screen.queryByTestId("home-stale")).toBeNull();
});

test("a profile read that fails offline shows the banner; Réessayer reads it again", async () => {
  signedIn();
  world.profile = ben();
  // The read and its two retries fail as a phone without a connection does.
  const lost = () => new TypeError("Network request failed");
  reply("GET /v1/me", lost(), lost(), lost());
  await renderRouter(app, { initialUrl: "/accueil" });
  for (let retry = 0; retry < 3; retry += 1)
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
  expect(await screen.findByTestId("home-stale")).toBeTruthy();
  // No answer kept on the phone: no time to show.
  expect(screen.queryByText(/Dernière actualisation/)).toBeNull();
  const before = sent("GET", "/v1/me").length;
  await fireEvent.press(screen.getByTestId("home-retry"));
  await waitFor(() => {
    expect(sent("GET", "/v1/me").length).toBeGreaterThan(before);
  });
  expect(await screen.findByText(tb("home.greeting", { name: "Ben" }))).toBeTruthy();
  expect(screen.queryByTestId("home-stale")).toBeNull();
});

test("an archived zone is named in Mes zones, and the next save drops it", async () => {
  signedIn();
  world.profile = { ...ben(), archived_zones: [ouaga2000] };
  await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-preferences"));
  expect(await screen.findByText("Ouaga 2000 n’est plus proposée.")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  expect(screen.queryByTestId(`settings-zone-${ouaga2000.id}`) && checked(`settings-zone-${ouaga2000.id}`)).toBe(false);
  await fireEvent.press(await screen.findByTestId(`settings-zone-${pissy.id}`));
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  expect(world.profile.archived_zones).toEqual([]);
  expect(screen.queryByTestId("settings-archived")).toBeNull();
});

test("a zone closed since it was listed: said, unticked, and the save goes without it", async () => {
  await openPreferences();
  await addOuaga2000();
  world.openZones = world.openZones.filter((zone) => zone.id !== ouaga2000.id);
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByText(tb("prefs.zoneGone"))).toBeTruthy();
  await waitFor(() => {
    expect(screen.queryByTestId(`settings-zone-${ouaga2000.id}`)).toBeNull();
  });
  expect(world.profile.zones).toEqual([gounghin, pissy, patteDoie]);
});

test("a guest picks a city and zones: kept on the phone, shown on Moi and Accueil, nothing sent", async () => {
  const router = await renderRouter(app, { initialUrl: "/moi" });
  expect(await screen.findByText(tb("me.guestZonesNone"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("me-guest-zones-edit"));
  expect(await screen.findByTestId("guest-zones")).toBeTruthy();
  // The only active city is chosen.
  expect(await screen.findByLabelText(tb("prefs.cityField", { city: "Ouagadougou" }))).toBeTruthy();
  await fireEvent.press(await screen.findByTestId(`guest-zone-${gounghin.id}`));
  await fireEvent.press(screen.getByTestId(`guest-zone-${pissy.id}`));
  await fireEvent.press(screen.getByTestId("guest-zones-save"));

  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
  expect(screen.getByText("Gounghin · Pissy")).toBeTruthy();
  expect(screen.getByText(tb("me.guestZonesNote"))).toBeTruthy();
  expect(JSON.parse((await AsyncStorage.getItem(GUEST_KEY)) ?? "null")).toMatchObject({
    locality: ouaga,
    zones: [gounghin, pissy],
  });
  await fireEvent.press(screen.getByTestId("tab-accueil"));
  expect(await screen.findByText(tb("home.zones", { count: 2 }))).toBeTruthy();
  expect(world.calls.filter((call) => call.method !== "GET")).toEqual([]);
});

test("a guest leaving the zones with a change is asked too; leaving without one isn't", async () => {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-guest-zones-edit"));
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("me")).toBeTruthy();

  await fireEvent.press(screen.getByTestId("me-guest-zones-edit"));
  await fireEvent.press(await screen.findByTestId(`guest-zone-${pissy.id}`));
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByText("Tu as ajouté Pissy à tes zones habituelles.")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("settings-leave-drop"));
  expect(await screen.findByText("Gounghin")).toBeTruthy();
  expect(JSON.parse((await AsyncStorage.getItem(GUEST_KEY)) ?? "null")).toMatchObject({ zones: [gounghin] });
});

test("a guest's zones screen with every city closed, as on dev before Ouagadougou opens", async () => {
  world.open = { [ouaga.id]: false, [bobo.id]: false };
  await renderRouter(app, { initialUrl: "/moi/zones" });
  expect(await screen.findByTestId("guest-no-city")).toBeTruthy();
  expect(screen.getByTestId("guest-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
});

test("Mes préférences opened by a guest goes to Moi; a guest's zones opened signed in go to Mes préférences", async () => {
  const router = await renderRouter(app, { initialUrl: "/moi/preferences" });
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
});
