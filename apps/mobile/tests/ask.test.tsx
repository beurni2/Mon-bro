// « Demander le prix » as a buyer uses it (Stage 3, slice 5; B11 / Aucun prix, B12, B08 / Prix demandés;
// docs/plans/stage-3-ask-price.md), over Expo Router's testing library and the fake API:
// - one press, one request, under one key until the server has answered (T54), to the zones shown;
// - a private answer is this buyer's alone (T11, A07): never in the comparison, on Accueil or on the phone's
//   storage, another buyer's request reads like none (T7), and it leaves at its 24th hour (T2);
// - no shop to ask is said before anything goes; a guest signs in and comes back to the same pack (T19).
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import {
  app,
  askedFor,
  askedReply,
  ben,
  follow,
  gounghin,
  held,
  installFakeApi,
  LEAD_SENTINELS,
  ouaga,
  patteDoie,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  type Entry,
  type FakePack,
  world,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const ASK = "/v1/price-inquiries";
const MINE = "/v1/me/price-inquiries";
const COUNT = "/v1/price-inquiry-counts";
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque du Marché", attributes: [] });
const RIZ = pack("var_riz_25", "Riz parfumé · Marque du Marché · sac de 25 kg");
const FARINE = pack("var_farine", "Farine de blé · sac de 50 kg");
const page = `/prix-du-jour/${RIZ.id}`;
const LIST = "/prix-du-jour/demandes";

/** The rice, followed, without a price; four shops of Gounghin, Pissy and Patte d'Oie sell it. */
const rice = (more: Partial<FakePack> = {}) =>
  follow(RIZ, [], {
    sellers: [
      { shop: "Maison Awa", zone: gounghin },
      { shop: "Boutique A", zone: gounghin },
      { shop: "Alimentation Wend", zone: pissy },
      { shop: "Chez Paul", zone: patteDoie },
    ],
    ...more,
  });
/** The server reads at 08:00 on 9 December 2026. */
const awa = (amount = 13_800, answeredAt = "2026-12-09T07:30:00.000Z") => ({
  shop: "Maison Awa",
  zone: gounghin,
  amount,
  answeredAt,
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) await settle(Math.min(left, 10_000));
}
function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
}
async function open(url: string) {
  signIn();
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const spoken = (testID: string) => plain(String(screen.getByTestId(testID).props.accessibilityLabel));
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
const disabled = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;

test("one press asks the shops of the zones shown; the same page says until when they may answer, and nothing else opens (B12 / Envoyée)", async () => {
  rice();
  await open(page);
  expect(screen.getByTestId("ask-who")).toHaveTextContent(
    "3 boutiques recevront ta demande, sans ton nom ni ton numéro.",
  );
  expect(sent("POST", COUNT)[0]?.body).toEqual({ variant_id: RIZ.id, zone_ids: [gounghin.id, pissy.id] });
  await press("ask-price");
  expect(sent("POST", ASK)).toHaveLength(1);
  // The pack and the zones: no name, number, budget or note goes with them.
  expect(sent("POST", ASK)[0]?.body).toEqual({ variant_id: RIZ.id, zone_ids: [gounghin.id, pissy.id] });
  expect(sent("POST", ASK)[0]?.key).toBeTruthy();
  expect(screen).toHavePathname(page);
  expect(screen.getByTestId("ask-sent")).toHaveTextContent(
    /^Demande envoyée aux boutiques concernées\.Elles peuvent répondre jusqu’au 10.décembre à 8.h\. Tu retrouveras la réponse dans Recherches\.$/u,
  );
  expect(screen.queryByTestId("ask-price")).toBeNull();
  // More zones may still be added (D7).
  expect(screen.getByTestId("day-widen")).toBeTruthy();
});

test("pressed twice while it goes: one request (T54)", async () => {
  rice();
  await open(page);
  const slow = held();
  reply(`POST ${ASK}`, slow.reply);
  await press("ask-price");
  expect(disabled("ask-price")).toBe(true);
  await press("ask-price");
  expect(sent("POST", ASK)).toHaveLength(1);
  await slow.release();
  await settle();
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
  expect(world.inquiries).toHaveLength(1);
});

test("a lost answer says so and nothing more; the next press sends the same request under the same key", async () => {
  rice();
  await open(page);
  reply(`POST ${ASK}`, noAnswer);
  await press("ask-price");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("ask.unconfirmed"));
  expect(screen.queryByTestId("ask-sent")).toBeNull();
  await press("ask-price");
  const tries = sent("POST", ASK);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
});

