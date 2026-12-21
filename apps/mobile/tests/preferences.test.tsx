// B03 and the launch as a person moves through them (docs/plans/stage-1-app-preferences.md), over
// Expo Router's testing library and the fake API in tests/fake-api.ts, which keeps one profile the
// way the contract describes it.
// - The destination survives sign-in and B03 (T19).
// - No zone can't continue (F15), and nothing is sent.
// - The guest's zones come back once (B01 / Invité de retour, F13), never to the next account.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter, waitFor } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { GUEST_KEY, saveGuestChoices } from "../src/prefs/guest.ts";
import {
  answer,
  app,
  bobo,
  checked,
  gounghin,
  installFakeApi,
  newAccount,
  ouaga,
  patteDoie,
  pissy,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  signedIn,
  signInThroughB02,
  world,
  ZONES,
} from "./fake-api.ts";

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

// The file's first test renders the whole app for the first time, sign-in and B03's three steps:
// 1.5 s in the session, but past Jest's 5 s on a slow `ci` runner (run 49941726502, job node, 00:34
// UTC on 2026-12-17, a commit touching no app file). Its own limit, three times the default.
test("the destination survives sign-in and B03: from Moi, through B03's three steps, back to Moi", async () => {
  const router = await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-sign-in"));
  await signInThroughB02();

  // Step 1: the only open city is chosen; a name is needed.
  expect(await screen.findByTestId("prefs-name")).toBeTruthy();
  expect(router.getPathname()).toBe("/preferences");
  expect(screen.getByText(tb("prefs.step", { step: 1 }))).toBeTruthy();
  expect(await screen.findByLabelText(tb("prefs.cityField", { city: "Ouagadougou" }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-continue"));
  expect(screen.getByText(tb("prefs.nameMissing"))).toBeTruthy();
  expect(sent("PATCH", "/v1/me")).toEqual([]);
  await fireEvent.changeText(screen.getByTestId("prefs-name-field"), "  Awa ");
  await fireEvent.press(screen.getByTestId("prefs-continue"));

  // Step 2: the city's open zones.
  expect(await screen.findByTestId("prefs-zones")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-zone-zone_gounghin"));
  await fireEvent.press(screen.getByTestId("prefs-zone-zone_pissy"));
  expect(screen.getByText(tb("prefs.zonesCount", { count: 2 }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));

  // Step 3: optional; skipping saves nothing.
  expect(await screen.findByTestId("prefs-interests")).toBeTruthy();
  expect(screen.queryByText("Téléviseurs")).toBeNull();
  await fireEvent.press(screen.getByTestId("prefs-skip"));

  expect(await screen.findByTestId("me-sign-out")).toBeTruthy();
  expect(router.getPathname()).toBe("/moi");
  expect(sent("PATCH", "/v1/me").map(({ ifMatch, body }) => [ifMatch, body])).toEqual([
    ['"1"', { display_name: "Awa" }],
  ]);
  expect(sent("PUT", "/v1/me/zones").map(({ ifMatch, body }) => [ifMatch, body])).toEqual([
    ['"2"', { locality_id: ouaga.id, zone_ids: ["zone_gounghin", "zone_pissy"] }],
  ]);
  expect(world.profile.profile_complete).toBe(true);
  // Back goes through the tabs' own history, never into B03 or sign-in.
  await testRouter.back("/accueil");
  expect(router.getPathname()).toBe("/accueil");
  expect(testRouter.canGoBack()).toBe(false);
}, 15_000);

test("a complete profile lands at the destination with no B03, and the guest's choices on the phone go", async () => {
  world.profile = { ...newAccount(), display_name: "Ben", locality: ouaga, zones: [gounghin], profile_complete: true };
  await saveGuestChoices({ locality: ouaga, zones: [pissy] });
  const router = await renderRouter(app, { initialUrl: "/connexion?next=/bons-plans" });
  await signInThroughB02();
  expect(await screen.findByTestId("plans")).toBeTruthy();
  expect(router.getPathname()).toBe("/bons-plans");
  expect(screen.queryByTestId("prefs-name")).toBeNull();
  expect(await AsyncStorage.getItem(GUEST_KEY)).toBeNull();
});

test("a destination the app doesn't have lands on Accueil", async () => {
  world.profile = { ...newAccount(), display_name: "Ben", locality: ouaga, zones: [gounghin], profile_complete: true };
  const router = await renderRouter(app, { initialUrl: "/connexion?next=https://example.com" });
  await signInThroughB02();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(router.getPathname()).toBe("/accueil");
});

test("a profile that can't be read lands at the destination; the tabs offer B03 once it answers, once", async () => {
  reply("GET /v1/me", new TypeError("Network request failed"));
  const router = await renderRouter(app, { initialUrl: "/connexion" });
  await signInThroughB02();
  // Accueil, then B03 over it once the tabs' read answers incomplete.
  expect(await screen.findByTestId("prefs-name")).toBeTruthy();
  expect(router.getPathname()).toBe("/preferences");
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(router.getPathname()).toBe("/accueil");
  // Left, it isn't offered again in this session and launch, whatever the tabs read.
  await fireEvent.press(screen.getByTestId("tab-moi"));
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  });
  expect(screen.queryByTestId("prefs-name")).toBeNull();
});

test("a signed-in buyer whose profile is incomplete gets B03 over the tabs at launch; leaving it goes back to them", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  const router = await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByTestId("prefs-name")).toBeTruthy();
  expect(screen.getByTestId("prefs-name-field").props.value).toBe("Awa");
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(router.getPathname()).toBe("/accueil");
});

test("no zone can't continue: F15's line and panel, and nothing sent", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  await renderRouter(app, { initialUrl: "/preferences?next=/moi" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-zones")).toBeTruthy();
  expect(screen.queryByText(tb("prefs.zonesCountOne"))).toBeNull();
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(screen.getByText(tb("prefs.zonesNone"))).toBeTruthy();
  expect(screen.getByTestId("prefs-zones-none")).toBeTruthy();
  expect(screen.getByText(tb("prefs.zonesNoneTitle"))).toBeTruthy();
  expect(sent("PUT", "/v1/me/zones")).toEqual([]);
  // A zone ticked clears the refusal, and the save goes.
  await fireEvent.press(screen.getByTestId("prefs-zone-zone_patte_doie"));
  expect(screen.queryByTestId("prefs-zones-none")).toBeNull();
  expect(screen.getByText(tb("prefs.zonesCountOne"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(await screen.findByTestId("prefs-interests")).toBeTruthy();
  expect(sent("PUT", "/v1/me/zones")).toHaveLength(1);
});

test("the guest's zones come back once: welcomed back, restored after sign-in, saved, then gone", async () => {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin, pissy, patteDoie] });
  const first = await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByText(tb("welcome.returningTitle"))).toBeTruthy();
  expect(screen.getByText("Ouagadougou · Gounghin, Pissy et Patte d’Oie")).toBeTruthy();
  expect(screen.getByText(tb("welcome.resume"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("welcome-sign-in"));
  await signInThroughB02();

  // Taken from the phone as B03 opens: offered to this account only.
  await fireEvent.changeText(await screen.findByTestId("prefs-name-field"), "Awa");
  expect(await AsyncStorage.getItem(GUEST_KEY)).toBeNull();
  await fireEvent.press(screen.getByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-restored")).toBeTruthy();
  expect(screen.getByText(tb("prefs.restoredSummary", { city: "Ouagadougou", count: 3 }))).toBeTruthy();
  expect(screen.getByText("Gounghin · Patte d’Oie · Pissy")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-restored-continue"));
  expect(await screen.findByTestId("prefs-interests")).toBeTruthy();
  expect(sent("PUT", "/v1/me/zones").map(({ body }) => body)).toEqual([
    { locality_id: ouaga.id, zone_ids: ["zone_gounghin", "zone_pissy", "zone_patte_doie"] },
  ]);
  // Back from the interests returns to the restored choices, not to a step the buyer never saw.
  await pressBack();
  expect(await screen.findByTestId("prefs-restored")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-restored-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-finish"));
  expect(await screen.findByTestId("home")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("tab-moi"));
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  await first.unmount();

  // Signed out, the phone holds no choices: a new guest.
  await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByText(tb("welcome.browse"))).toBeTruthy();
  expect(screen.queryByText(tb("welcome.returningTitle"))).toBeNull();
});

test("the guest's zones still open are the ones restored; with none left, step 2 as usual", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  world.openZones = ZONES.filter((zone) => zone.id !== "zone_pissy");
  await saveGuestChoices({ locality: ouaga, zones: [pissy] });
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-zones")).toBeTruthy();
  expect(screen.queryByTestId("prefs-zone-zone_pissy")).toBeNull();
  expect(screen.queryByText(tb("prefs.zonesCountOne"))).toBeNull();
});

test("choices from another API on the phone are never offered", async () => {
  await AsyncStorage.setItem(
    GUEST_KEY,
    JSON.stringify({ api: "https://elsewhere.example", locality: ouaga, zones: [gounghin] }),
  );
  await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByText(tb("welcome.browse"))).toBeTruthy();
  expect(screen.queryByText(tb("welcome.returningTitle"))).toBeNull();
});

test("an inactive city: F14, then the open city in one tap, or back to browsing", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  const router = await renderRouter(app, { initialUrl: "/preferences?next=/recherches" });
  await screen.findByLabelText(tb("prefs.cityField", { city: "Ouagadougou" }));
  await fireEvent.press(screen.getByTestId("prefs-city"));
  expect(screen.getByLabelText(`Bobo-Dioulasso, ${tb("prefs.cityInactive")}`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`prefs-city-${bobo.id}`));
  await fireEvent.press(screen.getByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-inactive")).toBeTruthy();
  expect(screen.getByText("Bobo-Dioulasso")).toBeTruthy();
  // Nothing asks for a closed city's zones.
  expect(sent("GET", "/v1/zones").filter((call) => call.query.includes(bobo.id))).toEqual([]);

  await fireEvent.press(screen.getByText(tb("prefs.inactivePick", { city: "Ouagadougou" })));
  expect(await screen.findByTestId("prefs-zones")).toBeTruthy();
  expect(screen.getByText(tb("prefs.zonesCity", { city: "Ouagadougou" }))).toBeTruthy();

  await pressBack();
  await fireEvent.press(await screen.findByTestId("prefs-city"));
  await fireEvent.press(screen.getByTestId(`prefs-city-${bobo.id}`));
  await fireEvent.press(screen.getByTestId("prefs-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-browse"));
  expect(router.getPathname()).toBe("/recherches");
});

test("with every city closed, as on dev before Ouagadougou opens: F14 without a city to choose", async () => {
  signedIn();
  world.open = { [ouaga.id]: false, [bobo.id]: false };
  world.profile = { ...newAccount(), display_name: "Awa", locality: ouaga };
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-inactive")).toBeTruthy();
  expect(screen.queryByTestId("prefs-inactive-pick")).toBeNull();
});

test("a city that closes after the list was read: the zones' LOCALITY_NOT_ACTIVE shows F14", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  reply("GET /v1/zones", refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" }));
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-inactive")).toBeTruthy();
});

test("Back on step 2 returns to step 1; Back on step 1 leaves B03 for the destination", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  const router = await renderRouter(app, { initialUrl: "/preferences?next=/bons-plans" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-zones")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("prefs-name")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(tb("prefs.back")));
  expect(await screen.findByTestId("plans")).toBeTruthy();
  expect(router.getPathname()).toBe("/bons-plans");
  expect(screen.queryByTestId("prefs-name")).toBeNull();
});

test("a save retried after its answer was lost finds the change made and goes on", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-zone-zone_gounghin"));
  // The server saves, but its answer never arrives.
  const lost = answer("PUT", "/v1/me/zones", new URLSearchParams(), '"1"', {
    locality_id: ouaga.id,
    zone_ids: ["zone_gounghin"],
  });
  expect(lost.status).toBe(200);
  reply("PUT /v1/me/zones", new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(await screen.findByTestId("prefs-stopped")).toBeTruthy();
  expect(screen.getByText(tb("prefs.offlineTitle"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-retry"));
  expect(await screen.findByTestId("prefs-interests")).toBeTruthy();
  expect(sent("PUT", "/v1/me/zones").map(({ ifMatch }) => ifMatch)).toEqual(['"1"', '"1"']);
});

test("a profile changed on another phone: the choices stay, the screen says so, and the next save sends its version", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-zone-zone_gounghin"));
  world.profile = { ...world.profile, interest_category_ids: ["cat_alimentation"], version: 2 };
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(await screen.findByText(tb("prefs.conflict"))).toBeTruthy();
  expect(checked("prefs-zone-zone_gounghin")).toBe(true);
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(await screen.findByTestId("prefs-interests")).toBeTruthy();
  expect(sent("PUT", "/v1/me/zones").map(({ ifMatch }) => ifMatch)).toEqual(['"1"', '"2"']);
  // The interests read the profile as saved.
  expect(checked("prefs-interest-cat_alimentation")).toBe(true);
});

test("a zone closed since it was listed: unticked, said, and the save goes without it", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-zone-zone_gounghin"));
  await fireEvent.press(screen.getByTestId("prefs-zone-zone_pissy"));
  world.openZones = ZONES.filter((zone) => zone.id !== "zone_pissy");
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(await screen.findByText(tb("prefs.zoneGone"))).toBeTruthy();
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.queryByTestId("prefs-zone-zone_pissy")).toBeNull();
  expect(screen.getByText(tb("prefs.zonesCountOne"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(await screen.findByTestId("prefs-interests")).toBeTruthy();
  expect(sent("PUT", "/v1/me/zones").at(-1)?.body).toEqual({ locality_id: ouaga.id, zone_ids: ["zone_gounghin"] });
});

test("a name the API refuses is said on the field; the interests chosen are saved", async () => {
  signedIn();
  reply("PATCH /v1/me", refusal(422, "INVALID_REQUEST", { param: "display_name" }));
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.changeText(await screen.findByTestId("prefs-name-field"), "Awa 70000027");
  await fireEvent.press(screen.getByTestId("prefs-continue"));
  expect(await screen.findByText(tb("prefs.nameRefused"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("prefs-name-field"), "Awa");
  await fireEvent.press(screen.getByTestId("prefs-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-zone-zone_gounghin"));
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  await fireEvent.press(await screen.findByTestId("prefs-interest-cat_electronique"));
  expect(checked("prefs-interest-cat_electronique")).toBe(true);
  await fireEvent.press(screen.getByTestId("prefs-finish"));
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(sent("PATCH", "/v1/me").map(({ body }) => body)).toEqual([
    { display_name: "Awa 70000027" },
    { display_name: "Awa" },
    { interest_category_ids: ["cat_electronique"] },
  ]);
});

test("offline before the zones are read (F23): the panel and the held search, not a wait without end; back online, the boxes", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  // The first try fails, and the phone goes offline before the next: the read waits, with no error.
  reply("GET /v1/zones", new TypeError("Network request failed"));
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-zones")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("prefs-stopped", {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getByText(tb("prefs.offlineTitle"))).toBeTruthy();
  expect(screen.queryByText(tb("prefs.loading"))).toBeNull();
  expect(screen.getByTestId("prefs-zones-search").props.editable).toBe(false);
  expect(screen.getByText(tb("prefs.offlineReason"))).toBeTruthy();
  expect(screen.getByTestId("prefs-zones-save").props.accessibilityState).toMatchObject({ disabled: true });

  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(await screen.findByTestId("prefs-zone-zone_gounghin")).toBeTruthy();
  expect(screen.queryByTestId("prefs-stopped")).toBeNull();
}, 15_000);

test("offline before the cities are read: step 1's panel, the city to choose and no « Chargement… »", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  reply("GET /v1/localities", new TypeError("Network request failed"));
  await renderRouter(app, { initialUrl: "/preferences" });
  expect(await screen.findByTestId("prefs-name")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("prefs-stopped", {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.queryByText(tb("prefs.loading"))).toBeNull();
  expect(screen.getByTestId("prefs-city").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText(tb("prefs.offlineReason"))).toBeTruthy();
}, 15_000);

test("the zones can't be read: the panel, then Réessayer reads them again", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  reply("GET /v1/zones", new TypeError("x"), new TypeError("x"), new TypeError("x"));
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-stopped", {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getByText(tb("prefs.offlineBody"))).toBeTruthy();
  // The phone doesn't say it's offline, so the held button says what to do instead (T52).
  expect(screen.getByTestId("prefs-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText(tb("prefs.readOfflineBody"))).toBeTruthy();
  expect(screen.queryByText(tb("prefs.offlineReason"))).toBeNull();
  await fireEvent.press(screen.getByTestId("prefs-retry"));
  expect(await screen.findByTestId("prefs-zone-zone_gounghin")).toBeTruthy();
  expect(screen.queryByTestId("prefs-stopped")).toBeNull();
}, 15_000);

test("a guest who opens B03 by a link goes to the start, and the phone's choices stay", async () => {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  const router = await renderRouter(app, { initialUrl: "/preferences" });
  expect(await screen.findByTestId("welcome")).toBeTruthy();
  expect(router.getPathname()).toBe("/");
  expect(await AsyncStorage.getItem(GUEST_KEY)).not.toBeNull();
});

/** An answer held until the test lets it go. */
function held(): { answer: Promise<Response>; release: (response: Response) => void } {
  let release: (response: Response) => void = () => undefined;
  const answer = new Promise<Response>((resolve) => {
    release = resolve;
  });
  return { answer, release };
}

test("Back during a save waits for its answer; the city stays as chosen while the name saves", async () => {
  signedIn();
  const name = held();
  const zones = held();
  reply("PATCH /v1/me", name.answer);
  reply("PUT /v1/me/zones", zones.answer);
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.changeText(await screen.findByTestId("prefs-name-field"), "Awa");
  await fireEvent.press(screen.getByTestId("prefs-continue"));
  await waitFor(() => {
    expect(sent("PATCH", "/v1/me")).toHaveLength(1);
  });
  expect(screen.getByTestId("prefs-city").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("prefs-city"));
  expect(screen.queryByTestId("prefs-cities")).toBeNull();
  expect(await pressBack()).toBe(true);
  expect(screen.getByTestId("prefs-name")).toBeTruthy();
  await act(async () => {
    name.release(
      answer("PATCH", "/v1/me", new URLSearchParams(), `"${String(world.profile.version)}"`, { display_name: "Awa" }),
    );
    await name.answer;
  });
  await fireEvent.press(await screen.findByTestId("prefs-zone-zone_gounghin"));
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  await waitFor(() => {
    expect(sent("PUT", "/v1/me/zones")).toHaveLength(1);
  });
  // Back and a box pressed while the zones save do nothing; the answer then moves to step 3.
  expect(await pressBack()).toBe(true);
  await fireEvent.press(screen.getByTestId("prefs-zone-zone_pissy"));
  expect(screen.getByTestId("prefs-zones")).toBeTruthy();
  expect(checked("prefs-zone-zone_pissy")).toBe(false);
  await act(async () => {
    zones.release(
      answer("PUT", "/v1/me/zones", new URLSearchParams(), `"${String(world.profile.version)}"`, {
        locality_id: ouaga.id,
        zone_ids: ["zone_gounghin"],
      }),
    );
    await zones.answer;
  });
  expect(await screen.findByTestId("prefs-interests")).toBeTruthy();
});

test("step 2 holds its save until the zones are read; the keyboard's Next continues as the button does", async () => {
  signedIn();
  world.profile = { ...newAccount(), display_name: "Awa" };
  const zones = held();
  reply("GET /v1/zones", zones.answer);
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent(await screen.findByTestId("prefs-name-field"), "submitEditing");
  expect(await screen.findByTestId("prefs-zones")).toBeTruthy();
  expect(screen.getByText(tb("prefs.loading"))).toBeTruthy();
  expect(screen.getByTestId("prefs-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("prefs-zones-save"));
  expect(screen.queryByTestId("prefs-zones-none")).toBeNull();
  await act(async () => {
    zones.release(answer("GET", "/v1/zones", new URLSearchParams({ locality_id: ouaga.id }), undefined, undefined));
    await zones.answer;
  });
  expect(await screen.findByTestId("prefs-zone-zone_gounghin")).toBeTruthy();
  expect(screen.getByTestId("prefs-zones-save").props.accessibilityState).toMatchObject({ disabled: false });
  expect(sent("PUT", "/v1/me/zones")).toEqual([]);
});

test("a complete profile deletes a guest's choices left by a sign-in whose profile read failed", async () => {
  world.profile = { ...newAccount(), display_name: "Ben", locality: ouaga, zones: [gounghin], profile_complete: true };
  reply("GET /v1/me", new TypeError("Network request failed"));
  await saveGuestChoices({ locality: ouaga, zones: [pissy] });
  await renderRouter(app, { initialUrl: "/connexion" });
  await signInThroughB02();
  expect(await screen.findByTestId("home")).toBeTruthy();
  await waitFor(async () => {
    expect(await AsyncStorage.getItem(GUEST_KEY)).toBeNull();
  });
  expect(screen.queryByTestId("prefs-name")).toBeNull();
});
