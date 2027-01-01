// The app's routes as a person moves through them (Expo Router's testing library over app/): launch
// as a guest or signed in, browsing, signing in through B02 (with Android's Back on the code step),
// Espace Pro open only to an account, leaving it back to Moi, signing out, and a Lab state at its
// link.
import { focusManager, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter, waitFor } from "expo-router/testing-library";
import { join } from "node:path";
import { router as navigation } from "expo-router";
import { BackHandler, Linking, ScrollView } from "react-native";

import { tb } from "../src/copy/index.ts";
import { MOST_HELD_MS, place, SETTLED_MS, STILL_MS } from "../src/ui/Screen.tsx";
import { expectNothingSaid, watchConsole } from "./console.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
const app = join(__dirname, "../app");
const session = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2026-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2027-01-07T08:00:00.000Z",
  phone_suffix: "27",
  api: "https://monbro-api-dev.fly.dev",
};

/** Ben, whose profile is complete: no B03 for him (src/prefs/gate.tsx). */
const ben = {
  id: "usr_ben",
  phone_suffix: "27",
  display_name: "Ben",
  locality: { id: "loc_ouagadougou", name: "Ouagadougou" },
  zones: [{ id: "zone_gounghin", name: "Gounghin" }],
  archived_zones: [],
  interest_category_ids: [],
  profile_complete: true,
  version: 3,
  created_at: "2026-11-20T10:00:00.000Z",
};

type Grown = (width: number, height: number) => void;
type Laid = (event: { nativeEvent: { layout: { height: number } } }) => void;
type Host = { type: unknown; props: Record<string, unknown>; children: (Host | string)[] };

