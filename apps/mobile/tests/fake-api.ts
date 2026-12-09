// A small fake of the API for the flow tests over Expo Router's testing library (B03, Moi, Mes
// préférences, Accueil). It keeps one profile the way the contract describes it: `If-Match`
// checked, the version raised by each save, `profile_complete` once there's a name, a city and an
// open zone, the closed city and zones refused. `world` is its state, which each test sets up;
// `installFakeApi` and `removeFakeApi` go in `beforeEach` and `afterEach`.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { notifyManager, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen } from "expo-router/testing-library";
import { join } from "node:path";
import { BackHandler } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { expectNothingSaid, watchConsole } from "./console.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
export const app = join(__dirname, "../app");
export const session = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2099-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2099-01-07T08:00:00.000Z",
  phone_suffix: "27",
  api: "https://monbro-api-dev.fly.dev",
};

export const ouaga = { id: "loc_ouagadougou", name: "Ouagadougou" };
export const bobo = { id: "loc_bobo_dioulasso", name: "Bobo-Dioulasso" };
export const gounghin = { id: "zone_gounghin", name: "Gounghin" };
export const ouaga2000 = { id: "zone_ouaga_2000", name: "Ouaga 2000" };
export const patteDoie = { id: "zone_patte_doie", name: "Patte d’Oie" };
export const pissy = { id: "zone_pissy", name: "Pissy" };
export const ZONES = [gounghin, ouaga2000, patteDoie, pissy];
/** Bobo-Dioulasso's zones, when a test opens it. */
export const BOBO_ZONES = [{ id: "zone_dafra", name: "Dafra" }];
export const CATEGORIES = [
  { id: "cat_alimentation", name: "Alimentation" },
  { id: "cat_electronique", name: "Électronique" },
  { id: "cat_tv", name: "Téléviseurs", parent_id: "cat_electronique" },
];
/** The server's time on every answer of the fake: 9 December at 08:00 in Ouagadougou (UTC+0). */
export const SERVER_TIME = "2026-12-09T08:00:00.000Z";

export type Place = { id: string; name: string };
export type Profile = {
  id: string;
  phone_suffix: string;
  display_name?: string;
  locality?: Place;
  zones: Place[];
  archived_zones: Place[];
  interest_category_ids: string[];
  profile_complete: boolean;
  version: number;
  created_at: string;
};
export type Call = { method: string; path: string; query: string; ifMatch: string | undefined; body: unknown };
/** A queued answer: a response, a network error, a response to come, or one held until a test lets
 * it go, then answered as the fake API would (`held`). */
export type Reply = Response | Error | Promise<Response> | ((next: () => Response) => Promise<Response>);

export const newAccount = (): Profile => ({
  id: "usr_new",
  phone_suffix: "27",
  zones: [],
  archived_zones: [],
  interest_category_ids: [],
  profile_complete: false,
  version: 1,
  created_at: "2026-12-09T08:00:00.000Z",
});

/** Ben, as handoff 1's F16 draws him: Ouagadougou, Gounghin, Pissy and Patte d'Oie. */
export const ben = (): Profile => ({
  ...newAccount(),
  id: "usr_ben",
  display_name: "Ben",
  locality: ouaga,
  zones: [gounghin, pissy, patteDoie],
  interest_category_ids: ["cat_electronique"],
  profile_complete: true,
  version: 4,
});

export const world: {
  profile: Profile;
  open: Record<string, boolean>;
  openZones: Place[];
  calls: Call[];
  replies: Map<string, Reply[]>;
} = { profile: newAccount(), open: {}, openZones: [], calls: [], replies: new Map() };

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", date: new Date(SERVER_TIME).toUTCString() },
  });
export const refusal = (status: number, code: string, facts: object = {}) =>
  json(status, { code, message: "x", request_id: "r", ...facts });

function saved(change: Partial<Profile>): Response {
  const profile = { ...world.profile, ...change, version: world.profile.version + 1 };
  profile.profile_complete = Boolean(profile.display_name && profile.locality && profile.zones.length > 0);
  world.profile = profile;
  return json(200, profile);
}

const zonesOf = (localityId: string) => (localityId === bobo.id ? BOBO_ZONES : world.openZones);