test("no shop to ask: said before anything is sent, with no button; the same when the last one left meanwhile", async () => {
  const one = rice({ sellers: [] });
  await open(page);
  expect(screen.getByTestId("ask-nobody")).toHaveTextContent(tb("ask.nobody"));
  expect(screen.queryByTestId("ask-price")).toBeNull();
  expect(screen.getByTestId("day-widen")).toBeTruthy();
  await screen.unmount();

  queryClient.clear();
  one.sellers = [{ shop: "Maison Awa", zone: gounghin }];
  await open(page);
  expect(screen.getByTestId("ask-who")).toHaveTextContent(tb("ask.shopsOne"));
  one.sellers = [];
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await press("ask-price");
  expect(announced.mock.calls.map(([text]) => text)).toEqual([tb("ask.nobody")]);
  expect(screen.getByTestId("ask-nobody")).toBeTruthy();
  expect(screen.queryByTestId("ask-price")).toBeNull();
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  expect(world.inquiries).toEqual([]);
});

test("a count that can't be read holds nobody back, and says no number", async () => {
  rice();
  reply(`POST ${COUNT}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 60 }));
  await open(page);
  expect(screen.getByTestId("ask-who")).toHaveTextContent(tb("ask.someShops"));
  await press("ask-price");
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
});

test("a price confirmed meanwhile: said, and the comparison shows it in place of the request", async () => {
  const one = rice();
  await open(page);
  one.prices = [{ shop: "Maison Awa", zone: gounghin, amount: 14_500, confirmedAt: "2026-12-09T07:59:00.000Z" }];
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await press("ask-price");
  expect(announced.mock.calls.map(([text]) => text)).toEqual([tb("ask.priceNow")]);
  expect(plain(String(screen.getByTestId("day-summary").props.children))).toBe("1 boutique · 14 500 F CFA");
  for (const id of ["ask-price", "ask-sent", "ask-notice"]) expect(screen.queryByTestId(id)).toBeNull();
  expect(world.inquiries).toEqual([]);
});

test("too many tries: the wait is counted down, the button held until it ends", async () => {
  rice();
  await open(page);
  reply(`POST ${ASK}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("ask-price");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tooManyTitle(42));
  expect(disabled("ask-price")).toBe(true);
  await pass(20_000);
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(/00:2[012]/u);
  await pass(23_000);
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  await press("ask-price");
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
});

test("offline, nothing can be asked, and the page says why (T52)", async () => {
  rice();
  await open(page);
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(disabled("ask-price")).toBe(true);
  expect(screen.getByTestId("ask-who")).toHaveTextContent(tb("ask.offline"));
  expect(sent("POST", ASK)).toEqual([]);
});

test("a zone added once the request is out can be asked too, alone; then the page only says it was sent (D7, T17)", async () => {
  const one = rice();
  askedFor(one, { askedAt: "2026-12-09T07:00:00.000Z" });
  await open(page);
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
  expect(screen.queryByTestId("ask-price")).toBeNull();
  await press("day-widen");
  await press(`publish-zone-${patteDoie.id}`);
  await press("zones-done");
  expect(screen.getByTestId("ask-price").props.accessibilityLabel).toBe("Demander aussi à Patte d’Oie");
  expect(screen.getByTestId("ask-who")).toHaveTextContent(tb("ask.shopsOne"));
  await press("ask-price");
  expect(sent("POST", ASK).map((call) => call.body)).toEqual([{ variant_id: RIZ.id, zone_ids: [patteDoie.id] }]);
  expect(screen.queryByTestId("ask-price")).toBeNull();
  // The same request, its time unchanged (A07).
  expect(world.inquiries).toHaveLength(1);
  expect(screen.getByTestId("ask-sent")).toHaveTextContent(/jusqu’au 10.décembre à 7.h\./u);
  // Mes zones didn't move: nothing else is written.
  const written = world.calls.filter((call) => call.method !== "GET" && call.path !== COUNT);
  expect(written.map((call) => call.path)).toEqual([ASK]);
});