/** A screen's scrolling body, the host scroll view inside the frame with this testID. */
function bodyOf(frame: string): Host {
  const find = (node: Host | string): Host | undefined =>
    typeof node === "string"
      ? undefined
      : node.type === "RCTScrollView"
        ? node
        : node.children.reduce<Host | undefined>((found, child) => found ?? find(child), undefined);
  const body = find(screen.getByTestId(frame));
  if (body === undefined) throw new Error(`no scroll view in ${frame}`);
  return body;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

let fetched: { url: string; headers: unknown; body: unknown }[];
let answers: (Response | Promise<Response> | Error)[];

beforeEach(() => {
  SecureStore.__items.clear();
  fetched = [];
  answers = [];
  watchConsole();
  jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    // The buyer's tabs and sign-in read the profile for B03 (src/prefs/gate.tsx): a complete one
    // here, kept out of `fetched`, which holds what each test's own steps send. B03's own flows are
    // in preferences.test.tsx.
    // So do Moi's lines ask whether there's something in them (src/saved/SavedFlow.tsx, src/payments/PaymentsFlow.tsx):
    // nothing kept, bought or paid here. Their own flows are in saved.test.tsx and payments.test.tsx.
    const read = (init?.method ?? "GET") === "GET" ? new URL(urlOf(input)).pathname : null;
    if (read === "/v1/me") return Promise.resolve(json(200, ben));
    if (read === "/v1/me/favourites" || read === "/v1/me/savings" || read === "/v1/me/payments")
      return Promise.resolve(json(200, { items: [], total_xof: 0, server_time: "2026-12-08T09:00:00.000Z" }));
    fetched.push({ url: urlOf(input), headers: init?.headers, body: init?.body });
    const next = answers.shift() ?? new Response(null, { status: 204 });
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
});

afterEach(() => {
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  expectNothingSaid([
    "00000027",
    "482916",
    session.access_token,
    session.refresh_token,
    "00000000-0000-4000-8000-0000000000aa",
  ]);
  jest.restoreAllMocks();
});

const signIn = () => SecureStore.__items.set("mb.session", JSON.stringify(session));

test("a guest sees Bienvenue as a new guest; browsing opens Accueil", async () => {
  const first = await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByTestId("welcome")).toBeTruthy();
  expect(screen.getByText(tb("welcome.browse"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("welcome-browse"));
  expect(first.getPathname()).toBe("/accueil");
  await first.unmount();

  // Without a guest's choices on the phone (src/prefs/guest.ts), nothing claims they were kept.
  await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByText(tb("welcome.browse"))).toBeTruthy();
  expect(screen.queryByText(tb("welcome.returningBody"))).toBeNull();
});

test("the tab Bons plans opens on Plans d'offre, and stays on the kind chosen there", async () => {
  const router = await renderRouter(app, { initialUrl: "/accueil" });
  const selected = (kind: "offers" | "buying") =>
    screen.getByTestId(`plans-${kind}`).props.accessibilityState as { selected: boolean };

  await fireEvent.press(await screen.findByTestId("tab-bons-plans"));
  expect(router.getPathname()).toBe("/bons-plans");
  expect(selected("offers").selected).toBe(true);
  // A guest without zones: nowhere to look for plans yet.
  expect(await screen.findByText(tb("plans.noZones"))).toBeTruthy();

  await fireEvent.press(screen.getByTestId("plans-buying"));
  expect(selected("buying").selected).toBe(true);
  await fireEvent.press(screen.getByTestId("tab-accueil"));
  await fireEvent.press(screen.getByTestId("tab-bons-plans"));
  expect(selected("buying").selected).toBe(true);
});

test("signing in: the code step shows the number by its last two digits, Back returns to the number, and Accueil can't go back into sign-in", async () => {
  type Handler = Parameters<typeof BackHandler.addEventListener>[1];
  const backs: Handler[] = [];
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
  const challenge = {
    challenge_id: "00000000-0000-4000-8000-000000000001",
    phone_suffix: "27",
    expires_at: "2026-12-08T08:10:00.000Z",
    resend_available_at: "2026-12-08T08:00:42.000Z",
    server_time: "2026-12-08T08:00:00.000Z",
  };
  const router = await renderRouter(app, { initialUrl: "/" });
  await fireEvent.press(await screen.findByTestId("welcome-sign-in"));
  answers.push(json(202, challenge));
  const phoneField = await screen.findByTestId("signin-phone");
  // Navigation listens for Back too; the code step adds its own, which Android calls first.
  const before = backs.length;
  await fireEvent.changeText(phoneField, "00 00 00 27");
  await fireEvent.press(screen.getByTestId("signin-number-submit"));
  await screen.findByTestId("signin-code-screen");
  expect(screen.getByText(tb("signin.sentTo", { suffix: "27" }))).toBeTruthy();
  // Nowhere on the code step, in a text, a label or a value, is the whole number.
  const tree = JSON.stringify(screen.toJSON());
  for (const whole of ["00000027", "00 00 00 27", "+22600000027"]) expect(tree).not.toContain(whole);

  expect(backs).toHaveLength(before + 1);
  let handled: boolean | undefined;
  await act(() => {
    handled = backs.at(-1)?.({ type: "hardwareBackPress", timeStamp: 0 });
  });
  expect(handled).toBe(true);
  expect(await screen.findByTestId("signin-number")).toBeTruthy();
  expect(backs).toHaveLength(before);

  answers.push(json(202, challenge), json(200, { step: "signed_in", session }));
  await fireEvent.press(screen.getByTestId("signin-number-submit"));
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await fireEvent.press(screen.getByTestId("signin-code-submit"));
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(router.getPathname()).toBe("/accueil");
  expect(testRouter.canGoBack()).toBe(false);
});

test("a signed-in buyer launches into Accueil", async () => {
  signIn();
  const router = await renderRouter(app, { initialUrl: "/" });
  await screen.findByTestId("home");
  expect(router.getPathname()).toBe("/accueil");
});

test("Espace Pro sends a guest to sign in", async () => {
  const router = await renderRouter(app, { initialUrl: "/pro/accueil" });
  await screen.findByTestId("signin-number");
  expect(router.getPathname()).toBe("/connexion");
});

test("from Moi into Espace Pro and back to Moi", async () => {
  signIn();
  const router = await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-pro"));
  expect(router.getPathname()).toBe("/pro/accueil");
  await fireEvent.press(await screen.findByTestId("tab-boutique"));
  await fireEvent.press(await screen.findByTestId("pro-back"));
  expect(router.getPathname()).toBe("/moi");
});

test("signing out forgets the account here and tells the API", async () => {
  signIn();
  await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  expect(SecureStore.__items.has("mb.session")).toBe(false);
  expect(fetched).toEqual([
    {
      url: "https://monbro-api-dev.fly.dev/v1/auth/sign-out",
      headers: { authorization: `Bearer ${session.access_token}`, accept: "application/json" },
      body: undefined,
    },
  ]);
  expect(SecureStore.__items.has("mb.signout.pending")).toBe(false);
});

test("signing out after the access token's 15 minutes refreshes first, so the server still ends the session", async () => {
  signIn();
  SecureStore.__items.set("mb.signin.pending", "{}");
  const renewed = {
    access_token: "access-renewed-5d1e",
    access_expires_at: "2026-12-08T09:30:00.000Z",
    refresh_token: "refresh-renewed-0b7a",
    refresh_expires_at: "2027-01-07T08:30:00.000Z",
    server_time: "2026-12-08T09:15:00.000Z",
  };
  answers.push(json(401, { code: "UNAUTHENTICATED", message: "x", request_id: "r" }), json(200, renewed));
  await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  expect(fetched.map((call) => [call.url, call.headers, call.body])).toEqual([
    [
      "https://monbro-api-dev.fly.dev/v1/auth/sign-out",
      { authorization: `Bearer ${session.access_token}`, accept: "application/json" },
      undefined,
    ],
    [
      "https://monbro-api-dev.fly.dev/v1/auth/refresh",
      { "content-type": "application/json", accept: "application/json" },
      JSON.stringify({ refresh_token: session.refresh_token, installation_id: "00000000-0000-4000-8000-0000000000aa" }),
    ],
    [
      "https://monbro-api-dev.fly.dev/v1/auth/sign-out",
      { authorization: `Bearer ${renewed.access_token}`, accept: "application/json" },
      undefined,
    ],
  ]);
  for (const key of ["mb.session", "mb.signin.pending", "mb.signout.pending"]) {
    expect(SecureStore.__items.has(key)).toBe(false);
  }
});

test("signing out offline signs out here at once, and the next launch ends the session on the server", async () => {
  signIn();
  answers.push(new TypeError("Network request failed"));
  const first = await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  expect(SecureStore.__items.has("mb.session")).toBe(false);
  expect(SecureStore.__items.has("mb.signout.pending")).toBe(true);
  await first.unmount();

  fetched = [];
  await renderRouter(app, { initialUrl: "/" });
  await screen.findByTestId("welcome");
  await act(async () => {
    await Promise.resolve();
  });
  expect(fetched.map((call) => [call.url, call.headers])).toEqual([
    [
      "https://monbro-api-dev.fly.dev/v1/auth/sign-out",
      { authorization: `Bearer ${session.access_token}`, accept: "application/json" },
    ],
  ]);
  expect(SecureStore.__items.has("mb.signout.pending")).toBe(false);
});

const authorizations = () =>
  fetched.map((call) => [new URL(call.url).pathname, (call.headers as Record<string, string>).authorization]);
const told = (token: string) => ["/v1/auth/sign-out", `Bearer ${token}`];
const signedOutBefore = { access_token: "access-before", refresh_token: "refresh-before", api: session.api };
const waiting = () => {
  const kept = SecureStore.__items.get("mb.signout.pending");
  return kept === undefined ? null : (JSON.parse(kept) as { refresh_token: string }).refresh_token;
};

test("signing out offline is told to the server once the phone is online again, or the app back in front, still open", async () => {
  signIn();
  answers.push(new TypeError("Network request failed"));
  await renderRouter(app, { initialUrl: "/moi" });
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  expect(waiting()).toBe(session.refresh_token);
  fetched = [];
  // Online again, but the server doesn't answer yet; then the app comes back in front.
  answers.push(new TypeError("Network request failed"));
  await act(() => {
    onlineManager.setOnline(true);
  });
  await waitFor(() => {
    expect(authorizations()).toEqual([told(session.access_token)]);
  });
  expect(waiting()).toBe(session.refresh_token);
  for (const inFront of [false, true])
    await act(() => {
      focusManager.setFocused(inFront);
    });
  await waitFor(() => {
    expect(waiting()).toBeNull();
  });
  expect(authorizations()).toEqual([told(session.access_token), told(session.access_token)]);
});

test("signing in tells the server of a session signed out offline before, which the launch couldn't", async () => {
  SecureStore.__items.set("mb.signout.pending", JSON.stringify(signedOutBefore));
  answers.push(new TypeError("Network request failed"));
  await renderRouter(app, { initialUrl: "/connexion" });
  const number = await screen.findByTestId("signin-phone");
  await waitFor(() => {
    expect(authorizations()).toEqual([told("access-before")]);
  });
  expect(waiting()).toBe("refresh-before");
  fetched = [];
  const at = "2026-12-08T08:00:00.000Z";
  const challenge = {
    challenge_id: "00000000-0000-4000-8000-000000000001",
    phone_suffix: "27",
    expires_at: "2026-12-08T08:10:00.000Z",
    resend_available_at: at,
    server_time: at,
  };
  answers.push(json(202, challenge), json(200, { step: "signed_in", session }));
  await fireEvent.changeText(number, "00 00 00 27");
  await fireEvent.press(screen.getByTestId("signin-number-submit"));
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await fireEvent.press(screen.getByTestId("signin-code-submit"));
  expect(await screen.findByTestId("home")).toBeTruthy();
  await waitFor(() => {
    expect(waiting()).toBeNull();
  });
  // The earlier session alone: the one just opened stays.
  expect(authorizations().filter(([path]) => path === "/v1/auth/sign-out")).toEqual([told("access-before")]);
  expect(SecureStore.__items.has("mb.session")).toBe(true);
});

test("a session signed out while another is being told keeps its place, and is told next", async () => {
  signIn();
  SecureStore.__items.set("mb.signout.pending", JSON.stringify(signedOutBefore));
  // The first one's answer comes late: after the second's sign-out.
  let answer: (response: Response) => void = () => undefined;
  answers.push(
    new Promise<Response>((resolve) => {
      answer = resolve;
    }),
    new TypeError("Network request failed"),
  );
  await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  expect(waiting()).toBe(session.refresh_token);
  // One at a time: the second waits for the first's answer.
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(authorizations()).toEqual([told("access-before")]);
  await act(() => {
    answer(new Response(null, { status: 204 }));
  });
  await waitFor(() => {
    expect(authorizations()).toEqual([told("access-before"), told(session.access_token)]);
  });
  // That one couldn't be told: it waits, and the first is done with.
  expect(waiting()).toBe(session.refresh_token);
});

test("someone signed in who opens sign-in goes to Accueil", async () => {
  signIn();
  const router = await renderRouter(app, { initialUrl: "/connexion" });
  await screen.findByTestId("home");
  expect(router.getPathname()).toBe("/accueil");
});

test("a Lab state opens at its link, marked ready for the screenshot", async () => {
  await renderRouter(app, { initialUrl: "/lab/B02-code" });
  expect(await screen.findByTestId("lab-ready-B02-code")).toBeTruthy();
  expect(screen.getByTestId("signin-code-screen")).toBeTruthy();
});

test("a Lab state's body shows no scroll bar, as at rest; the app's own body keeps Android's", async () => {
  // Android shows the bar for a moment as a body appears, so each run's screenshot differed by it
  // (docs/LIMITATIONS.md, 2026-12-10).
  let router = await renderRouter(app, { initialUrl: "/lab/B02-code" });
  await screen.findByTestId("lab-ready-B02-code");
  expect(bodyOf("signin-code-screen").props.showsVerticalScrollIndicator).toBe(false);
  await router.unmount();
  router = await renderRouter(app, { initialUrl: "/lab/components-boutons" });
  expect(bodyOf("lab-ready-components-boutons").props.showsVerticalScrollIndicator).toBe(false);
  await router.unmount();
  await renderRouter(app, { initialUrl: "/connexion" });
  await screen.findByTestId("signin-number");
  expect(bodyOf("signin-number").props.showsVerticalScrollIndicator).not.toBe(false);
});

test('a "-bas" Lab state is marked ready only once its body has stopped changing height', async () => {
  // The scroll view's mock shares one `scrollToEnd` among its instances.
  const toEnd = (ScrollView.prototype as unknown as { scrollToEnd: jest.Mock }).scrollToEnd;
  await renderRouter(app, { initialUrl: "/lab/B02-numero-bas" });
  const mark = () => screen.queryByTestId("lab-ready-B02-numero-bas");
  expect(screen.getByTestId("signin-number")).toBeTruthy();
  expect(mark()).toBeNull();
  const body = () => bodyOf("signin-number").props;
  toEnd.mockClear();
  // Each change of the content's height, or of the body's own, scrolls it to its end again and
  // starts the wait over.
  await act(() => {
    (body().onContentSizeChange as Grown)(390, 1800);
    jest.advanceTimersByTime(STILL_MS - 1);
  });
  expect(mark()).toBeNull();
  await act(() => {
    (body().onLayout as Laid)({ nativeEvent: { layout: { height: 640 } } });
    jest.advanceTimersByTime(STILL_MS - 1);
  });
  expect(mark()).toBeNull();
  expect(toEnd).toHaveBeenCalledTimes(2);
  // Once still, one more scroll on the settled layout, and the mark a moment later.
  await act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(toEnd).toHaveBeenCalledTimes(3);
  expect(mark()).toBeNull();
  await act(() => {
    jest.advanceTimersByTime(SETTLED_MS);
  });
  expect(mark()).toBeTruthy();
  // A change after the mark takes it back until the body is still again.
  await act(() => {
    (body().onContentSizeChange as Grown)(390, 2400);
  });
  expect(mark()).toBeNull();
  await act(() => {
    jest.advanceTimersByTime(STILL_MS + SETTLED_MS);
  });
  expect(mark()).toBeTruthy();
});

test('a "-bas" body that never stops changing lets the mark go after MOST_HELD_MS', async () => {
  await renderRouter(app, { initialUrl: "/lab/B02-numero-bas" });
  const mark = () => screen.queryByTestId("lab-ready-B02-numero-bas");
  for (let at = 0; at < MOST_HELD_MS - STILL_MS; at += STILL_MS - 100) {
    await act(() => {
      (bodyOf("signin-number").props.onContentSizeChange as Grown)(390, 1800 + at);
      jest.advanceTimersByTime(STILL_MS - 100);
    });
    expect(mark()).toBeNull();
  }
  await act(() => {
    jest.advanceTimersByTime(MOST_HELD_MS);
  });
  expect(mark()).toBeTruthy();
  await act(() => {
    (bodyOf("signin-number").props.onContentSizeChange as Grown)(390, 9000);
  });
  expect(mark()).toBeTruthy();
});

test('a Lab state opened at its anchor waits like a "-bas" one, and never scrolls to its end', async () => {
  // B09 / Signaler un message: the report's panel sits under the shop's message, between the
  // body's top and its foot. On the device the body scrolls to the panel's top; the scroll view's
  // mock lays nothing out, so here only the wait and the absent scroll to the end show.
  const toEnd = (ScrollView.prototype as unknown as { scrollToEnd: jest.Mock }).scrollToEnd;
  toEnd.mockClear();
  await renderRouter(app, { initialUrl: "/lab/B09-conversation-signaler" });
  const mark = () => screen.queryByTestId("lab-ready-B09-conversation-signaler");
  expect(screen.getByTestId("thread-report-panel")).toBeTruthy();
  expect(mark()).toBeNull();
  await act(() => {
    (bodyOf("thread").props.onContentSizeChange as Grown)(390, 2400);
    jest.advanceTimersByTime(STILL_MS - 1);
  });
  expect(mark()).toBeNull();
  await act(() => {
    jest.advanceTimersByTime(1 + SETTLED_MS);
  });
  expect(mark()).toBeTruthy();
  expect(toEnd).not.toHaveBeenCalled();
});

test("a Lab body opened at its anchor scrolls to 12 points above the block, as measured in its content", () => {
  // The device's part the mock can't lay out: the block measured against the body's inner view.
  type Scroll = Parameters<typeof place>[0];
  type At = NonNullable<Parameters<typeof place>[1]>;
  const scrollTo = jest.fn();
  const scrollToEnd = jest.fn();
  const body = { current: { scrollTo, scrollToEnd } } as unknown as Scroll;
  const content = { current: { content: true } } as unknown as At["inner"];
  let y = 500;
  const measureLayout = jest.fn((_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => {
    done(0, y, 358, 620);
  });
  const block = { current: { measureLayout } } as unknown as At["anchor"];
  place(body, { inner: content, anchor: block });
  expect(measureLayout).toHaveBeenCalledWith(content.current, expect.any(Function), expect.any(Function));
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 488, animated: false });
  // A block at the body's top doesn't scroll above the content.
  y = 4;
  place(body, { inner: content, anchor: block });
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
  // A block not laid out yet leaves the body where it is; never its end.
  place(body, { inner: content, anchor: { current: null } as unknown as At["anchor"] });
  expect(scrollTo).toHaveBeenCalledTimes(2);
  expect(scrollToEnd).not.toHaveBeenCalled();
  // A "-bas" body: its end.
  place(body, null);
  expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
});

