// Pages opened from their address alone, a link or a notification, over Expo Router's testing library and the fake API in
// tests/fake-api.ts:
// - a page of the account's own (src/nav/OwnPage.tsx) sends a guest to its tab, which says to sign in, and asks the server
//   for nothing of it (T7; ux §22);
// - « Retour » leads somewhere where nothing is beneath (ux §04).
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  gounghin,
  installFakeApi,
  ouaga,
  pissy,
  published,
  removeFakeApi,
  session,
  theirOffer,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function press(found: ReturnType<typeof screen.getByTestId>) {
  await fireEvent.press(found);
  await settle();
}

const PAGES: [string, string][] = [
  ["/recherches/int_1", "/recherches"],
  ["/recherches/int_1/offres", "/recherches"],
  ["/recherches/int_1/offre?offre=off_1", "/recherches"],
  ["/recherches/int_1/conversation?fil=thr_1", "/recherches"],
  ["/recherches/int_1/modifier", "/recherches"],
  ["/recherches/int_1/zones", "/recherches"],
  ["/reserver?offre=off_1", "/recherches"],
  ["/reservations/res_1", "/moi"],
  ["/recu/pur_1", "/moi"],
  ["/recu/pur_1/avis", "/moi"],
  ["/assistance/case_1", "/moi"],
];

test.each(PAGES)("a guest who opens %s is on %s, and nothing of it was asked for", async (url, tab) => {
  await open(url);
  expect(screen).toHavePathname(tab);
  expect(screen.getByTestId(tab === "/moi" ? "me-sign-in" : "searches")).toBeTruthy();
  const own = /^\/v1\/(intents|offers|threads|reservations|purchases|support|me\/)/u;
  expect(world.calls.filter((call) => own.test(call.path)).map((call) => call.path)).toEqual([]);
});

test.each(PAGES)("signed in, %s stays: never a guest's tab while the session is read from the phone", async (url) => {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  theirOffer(published({ offers_received: 1 }));
  await open(url);
  expect(screen).toHavePathname(url.split("?")[0] ?? "");
});

test("« Numéro perdu » opened by its address goes back to sign-in", async () => {
  await open("/connexion/numero-perdu");
  await press(screen.getByLabelText(tb("signin.back")));
  expect(screen).toHavePathname("/connexion");
});

test("a guest's zones opened by their address go back to Accueil, once saved too", async () => {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await open("/mes-zones");
  await press(screen.getByLabelText(tb("prefs.back")));
  expect(screen).toHavePathname("/accueil");
  await screen.unmount();

  await open("/mes-zones");
  await press(screen.getByTestId(`guest-zone-${pissy.id}`));
  await press(screen.getByTestId("guest-zones-save"));
  expect(screen).toHavePathname("/accueil");
  expect(screen.getByTestId("home-zones")).toHaveTextContent(/\S \+ 1\szone/u);
});