test("a guest reads what asking does without a number, signs in, and comes back to the same pack and zones, whatever the account's own (T19)", async () => {
  rice();
  world.profile = { ...ben(), zones: [pissy] };
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: page });
  await settle();
  expect(screen.getByTestId("ask-who")).toHaveTextContent(tb("ask.someShops"));
  expect(sent("POST", COUNT)).toEqual([]);
  expect(sent("GET", MINE)).toEqual([]);
  await press("day-widen");
  await press(`publish-zone-${patteDoie.id}`);
  await press("zones-done");
  await press("ask-price");
  expect(screen).toHavePathname("/connexion");
  expect(sent("POST", ASK)).toEqual([]);
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle();
  expect(screen).toHavePathname(page);
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Pissy, Patte d’Oie et Gounghin");
  // Nothing was asked in their place: the press is theirs.
  expect(sent("POST", ASK)).toEqual([]);
  expect(screen.getByTestId("ask-who")).toHaveTextContent(/^4 boutiques/u);
  await press("ask-price");
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
});

test("zones a guest added, then left, aren't there the next time (T17)", async () => {
  rice();
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: "/accueil" });
  await settle();
  await press("home-prices-compare");
  await press(`day-pack-${RIZ.id}`);
  await press("day-widen");
  await press(`publish-zone-${patteDoie.id}`);
  await press("zones-done");
  await press("ask-price");
  expect(screen).toHavePathname("/connexion");
  for (const path of [page, "/prix-du-jour", "/accueil"]) {
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(screen).toHavePathname(path);
  }
  await press("home-prices-compare");
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin");
  expect(screen.getByTestId("day-zones")).not.toHaveTextContent(/Patte/u);
});

test("a private answer reads as one on its own page: whose, how much, when, until when, for this buyer (T11, A07)", async () => {
  const one = rice();
  const mine = askedFor(one, {
    askedAt: "2026-12-09T07:00:00.000Z",
    answers: [awa(), { ...awa(13_500), shop: "Boutique A" }],
  });
  await open(page);
  // One line away from the comparison, never in it.
  expect(screen.getByTestId("day-answers").props.accessibilityLabel).toBe("2 réponses privées");
  expect(screen.queryByText(/13.800|13.500/u)).toBeNull();
  await press("day-answers");
  expect(screen).toHavePathname(`${LIST}/${mine.id}`);
  const answers = screen
    .getAllByTestId(/^answer-ans_.*-words$/u)
    .map((it) => plain(String(it.props.accessibilityLabel)));
  // Cheapest first, as the server orders them.
  expect(answers.map((words) => words.split(". ")[0])).toEqual([
    "Réponse privée de Boutique A",
    "Réponse privée de Maison Awa",
  ]);
  expect(answers[1]).toMatch(/Gounghin\. 13 ?800 francs CFA\. Répondu le .*9 décembre 2026/u);
  expect(
    screen.getAllByText(/^Répondu aujourd’hui à 07:30\. Ce prix est pour toi, jusqu’au 10.décembre à 07:30\.$/u),
  ).toHaveLength(2);
  // No public price: nothing says there is one, and no way to an empty comparison.
  expect(screen.queryByTestId("asked-retail")).toBeNull();
  await press(`answer-shop-ans_${mine.id}_maison_awa`);
  expect(screen).toHavePathname("/boutique/maison_awa");
});

test("nothing of a private answer is kept on the phone, and nothing of anyone else is shown (T8, T9, T14)", async () => {
  const one = rice();
  const mine = askedFor(one, { answers: [awa()] });
  await open(`${LIST}/${mine.id}`);
  expect(screen.getByText("Réponse privée de Maison Awa")).toBeTruthy();
  await act(() => {
    void testRouter.push("/accueil");
  });
  await settle();
  expect(spoken("home-asked")).toBe("Mes prix demandés. 1 réponse privée");
  const kept = persisted();
  for (const secret of ["13800", "ans_", mine.id, "asked", LEAD_SENTINELS.name, "Debby-sentinel", "987654"])
    expect([secret, kept.includes(secret)]).toEqual([secret, false]);
  const memory = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
  );
  for (const secret of [LEAD_SENTINELS.name, LEAD_SENTINELS.phone, "Debby-sentinel", "987654"])
    expect([secret, memory.includes(secret)]).toEqual([secret, false]);
});

