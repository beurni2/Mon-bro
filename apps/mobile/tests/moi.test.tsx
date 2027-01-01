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
  held,
  installFakeApi,
  ouaga,
  ouaga2000,
  patteDoie,
  pissy,
  pressBack,
  refusal,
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
  expect(screen.queryByTestId("settings-leave")).toBeNull();
  // The screen beneath stayed as it was: the zones still open, Ouaga 2000 still ticked.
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
  expect(screen.queryByTestId("settings-leave")).toBeNull();
  expect(checked(`settings-zone-${ouaga2000.id}`)).toBe(true);
});

test("Moi's tab pressed again with changes asks too", async () => {
  await openPreferences();
  await addOuaga2000();
  await fireEvent.press(screen.getByTestId("tab-moi"));
  expect(await screen.findByTestId("settings-leave")).toBeTruthy();
  expect(screen.getByText(added)).toBeTruthy();
});

test("no zone ticked: the reason over the button, and nothing sent", async () => {
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  for (const zone of [gounghin, pissy, patteDoie])
    await fireEvent.press(await screen.findByTestId(`settings-zone-${zone.id}`));
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("settings-save-error")).toBeTruthy();
  expect(writes()).toEqual([]);
});

test("as many zones as the city has: « Tout sélectionner » ticks them all and the save sends them all, then « Tout désélectionner »", async () => {
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  const all = await screen.findByTestId("settings-zones-all");
  expect(all).toHaveTextContent(/Tout sélectionner/u);
  // Under a search « tout » could mean two things: it isn't offered.
  await fireEvent.changeText(screen.getByTestId("settings-zones-search"), "ouaga");
  expect(screen.queryByTestId("settings-zones-all")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("settings-zones-search"), "");
  await fireEvent.press(screen.getByTestId("settings-zones-all"));
  for (const zone of [gounghin, ouaga2000, patteDoie, pissy]) expect(checked(`settings-zone-${zone.id}`)).toBe(true);
  expect(screen.getByText(tb("prefs.zonesCount", { count: 4 }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("settings-zones-all"));
  for (const zone of [gounghin, ouaga2000, patteDoie, pissy]) expect(checked(`settings-zone-${zone.id}`)).toBe(false);
  expect(screen.getByText(tb("prefs.zonesZero"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("settings-zones-search"), "pissy");
  expect(screen.getByText(tb("prefs.zonesZero"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("settings-zones-search"), "");
  await fireEvent.press(screen.getByTestId("settings-zones-all"));
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  const body = writes()[0]?.[2] as { zone_ids: string[] };
  expect([...body.zone_ids].sort()).toEqual([gounghin, ouaga2000, patteDoie, pissy].map((zone) => zone.id).sort());
});

test("offline: the save is disabled with the reason, F20's panel heads Mes préférences, and Accueil shows the last refresh in branch time", async () => {
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  expect(await screen.findByTestId(`settings-zone-${ouaga2000.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  // Nothing changed yet, and still nothing can be saved.
  expect(screen.getByText(tb("prefs.offlineReason"))).toBeTruthy();
  expect(screen.getByTestId("settings-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("settings-stale")).toBeTruthy();
  expect(screen.getByText(tb("home.lastRefresh", { when: "9 décembre à 8 h" }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`settings-zone-${ouaga2000.id}`));
  expect(screen.getByText(tb("settings.pending"))).toBeTruthy();
  expect(screen.getByTestId("settings-save").props.accessibilityState).toMatchObject({ disabled: true });

  await fireEvent.press(screen.getByTestId("tab-accueil"));
  expect(await screen.findByTestId("home-stale")).toBeTruthy();
  expect(screen.getByText(tb("home.offlineTitle"))).toBeTruthy();
  // The profile's answer came at 08:00 UTC, 8 h in Ouagadougou (FQ29's hours).
  expect(screen.getByText(tb("home.lastRefresh", { when: "9 décembre à 8 h" }))).toBeTruthy();
  expect(screen.getByLabelText(tb("home.lastRefresh", { when: "mercredi 9 décembre 2026 à 8 h" }))).toBeTruthy();
});

test("offline with the zones never read: the failure under Mes zones' card, the city kept, no zone made up; back online, the boxes", async () => {
  await openPreferences();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  expect(await screen.findByTestId("prefs-stopped")).toBeTruthy();
  expect(screen.getByText(tb("prefs.offlineTitle"))).toBeTruthy();
  // Nothing is being read, so nothing says « Chargement… »; the city is the profile's.
  expect(screen.queryByText(tb("prefs.loading"))).toBeNull();
  expect(screen.getByTestId("settings-city").props.accessibilityLabel).toBe("Ville, Ouagadougou");
  expect(screen.getByTestId("settings-city").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("settings-zones-search").props.editable).toBe(false);
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  expect(screen.getByText(tb("prefs.zonesCount", { count: 3 }))).toBeTruthy();
  // Right under the card, before the line on the next searches.
  const drawn = JSON.stringify(screen.toJSON());
  const at = [tb("prefs.zonesCount", { count: 3 }), '"prefs-stopped"', tb("settings.zonesInfo")].map((words) =>
    drawn.indexOf(words),
  );
  expect(at.every((index) => index >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((one, other) => one - other));

  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(await screen.findByTestId(`settings-zone-${ouaga2000.id}`)).toBeTruthy();
  expect(screen.queryByTestId("prefs-stopped")).toBeNull();
  expect(screen.getByTestId("settings-zones-search").props.editable).toBe(true);
  expect(writes()).toEqual([]);
});

test("Accueil greets by the first name and counts the profile's zones; online, no banner", async () => {
  signedIn();
  world.profile = ben();
  await renderRouter(app, { initialUrl: "/accueil" });
  expect(await screen.findByText(tb("home.greeting", { name: "Ben" }))).toBeTruthy();
  expect(screen.getByTestId("home-zones")).toHaveTextContent(/\S \+ 2\szones/u);
  expect(screen.queryByTestId("home-stale")).toBeNull();
});

test("the zones on Accueil open Mes préférences, and Back returns to Accueil, Moi as it was", async () => {
  signedIn();
  world.profile = ben();
  const router = await renderRouter(app, { initialUrl: "/accueil" });
  await fireEvent.press(await screen.findByTestId("home-zones"));
  expect(router.getPathname()).toBe("/mes-zones");
  expect(await screen.findByTestId("settings-edit-zones")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(router.getPathname()).toBe("/accueil");
  await fireEvent.press(await screen.findByTestId("home-zones"));
  await fireEvent.press(await screen.findByLabelText(tb("prefs.back")));
  expect(router.getPathname()).toBe("/accueil");
  await fireEvent.press(screen.getByTestId("tab-moi"));
  expect(await screen.findByTestId("me")).toBeTruthy();
});

test("a guest's zones on Accueil open the ones kept on this phone, and saving them returns to Accueil", async () => {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  const router = await renderRouter(app, { initialUrl: "/accueil" });
  expect(await screen.findByTestId("home-zones")).toHaveTextContent(gounghin.name, { exact: false });
  expect(screen.getByTestId("home-zones")).not.toHaveTextContent(/\+/u);
  await fireEvent.press(screen.getByTestId("home-zones"));
  expect(router.getPathname()).toBe("/mes-zones");
  await fireEvent.press(await screen.findByTestId(`guest-zone-${pissy.id}`));
  await fireEvent.press(screen.getByTestId("guest-zones-save"));
  expect(await screen.findByTestId("home-zones")).toHaveTextContent(/\S \+ 1\szone/u);
  expect(router.getPathname()).toBe("/accueil");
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
  await fireEvent.press(screen.getByTestId(`settings-zone-${pissy.id}`));
  world.openZones = world.openZones.filter((zone) => zone.id !== ouaga2000.id);
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByText(tb("prefs.zoneGone"))).toBeTruthy();
  await waitFor(() => {
    expect(screen.queryByTestId(`settings-zone-${ouaga2000.id}`)).toBeNull();
  });
  expect(world.profile.zones).toEqual([gounghin, pissy, patteDoie]);

  // Saved again: the zones still ticked, without the closed one, and Pissy still removed.
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  expect(writes().at(-1)).toEqual([
    "PUT /v1/me/zones",
    '"4"',
    { locality_id: ouaga.id, zone_ids: [gounghin.id, patteDoie.id] },
  ]);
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
  expect(await screen.findByTestId("home-zones")).toHaveTextContent(/\S \+ 1\szone/u);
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
  // A guest's zones are this phone's for now, not "habituelles".
  expect(await screen.findByText("Tu as ajouté Pissy à tes zones.")).toBeTruthy();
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

test("Mes préférences opened by a guest goes to Moi", async () => {
  const router = await renderRouter(app, { initialUrl: "/moi/preferences" });
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
});

test("a guest's zones opened signed in go to Mes préférences", async () => {
  signedIn();
  world.profile = ben();
  const router = await renderRouter(app, { initialUrl: "/moi/zones" });
  expect(await screen.findByTestId("settings")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi/preferences");
});

test("Mes préférences opened by a link: its chevron goes back to Moi", async () => {
  signedIn();
  world.profile = ben();
  const router = await renderRouter(app, { initialUrl: "/moi/preferences" });
  expect(await screen.findByTestId("settings")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
});

test("an archived zone and nothing else changed: Enregistrer sends Mes zones as they stand once, and the notice goes", async () => {
  signedIn();
  world.profile = { ...ben(), archived_zones: [ouaga2000] };
  world.openZones = world.openZones.filter((zone) => zone.id !== ouaga2000.id);
  const router = await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-preferences"));
  expect(await screen.findByTestId("settings-archived")).toBeTruthy();
  // Nothing to ask about on leaving: the archived zone is Studio's change, not the person's.
  expect(screen.queryByText(tb("settings.pending"))).toBeNull();

  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  expect(writes()).toEqual([
    ["PUT /v1/me/zones", '"4"', { locality_id: ouaga.id, zone_ids: [gounghin.id, pissy.id, patteDoie.id] }],
  ]);
  expect(world.profile.archived_zones).toEqual([]);
  expect(screen.queryByTestId("settings-archived")).toBeNull();

  // Nothing left to send.
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(writes()).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
});

test("Android's Back while Enregistrer et quitter is saving does nothing; the save then leaves", async () => {
  const router = await openPreferences();
  await addOuaga2000();
  const put = held();
  reply("PUT /v1/me/zones", put.reply);
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  await fireEvent.press(await screen.findByTestId("settings-leave-save"));

  expect(await pressBack()).toBe(true);
  // The question's chevron, then its own button, disabled.
  for (const stay of screen.getAllByLabelText(tb("settings.leaveStay"))) await fireEvent.press(stay);
  expect(screen.getByTestId("settings-leave")).toBeTruthy();

  await put.release();
  expect(await screen.findByTestId("me")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
  expect(writes()).toHaveLength(1);
});

test("the chevron while Enregistrer mes préférences is saving does nothing, and asks nothing", async () => {
  const router = await openPreferences();
  await addOuaga2000();
  const put = held();
  reply("PUT /v1/me/zones", put.reply);
  await fireEvent.press(screen.getByTestId("settings-save"));
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(screen.queryByTestId("settings-leave")).toBeNull();
  expect(router.getPathname()).toBe("/moi/preferences");

  await put.release();
  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi/preferences");
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("me")).toBeTruthy();
});

test("the profile changed on another phone: said, and the first name typed stays", async () => {
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-name"));
  await fireEvent.changeText(screen.getByTestId("settings-name-field"), "Benjamin");
  world.profile = { ...world.profile, display_name: "Ben B.", version: 5 };
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByText(tb("prefs.conflict"))).toBeTruthy();
  expect(screen.getByTestId("settings-name-field").props.value).toBe("Benjamin");
  expect(world.profile.display_name).toBe("Ben B.");
});

test("a first name the service refuses: said under the field", async () => {
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-name"));
  await fireEvent.changeText(screen.getByTestId("settings-name-field"), "Ben 70 00 00 27");
  reply("PATCH /v1/me", refusal(422, "INVALID_REQUEST", { param: "display_name" }));
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByText(tb("prefs.nameRefused"))).toBeTruthy();
  expect(world.profile.display_name).toBe("Ben");
});

test("the first name saved but the zones not: Réessayer sends only the zones, at the new version", async () => {
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-name"));
  await fireEvent.changeText(screen.getByTestId("settings-name-field"), "Benjamin");
  await addOuaga2000();
  reply("PUT /v1/me/zones", refusal(503, "SERVICE_UNAVAILABLE"));
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("prefs-stopped")).toBeTruthy();
  expect(screen.getByText(tb("prefs.unavailableBody"))).toBeTruthy();

  await fireEvent.press(screen.getByTestId("prefs-retry"));
  expect(await screen.findByTestId("settings-saved")).toBeTruthy();
  const zones = { locality_id: ouaga.id, zone_ids: [gounghin.id, pissy.id, patteDoie.id, ouaga2000.id] };
  expect(writes()).toEqual([
    ["PATCH /v1/me", '"4"', { display_name: "Benjamin" }],
    ["PUT /v1/me/zones", '"5"', zones],
    ["PUT /v1/me/zones", '"5"', zones],
  ]);
});

test("the city closed before the save: said, and the cities read again (none open now)", async () => {
  await openPreferences();
  await addOuaga2000();
  world.open = { [ouaga.id]: false, [bobo.id]: false };
  await fireEvent.press(screen.getByTestId("settings-save"));
  expect(await screen.findByTestId("prefs-refusal")).toHaveTextContent(tb("settings.cityClosed"));
  expect(await screen.findByTestId("settings-no-city")).toBeTruthy();
  expect(world.profile.zones).toEqual([gounghin, pissy, patteDoie]);
});

test("Modifier mes zones offline with the lists never read: the offline panel, not a wait without end", async () => {
  await openPreferences();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  expect(await screen.findByTestId("prefs-stopped")).toBeTruthy();
  expect(screen.getByText(tb("prefs.offlineTitle"))).toBeTruthy();
});

test("another city whose zones the service can't give: the save is held with when to try again, then the boxes free it", async () => {
  world.open = { [ouaga.id]: true, [bobo.id]: true };
  await openPreferences();
  await fireEvent.press(screen.getByTestId("settings-edit-zones"));
  expect(await screen.findByTestId(`settings-zone-${ouaga2000.id}`)).toBeTruthy();
  const down = () => refusal(503, "SERVICE_UNAVAILABLE");
  reply("GET /v1/zones", down(), down(), down());
  await fireEvent.press(screen.getByTestId("settings-city"));
  await fireEvent.press(await screen.findByTestId(`settings-city-${bobo.id}`));
  expect(await screen.findByTestId("prefs-stopped", {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getByText(tb("prefs.unavailableTitle"))).toBeTruthy();
  expect(screen.getByTestId("settings-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText(tb("prefs.readUnavailableBody"))).toBeTruthy();

  await fireEvent.press(screen.getByTestId("prefs-retry"));
  await waitFor(() => {
    expect(screen.queryByTestId("prefs-stopped")).toBeNull();
    expect(screen.getByTestId("settings-save").props.accessibilityState).toMatchObject({ disabled: false });
  });
  expect(writes()).toEqual([]);
}, 15_000);

test("a guest offline with nothing read yet: no city to press, the save held with its reason, no refusal", async () => {
  // The first try fails, and the phone goes offline before the next: the read waits, with no error.
  reply("GET /v1/localities", new TypeError("Network request failed"));
  await renderRouter(app, { initialUrl: "/moi/zones" });
  expect(await screen.findByTestId("guest-zones")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("prefs-stopped", {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getByTestId("guest-city").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.queryByText(tb("prefs.loading"))).toBeNull();
  expect(screen.getByTestId("guest-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText(tb("prefs.readOfflineBody"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("guest-zones-save"));
  expect(screen.queryByText(tb("prefs.cityMissing"))).toBeNull();
}, 15_000);

test("Enregistrer et quitter that fails: the question closes on the screen as it was, with the panel", async () => {
  const router = await openPreferences();
  await addOuaga2000();
  reply("PUT /v1/me/zones", refusal(503, "SERVICE_UNAVAILABLE"));
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  await fireEvent.press(await screen.findByTestId("settings-leave-save"));
  expect(await screen.findByTestId("prefs-stopped")).toBeTruthy();
  expect(screen.queryByTestId("settings-leave")).toBeNull();
  expect(router.getPathname()).toBe("/moi/preferences");
  expect(checked(`settings-zone-${ouaga2000.id}`)).toBe(true);
});

test("Accueil's Réessayer asks the network even when the phone says it's offline", async () => {
  signedIn();
  world.profile = ben();
  await renderRouter(app, { initialUrl: "/accueil" });
  expect(await screen.findByText(tb("home.greeting", { name: "Ben" }))).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(screen.getByTestId("home-stale")).toBeTruthy();
  const before = sent("GET", "/v1/me").length;
  await fireEvent.press(screen.getByTestId("home-retry"));
  await waitFor(() => {
    expect(sent("GET", "/v1/me").length).toBe(before + 1);
  });
});

test("a guest's zones the phone can't keep: said in words, the choices still on the screen", async () => {
  await renderRouter(app, { initialUrl: "/moi/zones" });
  await fireEvent.press(await screen.findByTestId(`guest-zone-${gounghin.id}`));
  jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(new Error("full"));
  await fireEvent.press(screen.getByTestId("guest-zones-save"));
  expect(await screen.findByText(tb("settings.guestSaveFailed"))).toBeTruthy();
  expect(screen.queryByTestId("prefs-stopped")).toBeNull();
  expect(checked(`guest-zone-${gounghin.id}`)).toBe(true);
});
