// B03 and the launch as a person moves through them (docs/plans/stage-1-app-preferences.md), over
// Expo Router's testing library and a small fake of the API that keeps one profile the way the
// contract describes it: `If-Match` checked, the version raised by each save, `profile_complete`
// once there's a name, a city and an open zone, the closed city and zones refused.
// - The destination survives sign-in and B03 (T19).
// - No zone can't continue (F15), and nothing is sent.
// - The guest's zones come back once (B01 / Invité de retour, F13), never to the next account.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { notifyManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter, waitFor } from "expo-router/testing-library";
import { join } from "node:path";
import { BackHandler } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { GUEST_KEY, saveGuestChoices } from "../src/prefs/guest.ts";
import { expectNothingSaid, watchConsole } from "./console.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
const app = join(__dirname, "../app");
const session = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2099-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2099-01-07T08:00:00.000Z",
  phone_suffix: "27",
  api: "https://monbro-api-dev.fly.dev",
};

const ouaga = { id: "loc_ouagadougou", name: "Ouagadougou" };
const bobo = { id: "loc_bobo_dioulasso", name: "Bobo-Dioulasso" };
const gounghin = { id: "zone_gounghin", name: "Gounghin" };
const patteDoie = { id: "zone_patte_doie", name: "Patte d’Oie" };
const pissy = { id: "zone_pissy", name: "Pissy" };
const ZONES = [gounghin, { id: "zone_ouaga_2000", name: "Ouaga 2000" }, patteDoie, pissy];
const CATEGORIES = [
  { id: "cat_alimentation", name: "Alimentation" },
  { id: "cat_electronique", name: "Électronique" },
  { id: "cat_tv", name: "Téléviseurs", parent_id: "cat_electronique" },
];

type Profile = {
  id: string;
  phone_suffix: string;
  display_name?: string;
  locality?: { id: string; name: string };
  zones: { id: string; name: string }[];
  archived_zones: { id: string; name: string }[];
  interest_category_ids: string[];
  profile_complete: boolean;
  version: number;
  created_at: string;
};
type Call = { method: string; path: string; query: string; ifMatch: string | undefined; body: unknown };
type Reply = Response | Error | Promise<Response>;

let profile: Profile;
let open: Record<string, boolean>;
let openZones: { id: string; name: string }[];
let calls: Call[];
let replies: Map<string, Reply[]>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refusal = (status: number, code: string, facts: object = {}) =>
  json(status, { code, message: "x", request_id: "r", ...facts });

const newAccount = (): Profile => ({
  id: "usr_new",
  phone_suffix: "27",
  zones: [],
  archived_zones: [],
  interest_category_ids: [],
  profile_complete: false,
  version: 1,
  created_at: "2026-12-09T08:00:00.000Z",
});

function saved(change: Partial<Profile>): Response {
  profile = { ...profile, ...change, version: profile.version + 1 };
  profile.profile_complete = Boolean(profile.display_name && profile.locality && profile.zones.length > 0);
  return json(200, profile);
}