test("another buyer's request reads like one that isn't there (T7)", async () => {
  const one = rice();
  const theirs = askedFor(one, { other: true, answers: [awa()] });
  await open(`${LIST}/${theirs.id}`);
  expect(screen.getByTestId("asked-gone")).toHaveTextContent(tb("ask.gone"));
  expect(screen.queryByText(/Maison Awa/u)).toBeNull();
  await screen.unmount();
  queryClient.clear();
  await open(`${LIST}/inq_never`);
  expect(screen.getByTestId("asked-gone")).toHaveTextContent(tb("ask.gone"));
});

test("a public price since stands apart from the private answer, each labelled, with the way to them all in the zones asked (Gate B)", async () => {
  const one = rice({
    prices: [
      { shop: "Chez Paul", zone: patteDoie, amount: 14_200, confirmedAt: "2026-12-09T07:40:00.000Z" },
      { shop: "Boutique A", zone: gounghin, amount: 14_900, confirmedAt: "2026-12-09T07:45:00.000Z" },
    ],
  });
  const mine = askedFor(one, { zones: [gounghin, pissy, patteDoie], answers: [awa()] });
  await open(`${LIST}/${mine.id}`);
  expect(screen.getByText("Réponse privée de Maison Awa")).toBeTruthy();
  const retail = screen.getByTestId("asked-retail");
  expect(retail).toHaveTextContent(
    /^Prix en boutiqueChez Paul · Patte d’Oie14.200.F.CFAEn stock · confirmé aujourd’hui à 07:40/u,
  );
  expect(retail).not.toHaveTextContent(/13.800/u);
  await press("asked-prices");
  expect(screen).toHavePathname(page);
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin, Pissy et Patte d’Oie");
  const shops = screen
    .getAllByTestId(/^day-price-.*-words$/u)
    .map((it) => plain(String(it.props.accessibilityLabel)).split(".")[0]);
  expect(shops).toEqual(["Chez Paul · Patte d’Oie", "Boutique A · Gounghin"]);
  expect(screen.queryByText(/13.800/u)).toBeNull();
});

test("an answer leaves at its 24th hour with the page open; « Demander à nouveau » makes a new request in the same zones (T2)", async () => {
  const one = rice();
  const mine = askedFor(one, {
    askedAt: "2026-12-08T07:50:00.000Z",
    zones: [gounghin],
    answers: [awa(13_800, "2026-12-08T08:02:00.000Z")],
  });
  await open(`${LIST}/${mine.id}`);
  await pass(119_000 - 400);
  expect(screen.getByText("Réponse privée de Maison Awa")).toBeTruthy();
  world.priceTime = "2026-12-09T08:02:00.000Z";
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await pass(1_000);
  await settle();
  expect(announced).toHaveBeenCalledWith(tb("ask.over"));
  expect(screen.queryByText("Réponse privée de Maison Awa")).toBeNull();
  expect(screen.getByTestId("asked-over")).toHaveTextContent(tb("ask.over"));
  await press("asked-again");
  expect(sent("POST", ASK).map((call) => call.body)).toEqual([{ variant_id: RIZ.id, zone_ids: [gounghin.id] }]);
  expect(screen).toHavePathname(`${LIST}/inq_2`);
  expect(screen.getByTestId("ask-sent")).toHaveTextContent(/jusqu’au 10.décembre à 08:02\.$/u);
});

test("a request nobody answered in time says so, and asks again; one still open says until when", async () => {
  const one = rice();
  const mine = askedFor(one, { askedAt: "2026-12-08T07:00:00.000Z" });
  await open(`${LIST}/${mine.id}`);
  expect(screen.getByTestId("asked-none")).toHaveTextContent(tb("ask.noneBody"));
  await press("asked-again");
  expect(screen.queryByTestId("asked-none")).toBeNull();
  expect(screen.getByTestId("ask-sent")).toHaveTextContent(/jusqu’au 10.décembre à 8.h\.$/u);
});