/** The fake API: the contract's answers for the routes B02, B03 and B29 use. */
export function answer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
  body: unknown,
): Response {
  const versioned = method === "PATCH" || method === "PUT";
  if (versioned && ifMatch !== `"${String(world.profile.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: world.profile.version });
  switch (`${method} ${path}`) {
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
      return json(200, world.profile);
    case "GET /v1/localities":
      return json(200, {
        items: [ouaga, bobo]
          .map((one) => ({ ...one, country_code: "BF", time_zone: "Africa/Ouagadougou", active: world.open[one.id] }))
          .sort((a, b) => Number(b.active) - Number(a.active)),
      });
    case "GET /v1/zones": {
      const locality = query.get("locality_id") ?? "";
      if (!world.open[locality]) return refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" });
      return json(200, {
        locality_id: locality,
        geography_version: 1,
        items: zonesOf(locality).map((zone) => ({ ...zone, locality_id: locality })),
      });
    }
    case "GET /v1/categories":
      return json(200, { items: CATEGORIES });
    case "PATCH /v1/me":
      return saved(body as Partial<Profile>);
    case "PUT /v1/me/zones": {
      const { locality_id, zone_ids } = body as { locality_id: string; zone_ids: string[] };
      if (!world.open[locality_id]) return refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" });
      const zones = zone_ids.map((id) => zonesOf(locality_id).find((zone) => zone.id === id));
      if (zones.some((zone) => zone === undefined)) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" });
      const locality = [ouaga, bobo].find((one) => one.id === locality_id) ?? ouaga;
      // The next save of Mes zones drops the archived ones (the contract's `archived_zones`).
      return saved({ locality, zones: zones as Place[], archived_zones: [] });
    }
    default:
      return new Response(null, { status: 204 });
  }
}

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const backs: Parameters<typeof BackHandler.addEventListener>[1][] = [];

export async function installFakeApi(): Promise<void> {
  SecureStore.__items.clear();
  await AsyncStorage.clear();
  queryClient.clear();
  onlineManager.setOnline(true);
  world.profile = newAccount();
  world.open = { [ouaga.id]: true, [bobo.id]: false };
  world.openZones = [...ZONES];
  world.calls = [];
  world.replies = new Map();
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
    world.calls.push({ method, path: url.pathname, query: url.search, ifMatch: headers["If-Match"], body });
    const queued = world.replies.get(`${method} ${url.pathname}`)?.shift();
    const next = () => answer(method, url.pathname, url.searchParams, headers["If-Match"], body);
    const reply = typeof queued === "function" ? queued(next) : (queued ?? next());
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  });
}

export function removeFakeApi(): void {
  notifyManager.setScheduler((tell) => setTimeout(tell, 0));
  // The cache's timers too: told at once, a query a screen left can set a real one as it unmounts.
  queryClient.clear();
  onlineManager.setOnline(true);
  expectNothingSaid(["00000027", "482916", session.access_token, session.refresh_token]);
  jest.restoreAllMocks();
}

/** Queues answers for a route, ahead of the fake's own. */
export const reply = (route: string, ...answers: Reply[]) => {
  world.replies.set(route, [...(world.replies.get(route) ?? []), ...answers]);
};
/** An answer held until `release()`, so a test can act while a save is under way. */
export function held(): { reply: Reply; release: () => Promise<void> } {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    reply: (next) => gate.then(next),
    release: async () => {
      await act(async () => {
        open();
        await gate;
      });
    },
  };
}
export const sent = (method: string, path: string) =>
  world.calls.filter((call) => call.method === method && call.path === path);
/** The writes sent, as `[method path, If-Match, body]`. */
export const writes = () =>
  world.calls
    .filter((call) => call.method !== "GET" && call.path.startsWith("/v1/me"))
    .map(({ method, path, ifMatch, body }) => [`${method} ${path}`, ifMatch, body]);
export const signedIn = () => {
  SecureStore.__items.set("mb.session", JSON.stringify(session));
};

export async function signInThroughB02() {
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "00 00 00 27");
  await fireEvent.press(screen.getByTestId("signin-number-submit"));
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await fireEvent.press(screen.getByTestId("signin-code-submit"));
}

/** Android's Back: the last handler listening answers first, as on a phone. */
export async function pressBack() {
  let handled: boolean | null | undefined;
  await act(() => {
    handled = backs.at(-1)?.({ type: "hardwareBackPress", timeStamp: 0 });
  });
  return handled;
}

export const checked = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { checked: boolean }).checked;