/** The fake API: the contract's answers for the routes B02 and B03 use. */
function answer(method: string, path: string, query: URLSearchParams, ifMatch: string | undefined, body: unknown) {
  const versioned = method === "PATCH" || method === "PUT";
  if (versioned && ifMatch !== `"${String(profile.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: profile.version });
  const route = `${method} ${path}`;
  switch (route) {
    case "POST /v1/auth/code":
      return json(202, {
        challenge_id: "00000000-0000-4000-8000-000000000001",
        phone_suffix: "27",
        expires_at: "2099-12-08T08:10:00.000Z",
        resend_available_at: "2026-12-08T08:00:42.000Z",
        server_time: "2026-12-08T08:00:00.000Z",
      });
    case "POST /v1/auth/verify":
      return json(200, { step: "signed_in", session });
    case "GET /v1/me":
      return json(200, profile);
    case "GET /v1/localities":
      return json(200, {
        items: [ouaga, bobo]
          .map((one) => ({ ...one, country_code: "BF", time_zone: "Africa/Ouagadougou", active: open[one.id] }))
          .sort((a, b) => Number(b.active) - Number(a.active)),
      });
    case "GET /v1/zones": {
      const locality = query.get("locality_id") ?? "";
      if (!open[locality]) return refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" });
      return json(200, {
        locality_id: locality,
        geography_version: 1,
        items: openZones.map((zone) => ({ ...zone, locality_id: locality })),
      });
    }
    case "GET /v1/categories":
      return json(200, { items: CATEGORIES });
    case "PATCH /v1/me":
      return saved(body as Partial<Profile>);
    case "PUT /v1/me/zones": {
      const { locality_id, zone_ids } = body as { locality_id: string; zone_ids: string[] };
      if (!open[locality_id]) return refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" });
      const zones = zone_ids.map((id) => openZones.find((zone) => zone.id === id));
      if (zones.some((zone) => zone === undefined)) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" });
      const locality = [ouaga, bobo].find((one) => one.id === locality_id) ?? ouaga;
      return saved({ locality, zones: zones as { id: string; name: string }[] });
    }
    default:
      return new Response(null, { status: 204 });
  }
}

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const backs: Parameters<typeof BackHandler.addEventListener>[1][] = [];

beforeEach(async () => {
  SecureStore.__items.clear();
  await AsyncStorage.clear();
  queryClient.clear();
  profile = newAccount();
  open = { [ouaga.id]: true, [bobo.id]: false };
  openZones = [...ZONES];
  calls = [];
  replies = new Map();
  backs.length = 0;
  // Expo Router's testing library fakes the timers, and TanStack tells its observers through a
  // timer: told at once, every screen sees each answer as it would on a phone.
  notifyManager.setScheduler((tell) => {
    tell();
  });
  watchConsole();
  const listen = BackHandler.addEventListener.bind(BackHandler);
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((name, handler) => {
    backs.push(handler);
    const sub = listen(name, handler);
    return {
      remove: () => {
        backs.splice(backs.indexOf(handler), 1);
        sub.remove();
      },
    };
  });
  jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = new URL(urlOf(input));
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path: url.pathname, query: url.search, ifMatch: headers["If-Match"], body });
    const queued = replies.get(`${method} ${url.pathname}`)?.shift();
    const reply = queued ?? answer(method, url.pathname, url.searchParams, headers["If-Match"], body);
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  });
});

afterEach(() => {
  notifyManager.setScheduler((tell) => setTimeout(tell, 0));
  // The cache's timers too: told at once, a query a screen left can set a real one as it unmounts.
  queryClient.clear();
  expectNothingSaid(["00000027", "482916", session.access_token, session.refresh_token]);
  jest.restoreAllMocks();
});

afterAll(() => {
  queryClient.clear();
});

const reply = (route: string, ...answers: Reply[]) => {
  replies.set(route, [...(replies.get(route) ?? []), ...answers]);
};
const sent = (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path);
const signedIn = () => SecureStore.__items.set("mb.session", JSON.stringify(session));

async function signInThroughB02() {
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "00 00 00 27");
  await fireEvent.press(screen.getByTestId("signin-number-submit"));
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await fireEvent.press(screen.getByTestId("signin-code-submit"));
}

async function pressBack() {
  let handled: boolean | null | undefined;
  await act(() => {
    handled = backs.at(-1)?.({ type: "hardwareBackPress", timeStamp: 0 });
  });
  return handled;
}

const checked = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { checked: boolean }).checked;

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
  expect(profile.profile_complete).toBe(true);
  // Back goes through the tabs' own history, never into B03 or sign-in.
  await testRouter.back("/accueil");
  expect(router.getPathname()).toBe("/accueil");
  expect(testRouter.canGoBack()).toBe(false);
});

test("a complete profile lands at the destination with no B03, and the guest's choices on the phone go", async () => {
  profile = { ...newAccount(), display_name: "Ben", locality: ouaga, zones: [gounghin], profile_complete: true };
  await saveGuestChoices({ locality: ouaga, zones: [pissy] });
  const router = await renderRouter(app, { initialUrl: "/connexion?next=/bons-plans" });
  await signInThroughB02();
  expect(await screen.findByTestId("plans")).toBeTruthy();
  expect(router.getPathname()).toBe("/bons-plans");
  expect(screen.queryByTestId("prefs-name")).toBeNull();
  expect(await AsyncStorage.getItem(GUEST_KEY)).toBeNull();
});

test("a destination the app doesn't have lands on Accueil", async () => {
  profile = { ...newAccount(), display_name: "Ben", locality: ouaga, zones: [gounghin], profile_complete: true };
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
  profile = { ...newAccount(), display_name: "Awa" };
  const router = await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByTestId("prefs-name")).toBeTruthy();
  expect(screen.getByTestId("prefs-name-field").props.value).toBe("Awa");
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(router.getPathname()).toBe("/accueil");
});

test("no zone can't continue: F15's line and panel, and nothing sent", async () => {
  signedIn();
  profile = { ...newAccount(), display_name: "Awa" };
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
  profile = { ...newAccount(), display_name: "Awa" };
  openZones = ZONES.filter((zone) => zone.id !== "zone_pissy");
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
  profile = { ...newAccount(), display_name: "Awa" };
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
  open = { [ouaga.id]: false, [bobo.id]: false };
  profile = { ...newAccount(), display_name: "Awa", locality: ouaga };
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-inactive")).toBeTruthy();
  expect(screen.queryByTestId("prefs-inactive-pick")).toBeNull();
});

test("a city that closes after the list was read: the zones' LOCALITY_NOT_ACTIVE shows F14", async () => {
  signedIn();
  profile = { ...newAccount(), display_name: "Awa" };
  reply("GET /v1/zones", refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" }));
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-inactive")).toBeTruthy();
});

test("Back on step 2 returns to step 1; Back on step 1 leaves B03 for the destination", async () => {
  signedIn();
  profile = { ...newAccount(), display_name: "Awa" };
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
  profile = { ...newAccount(), display_name: "Awa" };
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
  profile = { ...newAccount(), display_name: "Awa" };
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-zone-zone_gounghin"));
  profile = { ...profile, interest_category_ids: ["cat_alimentation"], version: 2 };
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
  profile = { ...newAccount(), display_name: "Awa" };
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  await fireEvent.press(await screen.findByTestId("prefs-zone-zone_gounghin"));
  await fireEvent.press(screen.getByTestId("prefs-zone-zone_pissy"));
  openZones = ZONES.filter((zone) => zone.id !== "zone_pissy");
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

test("the zones can't be read: the panel, then Réessayer reads them again", async () => {
  signedIn();
  profile = { ...newAccount(), display_name: "Awa" };
  reply("GET /v1/zones", new TypeError("x"), new TypeError("x"), new TypeError("x"));
  await renderRouter(app, { initialUrl: "/preferences" });
  await fireEvent.press(await screen.findByTestId("prefs-continue"));
  expect(await screen.findByTestId("prefs-stopped", {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getByText(tb("prefs.offlineBody"))).toBeTruthy();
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
      answer("PATCH", "/v1/me", new URLSearchParams(), `"${String(profile.version)}"`, { display_name: "Awa" }),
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
      answer("PUT", "/v1/me/zones", new URLSearchParams(), `"${String(profile.version)}"`, {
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
  profile = { ...newAccount(), display_name: "Awa" };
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
  profile = { ...newAccount(), display_name: "Ben", locality: ouaga, zones: [gounghin], profile_complete: true };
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