test("asked again once no shop is left, or once the pack isn't followed any more: the page says so, and nothing is made (T65)", async () => {
  const one = rice();
  const mine = askedFor(one, { askedAt: "2026-12-08T07:00:00.000Z" });
  await open(`${LIST}/${mine.id}`);
  one.sellers = [];
  await press("asked-again");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("ask.nobody"));
  expect(screen.getByTestId("asked-again")).toBeTruthy();
  one.followed = false;
  await press("asked-again");
  expect(screen.getByTestId("asked-not-followed")).toBeTruthy();
  expect(screen.queryByTestId("asked-again")).toBeNull();
  expect(world.inquiries).toHaveLength(1);
});

test("a pack no longer followed can't be asked for again; an answer already given still reads", async () => {
  const one = rice({ followed: false });
  const answered = askedFor(one, { answers: [awa()] });
  await open(`${LIST}/${answered.id}`);
  expect(screen.getByText("Réponse privée de Maison Awa")).toBeTruthy();
  await screen.unmount();
  queryClient.clear();
  answered.answers = [];
  await open(`${LIST}/${answered.id}`);
  expect(screen.getByTestId("asked-not-followed")).toHaveTextContent(tb("ask.notFollowed"));
  expect(screen.queryByTestId("asked-again")).toBeNull();
});

test("« Mes prix demandés » says where each stands, and asks again on the line nobody answered (B08)", async () => {
  const answered = askedFor(rice(), { answers: [awa()] });
  const flour = follow(FARINE, [], { sellers: [{ shop: "Alimentation Wend", zone: pissy }] });
  const ended = askedFor(flour, { askedAt: "2026-12-07T07:00:00.000Z", zones: [pissy] });
  await open("/recherches");
  expect(spoken("searches-asked")).toBe("Mes prix demandés. 1 réponse privée");
  await press("searches-asked");
  expect(screen).toHavePathname(LIST);
  expect(spoken(`asked-row-${answered.id}`)).toBe(`${RIZ.title}. 1 réponse privée`);
  expect(screen.getByTestId(`asked-row-${ended.id}`)).toHaveTextContent(
    `${FARINE.title}${tb("ask.none")}${tb("ask.again")}`,
  );
  await press(`asked-again-${ended.id}`);
  expect(sent("POST", ASK).map((call) => call.body)).toEqual([{ variant_id: FARINE.id, zone_ids: [pissy.id] }]);
  expect(screen.queryByTestId(`asked-again-${ended.id}`)).toBeNull();
  expect(screen.getByTestId("asked-row-inq_3")).toHaveTextContent(/En attente jusqu’au 10.décembre à 8.h$/u);
  await press(`asked-row-${answered.id}`);
  expect(screen).toHavePathname(`${LIST}/${answered.id}`);
});

test("a line whose request can't go says why, under it alone", async () => {
  const flour = follow(FARINE, [], { sellers: [{ shop: "Alimentation Wend", zone: pissy }] });
  const first = askedFor(flour, { askedAt: "2026-12-07T07:00:00.000Z" });
  const second = askedFor(rice(), { askedAt: "2026-12-07T06:00:00.000Z" });
  await open(LIST);
  reply(`POST ${ASK}`, noAnswer);
  await press(`asked-again-${second.id}`);
  expect(screen.getAllByTestId("ask-notice")).toHaveLength(1);
  expect(screen.getByTestId(`asked-row-${second.id}`)).toHaveTextContent(/La réponse n’est pas arrivée/u);
  expect(screen.getByTestId(`asked-row-${first.id}`)).not.toHaveTextContent(/La réponse n’est pas arrivée/u);
});

test("« 1 réponse privée » leaves Accueil, Recherches and the pack's page when the answer ends, read again or not (T2)", async () => {
  const one = rice();
  askedFor(one, { askedAt: "2026-12-08T07:00:00.000Z", answers: [awa(13_800, "2026-12-08T08:02:00.000Z")] });
  const read = `GET ${MINE}`;
  for (const [url, line] of [
    ["/accueil", "home-asked"],
    ["/recherches", "searches-asked"],
    [page, "day-answers"],
  ] as const) {
    world.priceTime = "2026-12-09T08:00:00.000Z";
    await open(url);
    expect(spoken(line)).toMatch(/1 réponse privée$/u);
    const before = sent("GET", MINE).length;
    // The server can't be read again: the count leaves all the same.
    const slow = held();
    reply(read, slow.reply);
    await pass(119_000);
    expect(spoken(line)).toMatch(/1 réponse privée$/u);
    world.priceTime = "2026-12-09T08:02:00.000Z";
    await pass(2_000);
    expect(screen.queryByText("1 réponse privée")).toBeNull();
    await slow.release();
    await settle();
    expect(sent("GET", MINE)).toHaveLength(before + 1);
    expect(screen.queryByText("1 réponse privée")).toBeNull();
    await screen.unmount();
    queryClient.clear();
  }
});

