// The app's routes as a person moves through them (Expo Router's testing library over app/): launch
// as a guest or signed in, browsing, Espace Pro open only to an account, leaving it back to Moi,
// signing out, and a Lab state at its link.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { join } from "node:path";
import { Linking } from "react-native";

import { tb } from "../src/copy/index.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
const app = join(__dirname, "../app");
const session = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2026-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2027-01-07T08:00:00.000Z",
  phone_suffix: "27",
};

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

let fetched: { url: string; headers: unknown }[];

beforeEach(async () => {
  SecureStore.__items.clear();
  await AsyncStorage.clear();
  fetched = [];
  jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    fetched.push({ url: urlOf(input), headers: init?.headers });
    return Promise.resolve(new Response(null, { status: 204 }));
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

const signIn = () => SecureStore.__items.set("mb.session", JSON.stringify(session));

test("a new guest sees Bienvenue; browsing opens Accueil and is remembered", async () => {
  const first = await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByTestId("welcome")).toBeTruthy();
  expect(screen.getByText(tb("welcome.browse"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("welcome-browse"));
  expect(first.getPathname()).toBe("/accueil");
  await first.unmount();

  await renderRouter(app, { initialUrl: "/" });
  expect(await screen.findByText(tb("welcome.resume"))).toBeTruthy();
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
    },
  ]);
});

test("a Lab state opens at its link, marked ready for the screenshot", async () => {
  await renderRouter(app, { initialUrl: "/lab/B02-code" });
  expect(await screen.findByTestId("lab-ready-B02-code")).toBeTruthy();
  expect(screen.getByTestId("signin-code-screen")).toBeTruthy();
});

test("the terms and the help open the site's pages (FQ28)", async () => {
  const opened = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await renderRouter(app, { initialUrl: "/connexion" });
  await fireEvent.press(await screen.findByTestId("signin-terms"));
  await fireEvent.press(screen.getByTestId("signin-lost"));
  await fireEvent.press(await screen.findByTestId("signin-support"));
  expect(opened.mock.calls).toEqual([
    ["https://monbro-site-dev.fly.dev/conditions"],
    ["https://monbro-site-dev.fly.dev/aide"],
  ]);
});
