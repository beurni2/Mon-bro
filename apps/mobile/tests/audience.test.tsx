// M24 · Mon audience and M25 · Mon QR code (ADR-100; docs/plans/stage-6-app-mes-boutiques.md), over Expo Router's testing
// library and the fake API in tests/fake-api.ts:
// - a row of Boutique for whoever holds `manage_branches`, once buyers can see the shop, and for nobody else;
// - counts, never who (T9), this month's in words, read again each time;
// - the QR code is the public site's picture of the page's address, and « Partager » sends that address (T9);
// - offline, the counts as last read with their time (T52); a picture that doesn't come says so.
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Linking, Share } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { isPersistedKey, keys } from "../src/api/keys.ts";
import { audienceViewOf, countWords } from "../src/pro/audienceWords.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const PATH = `/v1/branches/${BRANCH}/audience`;
const SITE = "https://monbro-site-dev.fly.dev/boutique/pub_brn_mer_1_1";
const plain = (text: string) => text.replace(/[\u00a0\u202f\u2060\u200a]/gu, " ").trim();
const spoken = (testID: string) => plain(String(screen.getByTestId(testID).props.accessibilityLabel));
const COUNTS = {
  followers: 428,
  new_followers: 32,
  visits: 1240,
  product_views: 786,
  since: "2026-12-01T00:00:00Z",
};

/** Ben at Maison Awa's branch in Gounghin: its owner, or with a role given these capabilities. */
async function openAs(
  url: string,
  { status = "approved", capabilities }: { status?: string; capabilities?: string[] } = {},
) {
  addMerchant("Maison Awa", [gounghin], status);
  const access = world.pro.branches[0];
  if (access && capabilities) Object.assign(access, { roles: ["manager"], capabilities });
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  return renderRouter(app, { initialUrl: url });
}