test("Recherches and Accueil say nothing of it before anything was asked, nor to a guest; Accueil only once an answer holds", async () => {
  await open("/recherches");
  expect(screen.queryByTestId("searches-asked")).toBeNull();
  await screen.unmount();
  queryClient.clear();
  askedFor(rice());
  await open("/recherches");
  expect(spoken("searches-asked")).toBe("Mes prix demandés");
  await act(() => {
    void testRouter.navigate("/accueil");
  });
  await settle();
  expect(screen.queryByTestId("home-asked")).toBeNull();
  await screen.unmount();
  // A guest on a phone where Ben asked: no line, and nothing read of his.
  queryClient.clear();
  SecureStore.__items.clear();
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  world.inquiries = [];
  askedFor(rice(), { answers: [awa()] });
  world.calls = [];
  await renderRouter(app, { initialUrl: "/accueil" });
  await settle();
  expect(screen.getByTestId("home-prices")).toBeTruthy();
  expect(screen.queryByTestId("home-asked")).toBeNull();
  await act(() => {
    void testRouter.push(page);
  });
  await settle();
  expect(screen.getByTestId("ask-who")).toHaveTextContent(tb("ask.someShops"));
  expect(screen.queryByTestId("day-answers")).toBeNull();
  await act(() => {
    router.push(LIST);
  });
  await settle();
  expect(screen).toHavePathname("/recherches");
  await act(() => {
    router.push(`${LIST}/inq_1`);
  });
  await settle();
  expect(screen).toHavePathname("/recherches");
  expect(screen.queryByTestId("searches-asked")).toBeNull();
  expect(world.calls.filter((call) => /inquir/u.test(call.path))).toEqual([]);
});

test("shops still being counted: the button waits, and says no one would read it only once that's known", async () => {
  rice({ sellers: [] });
  const slow = held();
  reply(`POST ${COUNT}`, slow.reply);
  await open(page);
  expect(disabled("ask-price")).toBe(true);
  expect(screen.queryByTestId("ask-who")).toBeNull();
  await slow.release();
  await settle();
  expect(screen.getByTestId("ask-nobody")).toBeTruthy();
  expect(screen.queryByTestId("ask-price")).toBeNull();
});

test("the answer lost though the server made the request: the page reads it again and says it was sent, once", async () => {
  const one = rice();
  await open(page);
  reply(`POST ${ASK}`, () => {
    askedFor(one);
    return noAnswer();
  });
  await press("ask-price");
  await settle();
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
  expect(screen.queryByTestId("ask-notice")).toBeNull();
  expect(screen.queryByTestId("ask-price")).toBeNull();
});

test("gone back while the request was out: the pack opened again says it was sent", async () => {
  rice();
  await open("/prix-du-jour");
  await press(`day-pack-${RIZ.id}`);
  const slow = held();
  reply(`POST ${ASK}`, slow.reply);
  await press("ask-price");
  await act(() => {
    void testRouter.back();
  });
  await settle();
  // Opened again before the answer is there: then it shows by itself.
  await press(`day-pack-${RIZ.id}`);
  expect(screen.getByTestId("ask-price")).toBeTruthy();
  await slow.release();
  await settle();
  expect(screen.getByTestId("ask-sent")).toBeTruthy();
  expect(screen.queryByTestId("ask-price")).toBeNull();
});

test("signed out while the request was out: its answer puts nothing back (T14)", async () => {
  rice();
  await open(page);
  const slow = held();
  reply(`POST ${ASK}`, slow.reply);
  await press("ask-price");
  await screen.unmount();
  queryClient.clear();
  await slow.release();
  await settle();
  expect(
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey),
    ),
  ).toBe("[]");
});