test('each Lab id renders afresh, even on the same screen: a "-bas" state reached from its twin waits too', async () => {
  // Two states of one screen (B01's), so only the id's own key makes the second start over.
  await renderRouter(app, { initialUrl: "/lab/B01-nouvel-invite-bas" });
  await act(() => {
    jest.advanceTimersByTime(STILL_MS + SETTLED_MS);
  });
  expect(screen.getByTestId("lab-ready-B01-nouvel-invite-bas")).toBeTruthy();
  // A link may push a new screen or give this one new parameters; the second is the harder case.
  await act(() => {
    navigation.setParams({ state: "B01-invite-de-retour-bas" });
  });
  expect(screen.queryByTestId("lab-ready-B01-invite-de-retour-bas")).toBeNull();
  await act(() => {
    jest.advanceTimersByTime(STILL_MS + SETTLED_MS);
  });
  expect(screen.getByTestId("lab-ready-B01-invite-de-retour-bas")).toBeTruthy();
});

test("a link the app has no screen for opens the app's start", async () => {
  const router = await renderRouter(app, { initialUrl: "/nulle-part/123" });
  expect(await screen.findByTestId("welcome")).toBeTruthy();
  expect(router.getPathname()).toBe("/");
  await router.unmount();
});

test("the terms and the help open the site's pages (FQ28)", async () => {
  const opened = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await renderRouter(app, { initialUrl: "/connexion" });
  await fireEvent.press(await screen.findByTestId("signin-terms"));
  await fireEvent.press(screen.getByTestId("signin-privacy"));
  await fireEvent.press(screen.getByTestId("signin-lost"));
  await fireEvent.press(await screen.findByTestId("signin-support"));
  expect(opened.mock.calls).toEqual([
    ["https://monbro-site-dev.fly.dev/conditions"],
    ["https://monbro-site-dev.fly.dev/confidentialite"],
    ["https://monbro-site-dev.fly.dev/aide"],
  ]);
});