describe("Mon audience (M24)", () => {
  test("a row of Boutique; the people who follow the shop, this month's new ones, its visits and its products looked at", async () => {
    world.audience = { ...COUNTS };
    await openAs("/pro/boutique");
    await fireEvent.press(await screen.findByTestId("shop-way-audience"));
    await screen.findByTestId("audience");
    expect(spoken("audience-followers")).toBe("428 personnes suivent votre boutique, dont 32 depuis le début du mois");
    expect(spoken("audience-visits")).toBe("1240 visites ce mois-ci");
    expect(spoken("audience-products")).toBe("786 consultations de vos produits ce mois-ci");
    expect(screen.getByText(countWords(1240))).toBeTruthy();
    expect(screen.getByText("+32 ce mois-ci")).toBeTruthy();
  });

  test("a server that doesn't count them yet: the ways to make the shop known, and no count", async () => {
    reply(`GET ${PATH}`, ...Array.from({ length: 4 }, () => () => Promise.resolve(refusal(404, "NOT_FOUND"))));
    await openAs("/pro/boutique/audience");
    expect(await screen.findByTestId("audience-qr")).toBeTruthy();
    expect(screen.queryByTestId("audience-followers")).toBeNull();
    expect(screen.queryByTestId("audience-visits")).toBeNull();
  });

  test("a shop nobody follows yet is told so, with the ways to make it known; one of each takes the singular", async () => {
    await openAs("/pro/boutique/audience");
    expect(await screen.findByText("Personne ne suit encore votre boutique.")).toBeTruthy();
    expect(screen.queryByText(/^\+/u)).toBeNull();
    expect(spoken("audience-visits")).toBe("0 visite ce mois-ci");
    expect(screen.getByTestId("audience-qr")).toBeTruthy();
    const one = audienceViewOf({ followers: 1, newFollowers: 1, visits: 1, productViews: 1 });
    expect([one.followersWords, one.visitsWords, one.productsWords]).toEqual([
      "personne suit votre boutique",
      "visite ce mois-ci",
      "consultation de vos produits ce mois-ci",
    ]);
  });

  test("counts only: a name or a list planted in the answer reaches neither the screen nor the phone's memory (T9)", async () => {
    world.audience = { ...COUNTS, followers_list: ["SENTINEL-AMINATA"], latest: { name: "SENTINEL-BEN" } };
    const { toJSON } = await openAs("/pro/boutique/audience");
    await screen.findByTestId("audience-followers");
    const key = keys.branch(BRANCH, "audience");
    expect(JSON.stringify(toJSON())).not.toContain("SENTINEL");
    expect(JSON.stringify(queryClient.getQueryData(key))).not.toContain("SENTINEL");
    expect(isPersistedKey(key)).toBe(false);
  });

  test("a manager finds it from their role", async () => {
    await openAs("/pro/boutique", { capabilities: ["answer_requests", "manage_branches"] });
    await fireEvent.press(await screen.findByTestId("shop-way-audience"));
    expect(await screen.findByTestId("audience")).toBeTruthy();
  });

  test("whoever may not manage the branch has no row for it", async () => {
    await openAs("/pro/boutique", { capabilities: ["answer_requests", "confirm_prices"] });
    await screen.findByTestId("shop-way-prices");
    expect(screen.queryByTestId("shop-way-audience")).toBeNull();
  });

  test.each(["audience", "qr"])("nor by a link to « %s », which reads nothing", async (page) => {
    await openAs(`/pro/boutique/${page}`, { capabilities: ["answer_requests", "confirm_prices"] });
    expect(await screen.findByTestId("denied-audience")).toBeTruthy();
    expect(sent("GET", PATH)).toHaveLength(0);
    expect(sent("GET", `/v1/branches/${BRANCH}/storefront-preview`)).toHaveLength(0);
  });

  test("before buyers can see the shop there's no row for it", async () => {
    await openAs("/pro/boutique", { status: "submitted" });
    await screen.findByTestId("verification-submitted");
    expect(screen.queryByTestId("shop-way-audience")).toBeNull();
  });

  test("nor, by a link, anything to share or a code: « Mon audience » says why", async () => {
    await openAs("/pro/boutique/qr", { status: "submitted" });
    expect(await screen.findByTestId("audience-unpublished")).toBeTruthy();
    expect(screen).toHavePathname("/pro/boutique/audience");
    expect(screen.queryByTestId("audience-share")).toBeNull();
    expect(screen.queryByTestId("audience-qr")).toBeNull();
  });

  test("without a connection, the counts as last read, with when (T52)", async () => {
    world.audience = { ...COUNTS };
    await openAs("/pro/boutique/audience");
    await screen.findByTestId("audience-followers");
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(await screen.findByTestId("audience-stale")).toBeTruthy();
    expect(spoken("audience-followers")).toContain("428 personnes");
  });
});

describe("Mon QR code (M25)", () => {
  test("the site's picture of the page's own address; the poster opens in the browser; sharing sends the address alone", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "dismissedAction", activityType: undefined });
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    await openAs("/pro/boutique/audience");
    await fireEvent.press(await screen.findByTestId("audience-qr"));
    const code = await screen.findByTestId("qr-code");
    expect(code.props.source).toEqual({ uri: `${SITE}/qr` });
    expect(code.props.accessibilityLabel).toBe("QR code de Maison Awa");
    expect(plain(String(screen.getByTestId("qr-shop").props.children))).toBe("Maison Awa · Gounghin");
    await fireEvent.press(screen.getByTestId("qr-print"));
    expect(openURL.mock.calls).toEqual([[`${SITE}/affiche`]]);
    await fireEvent.press(screen.getByTestId("qr-share"));
    expect(share.mock.calls.map(([content]) => plain(String((content as { message?: string }).message)))).toEqual([
      `Découvre Maison Awa sur Mon Bro :\n${SITE}`,
    ]);
    share.mockClear();
    openURL.mockClear();
  });

  test("a picture that doesn't come says so, and « Réessayer » asks for it again", async () => {
    await openAs("/pro/boutique/qr");
    await fireEvent(await screen.findByTestId("qr-code"), "error");
    expect(screen.getByTestId("qr-failed")).toBeTruthy();
    expect(screen.queryByTestId("qr-code")).toBeNull();
    await fireEvent.press(screen.getByTestId("qr-retry"));
    expect(screen.getByTestId("qr-code")).toBeTruthy();
  });
});