test("a request whose time ends in front of the buyer: nothing is said of the answer before the server was read again, on its page and in the list (T2)", async () => {
  // Open until 08:02; Maison Awa answers in its last minute, unseen.
  const one = rice();
  const mine = askedFor(one, { askedAt: "2026-12-08T08:02:00.000Z" });
  for (const [url, waiting, answered] of [
    [`${LIST}/${mine.id}`, "asked", "Réponse privée de Maison Awa"],
    [LIST, "asked-list", "1 réponse privée"],
  ] as const) {
    world.priceTime = "2026-12-09T08:00:00.000Z";
    mine.answers = [];
    await open(url);
    expect(screen.getByText(/jusqu’au 9.décembre à 08:02|jusqu’à aujourd’hui à 08:02|08:02/u)).toBeTruthy();
    mine.answers = [awa(13_800, "2026-12-09T08:01:00.000Z")];
    world.priceTime = "2026-12-09T08:02:00.000Z";
    const slow = held();
    reply(url === LIST ? `GET ${MINE}` : `GET /v1/price-inquiries/${mine.id}`, slow.reply);
    await pass(121_000);
    expect(screen.getByTestId(waiting)).toBeTruthy();
    for (const words of [tb("ask.none"), tb("ask.noneBody"), tb("ask.again")])
      expect(screen.queryByText(words)).toBeNull();
    const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await slow.release();
    await settle();
    expect(screen.getByText(answered)).toBeTruthy();
    if (url !== LIST) expect(announced).toHaveBeenCalledWith("1 réponse privée");
    await screen.unmount();
    queryClient.clear();
  }
});

test("a zone closed since: said, Mes zones read again, and the way to other zones from the request's page", async () => {
  const mine = askedFor(rice(), { askedAt: "2026-12-08T07:00:00.000Z" });
  await open(`${LIST}/${mine.id}`);
  const before = sent("GET", "/v1/me").length;
  reply(`POST ${ASK}`, refusal(409, "ZONE_NOT_ACTIVE"));
  await press("asked-again");
  expect(screen.getByTestId("ask-notice")).toHaveTextContent(tb("ask.zoneClosed"));
  expect(sent("GET", "/v1/me").length).toBeGreaterThan(before);
  await press("ask-zones");
  expect(screen).toHavePathname(page);
  // Mes zones there, without those of the request.
  expect(screen.getByTestId("day-zones")).toHaveTextContent("Gounghin et Pissy");
  expect(screen.getByTestId("ask-price")).toBeTruthy();
  expect(screen.queryByTestId("ask-zones")).toBeNull();
});

test("an answer about another pack, or another request, is never shown as this one's (T64)", async () => {
  const flour = askedFor(follow(FARINE, [], { sellers: [{ shop: "Alimentation Wend", zone: pissy }] }), {
    answers: [awa()],
  });
  const mine = askedFor(rice(), { askedAt: "2026-12-08T07:00:00.000Z" });
  const theirs = askedReply(flour);
  reply(`GET /v1/price-inquiries/${mine.id}`, theirs, theirs, theirs);
  await open(`${LIST}/${mine.id}`);
  await settle(10_000);
  expect(screen.queryByText("Réponse privée de Maison Awa")).toBeNull();
  await screen.unmount();
  queryClient.clear();
  await open(page);
  reply(`POST ${ASK}`, theirs);
  await press("ask-price");
  expect(screen.queryByTestId("ask-sent")).toBeNull();
  expect(screen.getByTestId("ask-notice")).toBeTruthy();
});

test("a shop without a public page has no way to one", async () => {
  const mine = askedFor(rice(), { answers: [{ ...awa(), page: false }] });
  await open(`${LIST}/${mine.id}`);
  expect(screen.getByText("Réponse privée de Maison Awa")).toBeTruthy();
  expect(screen.queryByTestId(/^answer-shop-/u)).toBeNull();
});

test("offline, a request shows what was read, with when (T52)", async () => {
  const mine = askedFor(rice(), { answers: [awa()] });
  await open(`${LIST}/${mine.id}`);
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByTestId("day-stale")).toHaveTextContent(/Hors connexion/u);
  expect(screen.getByText("Réponse privée de Maison Awa")).toBeTruthy();
});
