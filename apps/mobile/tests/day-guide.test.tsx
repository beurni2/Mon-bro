// B10's search in the buyer's own words, by voice too, as a person uses it (Stage 3, slice 10; ai §8.1;
// docs/plans/stage-3-app-price-guidance.md), over Expo Router's testing library, the fake API in
// tests/fake-api.ts and the fake microphone (tests/setup.ts's `expo-audio`):
// - what's typed still shortens the list on the phone: no word goes to a server until the buyer asks, and
//   only once nothing followed has them; a guest's never do (T68, ai §16.2);
// - a session for the zones compared, in its own mode (T66), started by the first words or the microphone,
//   one message under one key across its retries (T54), discarded once as the page closes (T14);
// - one question at most, in the app's words with the catalog's labels, the packs found under it (T47, T67);
//   every amount is the list's own, a shop's, never the session's word (T2, T67);
// - whenever the server can't answer, the list and its own search are all there (T69);
// - a recording goes on the session's own paths, its transcript editable and sent only by « Continuer » (T70).
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import {
  app,
  ben,
  type DayTurn,
  type Entry,
  follow,
  gounghin,
  guidanceStep,
  held,
  installFakeApi,
  json,
  ouaga,
  patteDoie,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  STORAGE,
  TCL,
  world,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
type Audio = {
  permission: { granted: boolean; canAskAgain: boolean };
  size: number;
  duration: number | null;
  started: number;
  live: Set<{ recording: boolean }>;
};
const audio = jest.requireMock<{ __audio: Audio }>("expo-audio").__audio;

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(async () => {
  await installFakeApi();
  Object.assign(audio, { permission: { granted: true, canAskAgain: true }, size: 4_000, duration: 5_000 });
  world.dayGuide.on = true;
});
afterEach(() => {
  removeFakeApi();
  jest.restoreAllMocks();
});
afterAll(() => {
  queryClient.clear();
});

const LIST = "/prix-du-jour";
const START = "/v1/daily-price-guidance";
const GUIDE = `${START}/aig_day_1`;
const MESSAGES = `${GUIDE}/messages`;
const ANSWERS = `${GUIDE}/answers`;
const RECORDINGS = `${GUIDE}/recordings`;
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque", attributes: [] });
const MARCHE = pack("var_riz_marche_25", "Riz parfumé · Marque du Marché · sac de 25 kg");
const MARCHE_5 = pack("var_riz_marche_5", "Riz parfumé · Marque du Marché · sac de 5 kg");
const GRENIER = pack("var_riz_grenier_25", "Riz parfumé · Marque du Grenier · sac de 25 kg");
const HUILE = pack("var_huile", "Huile végétale · bidon de 5 L");
const price = (shop: string, zone: typeof gounghin, amount: number) => ({
  shop,
  zone,
  amount,
  confirmedAt: "2026-12-09T07:40:00.000Z",
});
const explicit = { source: "explicit", confirmation_required: false };
const waiting = { source: "explicit", confirmation_required: true };
const WORDS = "le prix du riz";

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function type(words: string) {
  await fireEvent.changeText(screen.getByTestId("day-search"), words);
  await settle();
}
/** Four packs followed, one with a price. */
function shelves() {
  return {
    marche: follow(MARCHE, [price("Alimentation Wend", pissy, 14_000)]),
    marche5: follow(MARCHE_5),
    grenier: follow(GRENIER),
    huile: follow(HUILE),
  };
}
async function open({ zones = [gounghin, pissy] } = {}) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones };
  const router = await renderRouter(app, { initialUrl: LIST });
  await settle();
  return router;
}
const packs = () =>
  screen.queryAllByTestId(/^day-pack-[^.]*(?<!-prices)$/u).map((one) => String(one.props.testID).slice(9));
const questions = () => screen.queryByTestId("day-question");
const network = () => Promise.reject<Response>(new TypeError("Network request failed"));

const brandTurn = (all: ReturnType<typeof shelves>): DayTurn => ({
  step: {
    ...guidanceStep("choose_value", "choose_brand", { skippable: true }),
    names: ["Marque du Grenier", "Marque du Marché"],
  },
  filters: { name: { value: "riz", ...explicit } },
  packs: [all.marche, all.grenier, all.marche5],
});
const foundTurn = (...found: ReturnType<typeof follow>[]): DayTurn => ({
  status: "ready_for_review",
  step: guidanceStep("choose_product", "choose_product", { entry_ids: found.map((one) => one.entry.id) }),
  packs: found,
});

test("what's typed shortens the list on the phone; words nothing followed has go only when the buyer asks", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  await open();
  await type("riz 25 kg");
  expect(packs()).toEqual([MARCHE.id, GRENIER.id]);
  expect(screen.queryByTestId("day-ask")).toBeNull();
  // The keyboard's search key asks nothing more of a list that has it.
  await fireEvent(screen.getByTestId("day-search"), "submitEditing");
  await type(WORDS);
  // Nothing says « Aucun produit trouvé » before the words were read.
  expect(packs()).toEqual([]);
  expect(screen.queryByTestId("day-no-match")).toBeNull();
  expect(screen.queryByTestId("day-propose")).toBeNull();
  expect(sent("POST", START)).toHaveLength(0);
  await press("day-ask");
  expect(sent("POST", START)).toHaveLength(1);
  expect(sent("POST", START)[0]?.body).toEqual({ zone_ids: [gounghin.id, pissy.id] });
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(sent("POST", MESSAGES)[0]).toMatchObject({ body: { text: WORDS }, ifMatch: '"1"' });
  expect(sent("POST", MESSAGES)[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  // One question, the app's; the packs found under it, open to a tap, with the shops' prices.
  expect(questions()).toHaveTextContent(tb("daily.whichBrand"), { exact: false });
  expect(packs()).toEqual([MARCHE.id, GRENIER.id, MARCHE_5.id]);
  expect(screen.getByTestId(`day-pack-${MARCHE.id}-prices`)).toHaveTextContent(/^14 000 F.*1 boutique$/u);
  await press(`day-pack-${GRENIER.id}`);
  expect(screen).toHavePathname(`${LIST}/${GRENIER.id}`);
});

test("the keyboard's search key asks as « Rechercher » does", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(` ${WORDS} `);
  await fireEvent(screen.getByTestId("day-search"), "submitEditing");
  await settle();
  expect(sent("POST", MESSAGES).map((one) => one.body)).toEqual([{ text: WORDS }]);
  expect(packs()).toEqual([MARCHE.id]);
});

test("a tap answers with no second message; « Je ne sais pas » filters nothing", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  world.dayGuide.afterTaps.push(
    {
      step: {
        ...guidanceStep("choose_value", "choose_size", { skippable: true }),
        sizes: [
          { value: 0.75, unit: "l" },
          { value: 25, unit: "kg" },
        ],
      },
      packs: [all.marche, all.grenier, all.marche5],
    },
    foundTurn(all.marche, all.grenier),
  );
  await open();
  await type(WORDS);
  await press("day-ask");
  await fireEvent.press(screen.getByText(tb("compose.dontKnow")));
  await settle();
  expect(sent("POST", ANSWERS)[0]).toMatchObject({ body: { kind: "clear", field: "brand" }, ifMatch: '"2"' });
  expect(questions()).toHaveTextContent(tb("daily.whichSize"), { exact: false });
  expect(screen.getByText("0,75\u00a0L")).toBeTruthy();
  await fireEvent.press(screen.getByText("25\u00a0kg"));
  await settle();
  expect(sent("POST", ANSWERS)[1]?.body).toEqual({ kind: "size", size: { value: 25, unit: "kg" } });
  expect(questions()).toBeNull();
  expect(packs()).toEqual([MARCHE.id, GRENIER.id]);
  expect(sent("POST", MESSAGES)).toHaveLength(1);
});

test("what waits for a tap is confirmed in one; with several, one can be removed first", async () => {
  const all = shelves();
  world.dayGuide.next.push({
    step: guidanceStep("confirm_values", "confirm_values"),
    filters: { name: { value: "riz", ...waiting }, size: { value: { value: 5, unit: "kg" }, ...waiting } },
    packs: [],
  });
  world.dayGuide.afterTaps.push(
    {
      step: guidanceStep("confirm_values", "confirm_values"),
      filters: { name: { value: "riz", ...waiting } },
      packs: [],
    },
    foundTurn(all.marche, all.grenier),
  );
  await open();
  await type("le riz en sac de cinq kilos");
  await press("day-ask");
  const card = screen.getByTestId("day-confirm");
  expect(card).toHaveTextContent(tb("daily.isIt"), { exact: false });
  expect(card).toHaveTextContent("Riz", { exact: false });
  expect(card).toHaveTextContent("5\u00a0kg", { exact: false });
  expect(packs()).toEqual([]);
  expect(screen.queryByTestId("day-no-match")).toBeNull();
  await press("day-remove-size");
  expect(sent("POST", ANSWERS)[0]?.body).toEqual({ kind: "clear", field: "size" });
  // One alone is changed in the field.
  expect(screen.queryByTestId("day-remove-name")).toBeNull();
  await press("day-confirm-all");
  expect(sent("POST", ANSWERS)[1]?.body).toEqual({ kind: "confirm" });
  expect(screen.getByTestId("day-change")).toBeTruthy();
  expect(packs()).toEqual([MARCHE.id, GRENIER.id]);
});

test("a category's and a number's questions are drawn from the catalog, never from the session", async () => {
  const all = shelves();
  const tv = { id: "cat_tv", name: "Téléviseurs", parent_id: "cat_electronique" };
  world.dayGuide.next.push({
    step: guidanceStep("choose_category", "choose_category", { category_ids: ["cat_tv", "cat_alimentation"] }),
    packs: [],
  });
  const filters = { category: { category: tv, ...explicit } };
  world.dayGuide.afterTaps.push(
    {
      step: guidanceStep("enter_value", "enter_attribute", { attribute_key: "ecran_pouces", skippable: true }),
      filters,
      packs: [all.marche],
    },
    {
      step: guidanceStep("choose_value", "choose_attribute", {
        attribute_key: "inconnu",
        option_values: ["un", "deux"],
        skippable: true,
      }),
      filters,
      packs: [all.marche, all.grenier],
    },
  );
  await open();
  await type("un poste");
  await press("day-ask");
  expect(questions()).toHaveTextContent(tb("guide.category"), { exact: false });
  await press("day-choice-cat_tv");
  expect(sent("POST", ANSWERS)[0]?.body).toEqual({ kind: "category", category_id: "cat_tv" });
  await fireEvent.changeText(screen.getByTestId("day-number"), "quarante");
  await press("day-number-send");
  expect(screen.getByText(tb("guide.numberInvalid"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("day-number"), "43");
  await press("day-number-send");
  expect(sent("POST", ANSWERS)[1]?.body).toEqual({
    kind: "attribute",
    value: { type: "number", key: "ecran_pouces", value: 43 },
  });
  // A key the schema hasn't: nothing is asked, and the packs are there.
  expect(questions()).toBeNull();
  expect(packs()).toEqual([MARCHE.id, GRENIER.id]);
});

test("what's confirmed as it was heard isn't a choice to change", async () => {
  const all = shelves();
  world.dayGuide.next.push({
    step: guidanceStep("confirm_values", "confirm_values"),
    filters: { name: { value: "riz", ...waiting } },
    packs: [],
  });
  world.dayGuide.afterTaps.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  await press("day-ask");
  await press("day-confirm-all");
  expect(packs()).toEqual([MARCHE.id]);
  expect(screen.queryByTestId("day-change")).toBeNull();
});

test("nothing followed like it says so, and proposes the product as understood; another size shows the others", async () => {
  shelves();
  world.dayGuide.next.push(
    { step: guidanceStep("no_match", "no_match"), filters: { name: { value: "sucre", ...explicit } }, packs: [] },
    {
      step: guidanceStep("no_match", "no_match"),
      filters: { name: { value: "riz", ...explicit }, size: { value: { value: 50, unit: "kg" }, ...explicit } },
      packs: [],
    },
  );
  await open();
  await type("je veux du sucre");
  await press("day-ask");
  expect(screen.getByTestId("day-no-match")).toHaveTextContent(tb("daily.noMatch"));
  expect(screen.getByText(tb("daily.noMatchBody"))).toBeTruthy();
  await type("un gros sac de riz de 50 kg");
  expect(screen.queryByTestId("day-no-match")).toBeNull();
  await press("day-ask");
  expect(screen.getByTestId("day-other-formats")).toBeTruthy();
  expect([...packs()].sort()).toEqual([MARCHE.id, GRENIER.id, MARCHE_5.id].sort());
  await press("day-propose");
  expect(screen).toHavePathname("/proposer-un-produit");
  // The product and its size, without the rest of the sentence.
  expect(screen.getByDisplayValue("riz 50\u00a0kg")).toBeTruthy();
});

test("nothing understood asks for the product's name alone, and the words can go again", async () => {
  shelves();
  world.dayGuide.next.push({ step: guidanceStep("manual", "manual_form", { reason: "model_invalid" }), packs: [] });
  await open();
  await type("euh bonjour");
  await press("day-ask");
  expect(screen.getByTestId("day-hint")).toHaveTextContent(tb("daily.onlyName"));
  // Nobody read them, so nothing says that no product was found, and none is proposed.
  expect(screen.queryByTestId("day-no-match")).toBeNull();
  expect(screen.queryByTestId("day-propose")).toBeNull();
  await press("day-ask");
  expect(sent("POST", START)).toHaveLength(2);
});

test("« Annuler » drops the answer; the same words then draw it with no second message", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await press("day-ask");
  expect(screen.getByTestId("day-help-waiting")).toHaveTextContent(tb("guide.waiting"), { exact: false });
  expect(screen.queryByTestId("day-mic")).toBeNull();
  await press("day-help-cancel");
  await slow.release();
  await settle();
  expect(packs()).toEqual([]);
  expect(screen.getByTestId("day-ask")).toBeTruthy();
  await press("day-ask");
  expect(packs()).toEqual([MARCHE.id]);
  expect(sent("POST", MESSAGES)).toHaveLength(1);
});

test("a lost answer is asked for again under the same key; a wait is said as the server gave it", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  reply(`POST ${MESSAGES}`, network);
  await press("day-ask");
  expect(screen.getByTestId("day-help-stopped")).toHaveTextContent(tb("guide.interruptedOffline"), { exact: false });
  reply(`POST ${MESSAGES}`, () => Promise.resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 })));
  await press("day-help-retry");
  expect(screen.getByTestId("day-help-stopped")).toHaveTextContent(tb("guide.limitedBody"), { exact: false });
  expect(screen.getByTestId("day-help-stopped")).toHaveTextContent(tooManyTitle(30), { exact: false });
  await press("day-help-retry");
  expect(packs()).toEqual([MARCHE.id]);
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(3);
  expect(new Set(messages.map((one) => one.key)).size).toBe(1);
  expect(sent("POST", START)).toHaveLength(1);
});

test("a tap whose answer is lost goes again as it was; one the session moved past draws it as it is", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  world.dayGuide.afterTaps.push(foundTurn(all.marche, all.marche5));
  await open();
  await type(WORDS);
  await press("day-ask");
  reply(`POST ${ANSWERS}`, network);
  await press("day-choice-Marque du Marché");
  expect(screen.getByTestId("day-help-stopped")).toHaveTextContent(tb("guide.tapTitle"), { exact: false });
  // Elsewhere since: the version read is behind.
  const live = world.dayGuide.session;
  if (!live) throw new Error("no session");
  live.version += 1;
  await press("day-help-retry");
  expect(new Set(sent("POST", ANSWERS).map((one) => one.key)).size).toBe(1);
  expect(sent("GET", GUIDE)).toHaveLength(1);
  expect(questions()).toBeTruthy();
  await press("day-choice-Marque du Marché");
  expect(packs()).toEqual([MARCHE.id, MARCHE_5.id]);
});

test("other words start afresh, so nothing tapped before narrows them; the search before is discarded", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all), foundTurn(all.marche5));
  world.dayGuide.afterTaps.push(foundTurn(all.grenier));
  await open();
  await type(WORDS);
  await press("day-ask");
  await press("day-choice-Marque du Grenier");
  expect(packs()).toEqual([GRENIER.id]);
  await type("mon riz en petit sac");
  await press("day-ask");
  expect(packs()).toEqual([MARCHE_5.id]);
  expect(sent("POST", START)).toHaveLength(2);
  expect(sent("POST", `${START}/aig_day_2/messages`)[0]).toMatchObject({
    body: { text: "mon riz en petit sac" },
    ifMatch: '"1"',
  });
  expect(sent("POST", `${GUIDE}/discard`)).toHaveLength(1);
  expect(new Set(world.calls.flatMap((call) => call.headers["Idempotency-Key"] ?? [])).size).toBe(6);
});

test("words whose answer was lost keep their session; other words take another", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.grenier));
  await open();
  await type(WORDS);
  reply(`POST ${MESSAGES}`, network);
  await press("day-ask");
  await type("mon riz de grenier");
  await press("day-ask");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(sent("POST", `${GUIDE}/discard`)).toHaveLength(1);
  expect(sent("POST", `${START}/aig_day_2/messages`)[0]?.body).toEqual({ text: "mon riz de grenier" });
  expect(packs()).toEqual([GRENIER.id]);
});

test("a wrong choice is undone: « Changer mon choix » asks the same words again", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all), brandTurn(all));
  world.dayGuide.afterTaps.push(foundTurn(all.grenier), foundTurn(all.marche, all.marche5));
  await open();
  await type(WORDS);
  await press("day-ask");
  expect(screen.queryByTestId("day-change")).toBeNull();
  await press("day-choice-Marque du Grenier");
  await press("day-change");
  expect(questions()).toHaveTextContent(tb("daily.whichBrand"), { exact: false });
  await press("day-choice-Marque du Marché");
  expect(packs()).toEqual([MARCHE.id, MARCHE_5.id]);
  expect(sent("POST", `${START}/aig_day_2/answers`)).toHaveLength(1);
});

test("a session that ended before the words reached it gives way to a new one, once", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  reply(`POST ${MESSAGES}`, network);
  await press("day-ask");
  const first = world.dayGuide.session;
  if (!first) throw new Error("no session");
  first.status = "expired";
  await press("day-help-retry");
  expect(sent("POST", START)).toHaveLength(2);
  expect(sent("POST", `${START}/aig_day_2/messages`)).toHaveLength(1);
  expect(packs()).toEqual([MARCHE.id]);
});

test("a session with no message left, and one the session moved past, go on with the same words", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche), foundTurn(all.grenier));
  await open();
  await type(WORDS);
  reply(`POST ${MESSAGES}`, network);
  await press("day-ask");
  const live = world.dayGuide.session;
  if (!live) throw new Error("no session");
  live.version = 4;
  await press("day-help-retry");
  const messages = sent("POST", MESSAGES);
  expect(messages.map((one) => one.ifMatch)).toEqual(['"1"', '"1"', '"4"']);
  expect(new Set(messages.map((one) => one.key)).size).toBe(1);
  expect(packs()).toEqual([MARCHE.id]);
  await type("mon riz de grenier");
  reply(`POST ${START}/aig_day_2/messages`, () => {
    if (world.dayGuide.session) world.dayGuide.session.messages_left = 0;
    return Promise.resolve(refusal(409, "STATE_CONFLICT"));
  });
  await press("day-ask");
  expect(sent("POST", START)).toHaveLength(3);
  expect(packs()).toEqual([GRENIER.id]);
});

test("a model that didn't answer in time keeps the search: the same words go again under their key (T69)", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  reply(`POST ${MESSAGES}`, () => Promise.resolve(refusal(409, "AI_UNAVAILABLE")));
  await press("day-ask");
  expect(screen.getByTestId("day-hint")).toHaveTextContent(tb("daily.onlyName"));
  await press("day-ask");
  expect(packs()).toEqual([MARCHE.id]);
  expect(sent("POST", START)).toHaveLength(1);
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(2);
  expect(new Set(messages.map((one) => one.key)).size).toBe(1);
});

test("a late answer to a cancelled search never takes the place of the next, nor its taps", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.huile), brandTurn(all));
  world.dayGuide.afterTaps.push(foundTurn(all.marche));
  await open();
  await type("une huile pour frire");
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await press("day-ask");
  await press("day-help-cancel");
  await type(WORDS);
  await press("day-ask");
  // One call at a time: these wait for the first.
  expect(sent("POST", START)).toHaveLength(1);
  await slow.release();
  await settle();
  expect(questions()).toHaveTextContent(tb("daily.whichBrand"), { exact: false });
  await press("day-choice-Marque du Marché");
  expect(sent("POST", `${START}/aig_day_2/answers`)).toHaveLength(1);
  expect(packs()).toEqual([MARCHE.id]);
});

test("a choice on a search that ended leaves « Rechercher », and the same words start another", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all), foundTurn(all.marche));
  await open();
  await type(WORDS);
  await press("day-ask");
  const live = world.dayGuide.session;
  if (!live) throw new Error("no session");
  live.status = "expired";
  await press("day-choice-Marque du Marché");
  expect(questions()).toBeNull();
  expect(packs()).toEqual([]);
  await press("day-ask");
  expect(sent("POST", START)).toHaveLength(2);
  expect(packs()).toEqual([MARCHE.id]);
});

test("a session over as it starts takes no words", async () => {
  shelves();
  await open();
  await type(WORDS);
  reply(`POST ${START}`, async (next) => {
    const answer = (await next().json()) as Record<string, unknown>;
    return json(201, { ...answer, status: "failed" });
  });
  await press("day-ask");
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(screen.getByTestId("day-hint")).toBeTruthy();
});

test("a session answered as over is never drawn", async () => {
  const all = shelves();
  world.dayGuide.next.push({ ...brandTurn(all), status: "failed" });
  await open();
  await type(WORDS);
  await press("day-ask");
  expect(questions()).toBeNull();
  expect(packs()).toEqual([]);
  expect(screen.getByTestId("day-hint")).toBeTruthy();
  expect(sent("POST", `${GUIDE}/discard`)).toHaveLength(1);
});

test("a question whose catalog can't be read isn't waited for: the packs found are there", async () => {
  const all = shelves();
  const tv = { id: "cat_tv", name: "Téléviseurs", parent_id: "cat_electronique" };
  world.dayGuide.next.push({
    step: guidanceStep("enter_value", "enter_attribute", { attribute_key: "ecran_pouces", skippable: true }),
    filters: { category: { category: tv, ...explicit } },
    packs: [all.marche, all.grenier],
  });
  await open();
  await type("un poste");
  reply("GET /v1/categories/cat_tv/schema", () => Promise.resolve(refusal(404, "NOT_FOUND")));
  await press("day-ask");
  expect(screen.queryByTestId("day-help-waiting")).toBeNull();
  expect(questions()).toBeNull();
  expect(packs()).toEqual([MARCHE.id, GRENIER.id]);
});

test("nor is one the phone can't read, cut off as the words were answered", async () => {
  const all = shelves();
  const tv = { id: "cat_tv", name: "Téléviseurs", parent_id: "cat_electronique" };
  world.dayGuide.next.push({
    step: guidanceStep("enter_value", "enter_attribute", { attribute_key: "ecran_pouces", skippable: true }),
    filters: { category: { category: tv, ...explicit } },
    packs: [all.marche],
  });
  await open();
  await type("un poste");
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await press("day-ask");
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(0);
  });
  await slow.release();
  await settle();
  expect(screen.queryByTestId("day-help-waiting")).toBeNull();
  expect(packs()).toEqual([MARCHE.id]);
});

test("while a choice is on its way the others are held, and one answer is drawn", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  world.dayGuide.afterTaps.push(foundTurn(all.grenier));
  await open();
  await type(WORDS);
  await press("day-ask");
  const slow = held();
  reply(`POST ${ANSWERS}`, slow.reply);
  await press("day-choice-Marque du Grenier");
  const other = screen.getByTestId("day-choice-Marque du Marché");
  expect(other.props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(other);
  await slow.release();
  await settle();
  expect(sent("POST", ANSWERS)).toHaveLength(1);
  expect(packs()).toEqual([GRENIER.id]);
});

test("switched off meanwhile, the list and its own search are all there, and nothing more is offered", async () => {
  shelves();
  await open();
  await type(WORDS);
  world.dayGuide.on = false;
  await press("day-ask");
  // Nobody read them, so nothing says that it isn't followed, nor offers to propose it.
  expect(screen.getByTestId("day-hint")).toHaveTextContent(tb("daily.onlyName"));
  expect(screen.queryByTestId("day-no-match")).toBeNull();
  expect(screen.queryByTestId("day-propose")).toBeNull();
  // The list was read again: words are no longer served, and it says what it always said.
  await type("attiéké");
  expect(screen.queryByTestId("day-ask")).toBeNull();
  expect(screen.getByText(tb("daily.noMatchBody"))).toBeTruthy();
  await type("riz");
  expect(packs()).toHaveLength(3);
});

test("more zones than a session takes keep the list's own search", async () => {
  shelves();
  world.voice.on = true;
  const many = Array.from({ length: 51 }, (_, at) => ({
    ...gounghin,
    id: `zone_${String(at)}`,
    name: `Zone ${String(at)}`,
  }));
  world.openZones.push(...many);
  await open({ zones: many });
  await type(WORDS);
  expect(screen.queryByTestId("day-ask")).toBeNull();
  expect(screen.queryByTestId("day-mic")).toBeNull();
  await screen.unmount();
  queryClient.clear();
  await open({ zones: many.slice(1) });
  await type(WORDS);
  expect(screen.getByTestId("day-ask")).toBeTruthy();
});

test("a guest, and a buyer where words aren't served or offline, keep the list's own search", async () => {
  shelves();
  world.voice.on = true;
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: LIST });
  await settle();
  await type(WORDS);
  expect(screen.queryByTestId("day-ask")).toBeNull();
  expect(screen.queryByTestId("day-mic")).toBeNull();
  expect(screen.getByTestId("day-propose-guest")).toBeTruthy();
  await screen.unmount();

  world.dayGuide.on = false;
  await open();
  await type(WORDS);
  expect(screen.queryByTestId("day-ask")).toBeNull();
  expect(screen.queryByTestId("day-mic")).toBeNull();
  expect(screen.getByText(tb("daily.noMatchBody"))).toBeTruthy();
  await screen.unmount();

  world.dayGuide.on = true;
  queryClient.clear();
  await open();
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(0);
  });
  await type(WORDS);
  expect(screen.queryByTestId("day-ask")).toBeNull();
  expect(screen.queryByTestId("day-mic")).toBeNull();
  expect(sent("POST", START)).toHaveLength(0);
});

test("the session goes as the page closes, once, and nothing of it was kept on the phone", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  await open();
  await type(WORDS);
  await press("day-ask");
  await settle(3_000);
  expect(persisted()).toContain(MARCHE.id);
  for (const mine of ["aig_day_1", WORDS]) expect(persisted()).not.toContain(mine);
  await screen.unmount();
  await settle();
  expect(sent("POST", `${GUIDE}/discard`)).toHaveLength(1);
});

test("other zones start another search", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche), foundTurn(all.grenier));
  await open();
  await type(WORDS);
  await press("day-ask");
  expect(packs()).toEqual([MARCHE.id]);
  await act(async () => {
    navigation.push("/prix-du-jour/zones");
    await jest.advanceTimersByTimeAsync(400);
  });
  await fireEvent.press(screen.getByLabelText(new RegExp(`^${patteDoie.name}`, "u")));
  await act(async () => {
    navigation.back();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(sent("POST", `${GUIDE}/discard`)).toHaveLength(1);
  expect(screen.getByTestId("day-ask")).toBeTruthy();
  await press("day-ask");
  expect(sent("POST", START)[1]?.body).toEqual({
    zone_ids: [gounghin.id, pissy.id, patteDoie.id].sort((a, b) => a.localeCompare(b)),
  });
  expect(packs()).toEqual([GRENIER.id]);
});

test.each([
  ["as the session starts", START],
  ["as the words are read", MESSAGES],
])("zones changed %s: that answer belongs to nothing, and the microphone starts its own", async (_when, path) => {
  const all = shelves();
  world.voice.on = true;
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  const slow = held();
  reply(`POST ${path}`, slow.reply);
  await press("day-ask");
  world.profile = { ...ben(), zones: [gounghin, patteDoie] };
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.me() });
    await jest.advanceTimersByTimeAsync(400);
  });
  await slow.release();
  await settle();
  expect(packs()).toEqual([]);
  expect(sent("POST", `${GUIDE}/discard`)).toHaveLength(1);
  await press("day-mic");
  expect(sent("POST", START)[1]?.body).toEqual({ zone_ids: [gounghin.id, patteDoie.id] });
  await press("voice-accept");
  await press("voice-stop");
  expect(sent("POST", `${START}/aig_day_2/recordings`)).toHaveLength(1);
});

test("the microphone is in the field only where voice is served, and starts nothing until it's pressed", async () => {
  shelves();
  await open();
  expect(screen.queryByTestId("day-mic")).toBeNull();
  await screen.unmount();
  queryClient.clear();
  world.voice.on = true;
  await open();
  expect(screen.getByTestId("day-mic").props.accessibilityLabel).toBe(tb("voice.mic"));
  expect(sent("POST", START)).toHaveLength(0);
});

test("a recording's transcript is read, corrected and sent by « Continuer », with the recording it came from", async () => {
  const all = shelves();
  world.voice.on = true;
  world.voice.heard.push("le prix du riz en sac de vin cinq kilos");
  world.dayGuide.next.push(foundTurn(all.marche, all.grenier));
  await open();
  await press("day-mic");
  expect(sent("POST", START)[0]?.body).toEqual({ zone_ids: [gounghin.id, pissy.id] });
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
  await press("voice-accept");
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  expect(screen.getByText(tb("daily.title"))).toBeTruthy();
  await press("voice-stop");
  expect(sent("POST", RECORDINGS)).toHaveLength(1);
  expect(world.calls.filter((call) => call.host === STORAGE)).toHaveLength(1);
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  await fireEvent.changeText(screen.getByTestId("voice-text"), "le prix du riz en sac de 25 kilos");
  await press("voice-go");
  expect(sent("POST", MESSAGES)[0]?.body).toEqual({
    text: "le prix du riz en sac de 25 kilos",
    recording_id: "rec_1",
  });
  expect(screen.getByTestId("day-search").props.value).toBe("le prix du riz en sac de 25 kilos");
  expect(packs()).toEqual([MARCHE.id, GRENIER.id]);
  // Another recording is another search: what's found stays until its words are sent.
  await press("day-mic");
  expect(sent("POST", START)).toHaveLength(2);
  await fireEvent.press(screen.getByLabelText(tb("voice.abandonBack")));
  await settle();
  expect(packs()).toEqual([MARCHE.id, GRENIER.id]);
  // Not sent, its session serves the next press.
  await press("day-mic");
  expect(sent("POST", START)).toHaveLength(2);
  // Both go as the page closes: what was found, and the one that served nothing.
  await screen.unmount();
  await settle();
  expect(sent("POST", `${GUIDE}/discard`)).toHaveLength(1);
  expect(sent("POST", `${START}/aig_day_2/discard`)).toHaveLength(1);
});

test("a transcript goes to another session as words alone (T70); an expired recording says it's gone", async () => {
  const all = shelves();
  world.voice.on = true;
  world.voice.heard.push("SESSION_EXPIRED", WORDS);
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await press("day-mic");
  await press("voice-accept");
  await press("voice-stop");
  expect(screen.getByTestId("voice-line")).toHaveTextContent(tb("voice.interrupted"));
  await press("voice-again");
  expect(sent("POST", START)).toHaveLength(2);
  await press("voice-stop");
  const live = world.dayGuide.session;
  if (!live) throw new Error("no session");
  live.status = "expired";
  await press("voice-go");
  expect(sent("POST", `${START}/aig_day_2/messages`)[0]?.body).toMatchObject({ text: WORDS, recording_id: "rec_2" });
  expect(sent("POST", `${START}/aig_day_3/messages`)[0]?.body).toEqual({ text: WORDS });
  expect(packs()).toEqual([MARCHE.id]);
});

test("the microphone while a search is read isn't there; while it starts, its line is, and « Rechercher » waits", async () => {
  const all = shelves();
  world.voice.on = true;
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  const slow = held();
  reply(`POST ${START}`, slow.reply);
  await press("day-mic");
  expect(screen.getByTestId("day-mic-opening")).toHaveTextContent(tb("daily.micOpening"));
  expect(screen.queryByTestId("day-mic")).toBeNull();
  expect(screen.queryByTestId("day-ask")).toBeNull();
  await fireEvent(screen.getByTestId("day-search"), "submitEditing");
  await slow.release();
  await settle();
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
  await press("voice-write");
  const reading = held();
  reply(`POST ${MESSAGES}`, reading.reply);
  await press("day-ask");
  expect(screen.getByTestId("day-help-waiting")).toBeTruthy();
  expect(screen.queryByTestId("day-mic")).toBeNull();
  await reading.release();
  await settle();
  // The session it started served the words typed instead.
  expect(sent("POST", START)).toHaveLength(1);
  expect(sent("POST", MESSAGES)[0]?.body).toEqual({ text: WORDS });
  expect(screen.getByTestId("day-mic")).toBeTruthy();
});

test("a microphone cut as it starts can be pressed again", async () => {
  shelves();
  world.voice.on = true;
  await open();
  const slow = held();
  reply(`POST ${START}`, network, slow.reply);
  await press("day-mic");
  expect(screen.getByTestId("voice-line")).toHaveTextContent(tb("voice.notStarted"));
  await press("voice-retry");
  expect(screen.getByTestId("day-mic-opening")).toBeTruthy();
  await slow.release();
  await settle();
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
  const starts = sent("POST", START);
  expect(new Set(starts.map((one) => one.key)).size).toBe(1);
});

test("switched off as the microphone is pressed: its line stays, and the list is read again", async () => {
  shelves();
  world.voice.on = true;
  await open();
  await type(WORDS);
  world.dayGuide.on = false;
  await press("day-mic");
  expect(screen.getByTestId("day-mic-off")).toHaveTextContent(tb("voice.heldOff"));
  expect(screen.queryByTestId("day-mic")).toBeNull();
  expect(screen.queryByTestId("day-ask")).toBeNull();
});

test("where voice isn't served, a search in words says nothing of it", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  await open();
  await type(WORDS);
  await press("day-ask");
  expect(questions()).toBeTruthy();
  expect(screen.queryByTestId("day-mic-off")).toBeNull();
  expect(screen.queryByTestId("day-mic")).toBeNull();
});

test("each step is said once to a screen reader (T51)", async () => {
  const all = shelves();
  world.dayGuide.next.push(
    brandTurn(all),
    {
      step: guidanceStep("confirm_values", "confirm_values"),
      filters: { name: { value: "riz", ...waiting }, size: { value: { value: 5, unit: "kg" }, ...waiting } },
      packs: [],
    },
    { step: guidanceStep("manual", "manual_form"), packs: [] },
  );
  world.dayGuide.afterTaps.push(foundTurn(all.marche, all.grenier));
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  await open();
  const heard = async (act: () => Promise<void>) => {
    said.mockClear();
    await act();
    return said.mock.calls.map(([text]) => text);
  };
  expect(await heard(() => type(WORDS))).toEqual([tb("find.search")]);
  expect(await heard(() => press("day-ask"))).toEqual([tb("guide.waiting"), tb("daily.whichBrand")]);
  expect(await heard(() => press("day-choice--skip"))).toEqual([tb("daily.found", { count: 2 })]);
  await type("le riz en sac de cinq kilos");
  expect(await heard(() => press("day-ask"))).toEqual([tb("guide.waiting"), `${tb("daily.isIt")} Riz 5\u00a0kg`]);
  await type("euh bonjour");
  expect(await heard(() => press("day-ask"))).toEqual([tb("guide.waiting"), tb("daily.onlyName")]);
});

test("what a search came to is said each time it stops, and never over another page (T51)", async () => {
  shelves();
  world.dayGuide.next.push({ step: guidanceStep("manual", "manual_form"), packs: [] });
  await open();
  await type(WORDS);
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const spoken = () => said.mock.calls.map(([text]) => text);
  const stopped = `${tb("guide.interruptedTitle")}. ${tb("guide.interruptedOffline")}`;
  said.mockClear();
  reply(`POST ${MESSAGES}`, network);
  await press("day-ask");
  reply(`POST ${MESSAGES}`, network);
  await press("day-help-retry");
  expect(spoken()).toEqual([tb("guide.waiting"), stopped, tb("guide.waiting"), stopped]);
  // Another page opened while the words are on their way.
  let cutOff: () => void = () => undefined;
  reply(
    `POST ${MESSAGES}`,
    () =>
      new Promise<Response>((_, fail) => {
        cutOff = () => {
          fail(new TypeError("Network request failed"));
        };
      }),
  );
  await press("day-help-retry");
  await act(() => {
    navigation.push(`/prix-du-jour/${MARCHE.id}`);
  });
  await settle();
  said.mockClear();
  cutOff();
  await settle();
  expect(spoken()).toEqual([]);
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(screen).toHavePathname(LIST);
  expect(spoken()).toEqual([stopped]);
});

test("a price the search found and the list hasn't leaves at its 24th hour too, and the list is read again (T2)", async () => {
  follow(HUILE);
  await open();
  // Followed since the list was read; its price ends in a minute.
  const late = follow(MARCHE, [
    { ...price("Alimentation Wend", pissy, 14_000), confirmedAt: "2026-12-08T08:01:00.000Z" },
  ]);
  world.dayGuide.next.push(foundTurn(late));
  await type(WORDS);
  await press("day-ask");
  expect(screen.getByTestId(`day-pack-${MARCHE.id}-prices`)).toHaveTextContent(/^14 000 F.*1 boutique$/u);
  const before = sent("GET", "/v1/daily-prices").length;
  world.priceTime = "2026-12-09T08:01:00.000Z";
  await settle(61_000);
  await settle();
  expect(sent("GET", "/v1/daily-prices").length).toBeGreaterThan(before);
  expect(screen.getByTestId(`day-pack-${MARCHE.id}-prices`)).toHaveTextContent(tb("daily.none"));
});

test("as many as a search gives are said to be the most", async () => {
  const many = Array.from({ length: 20 }, (_, at) => follow(pack(`var_${String(at)}`, `Savon n° ${String(at)}`)));
  world.dayGuide.next.push(foundTurn(...many));
  await open();
  await type("du savon pour la lessive");
  await press("day-ask");
  expect(packs()).toHaveLength(20);
  expect(screen.getByTestId("day-capped")).toHaveTextContent(tb("daily.capped", { count: 20 }));
  // The same twenty as the phone's own list has them, in another size: nothing more answers.
  world.dayGuide.next.push({
    step: guidanceStep("no_match", "no_match"),
    filters: { name: { value: "savon", ...explicit }, size: { value: { value: 5, unit: "kg" }, ...explicit } },
    packs: [],
  });
  await type("le savon en cinq kilos");
  await press("day-ask");
  expect(packs()).toHaveLength(20);
  expect(screen.queryByTestId("day-capped")).toBeNull();
});

test("a microphone the phone refuses, or that can't start, leaves typing, and says so", async () => {
  shelves();
  world.voice.on = true;
  audio.permission = { granted: false, canAskAgain: false };
  await open();
  await press("day-mic");
  expect(screen.getByTestId("day-mic-refused")).toHaveTextContent(tb("voice.refused"), { exact: false });
  expect(screen.getByTestId("day-search")).toBeTruthy();
  await screen.unmount();
  queryClient.clear();
  audio.permission = { granted: true, canAskAgain: true };
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  reply(`POST ${START}`, () => Promise.resolve(refusal(409, "AI_UNAVAILABLE")));
  await open();
  await press("day-mic");
  expect(screen.getByTestId("day-mic-off")).toHaveTextContent(tb("voice.heldOff"));
  expect(said).toHaveBeenCalledWith(tb("voice.heldOff"));
  expect(screen.queryByTestId("day-mic")).toBeNull();
  await type("riz");
  expect(packs()).toHaveLength(3);
});

test("an answer that isn't this search's session is never drawn", async () => {
  shelves();
  await open();
  await type(WORDS);
  reply(`POST ${START}`, () => Promise.resolve(json(201, { id: "aig_1", mode: "individual_search", version: 1 })));
  await press("day-ask");
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(packs()).toEqual([]);
  expect(screen.getByTestId("day-hint")).toBeTruthy();
});

/** Another page over this one, then back to it. */
const go = async (to: string) => {
  await act(() => {
    navigation.push(to);
  });
  await settle();
};
const back = async () => {
  await act(() => {
    navigation.back();
  });
  await settle();
};
const elsewhere = `${LIST}/${MARCHE.id}`;
const given = () => {
  world.voice.consent = { state: "given", given_version: world.voice.disclosure, given_at: "2026-12-01T08:00:00.000Z" };
};

test.each([
  ["its session starts", START, "POST"],
  ["the consent is read", "/v1/me/voice-consent", "GET"],
])(
  "a product opened while %s: the microphone never opens under it, and starts at the next press",
  async (_when, path, method) => {
    shelves();
    world.voice.on = true;
    given();
    await open();
    const before = audio.started;
    const slow = held();
    // The consent is also read as the session comes.
    reply(`${method} ${path}`, slow.reply, slow.reply);
    await press("day-mic");
    await go(elsewhere);
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    said.mockClear();
    await slow.release();
    await settle(35_000);
    expect(audio.started).toBe(before);
    expect(sent("POST", RECORDINGS)).toHaveLength(0);
    expect(said).not.toHaveBeenCalled();
    await back();
    expect(screen.queryByTestId("day-mic-opening")).toBeNull();
    await press("day-mic");
    expect(screen.getByTestId("voice-recording")).toBeTruthy();
    expect(audio.started).toBe(before + 1);
    expect(sent("POST", START)).toHaveLength(1);
  },
);

test("a page opened over a recording ends it: nothing of it is sent, nor said there", async () => {
  shelves();
  world.voice.on = true;
  given();
  await open();
  await press("day-mic");
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await go(elsewhere);
  expect([...audio.live].some((one) => one.recording)).toBe(false);
  await settle(35_000);
  expect(sent("POST", RECORDINGS)).toHaveLength(0);
  expect(said).not.toHaveBeenCalled();
  await back();
  expect(screen.getByTestId("day-search")).toBeTruthy();
});

test("typing while the microphone starts lets it go: « Rechercher » is there at once, and the microphone too", async () => {
  const all = shelves();
  world.voice.on = true;
  given();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  const before = audio.started;
  const slow = held();
  reply(`POST ${START}`, slow.reply);
  await press("day-mic");
  await type(WORDS);
  expect(screen.queryByTestId("day-mic-opening")).toBeNull();
  expect(screen.getByTestId("day-mic")).toBeTruthy();
  await press("day-ask");
  await slow.release();
  await settle();
  expect(audio.started).toBe(before);
  // The session it had started reads the words.
  expect(sent("POST", START)).toHaveLength(1);
  expect(sent("POST", MESSAGES)[0]?.body).toEqual({ text: WORDS });
  expect(packs()).toEqual([MARCHE.id]);
  // The next recording is another search's, in a session of its own.
  await press("day-mic");
  await press("voice-stop");
  expect(sent("POST", `${START}/aig_day_2/recordings`)).toHaveLength(1);
});

test("let go by typing, the microphone pressed again before its session came records once it does", async () => {
  shelves();
  world.voice.on = true;
  given();
  await open();
  const before = audio.started;
  const slow = held();
  reply(`POST ${START}`, slow.reply);
  await press("day-mic");
  await type("riz");
  await press("day-mic");
  expect(screen.getByTestId("day-mic-opening")).toBeTruthy();
  await slow.release();
  await settle();
  expect(screen.getByTestId("voice-recording")).toBeTruthy();
  expect(audio.started).toBe(before + 1);
  expect(sent("POST", START)).toHaveLength(1);
});

test("words said, then not read in time: they go again as said, with their recording, under their key (T54, T70)", async () => {
  const all = shelves();
  world.voice.on = true;
  given();
  world.voice.heard.push(WORDS);
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await press("day-mic");
  await press("voice-stop");
  reply(`POST ${MESSAGES}`, network, () => Promise.resolve(refusal(409, "AI_UNAVAILABLE")));
  await press("voice-go");
  await press("day-help-retry");
  expect(screen.getByTestId("day-hint")).toHaveTextContent(tb("daily.onlyName"));
  await press("day-ask");
  expect(packs()).toEqual([MARCHE.id]);
  const messages = sent("POST", MESSAGES);
  expect(messages.map((one) => one.body)).toEqual(
    Array.from({ length: 3 }, () => ({ text: WORDS, recording_id: "rec_1" })),
  );
  expect(new Set(messages.map((one) => one.key)).size).toBe(1);
});

test("a price that changed since the list was read is shown as it is now, there and once the search is left (T2)", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  const line = `day-pack-${MARCHE.id}-prices`;
  expect(screen.getByTestId(line)).toHaveTextContent(/^14 000 F.*1 boutique$/u);
  const read = sent("GET", "/v1/daily-prices").length;
  const [shop] = all.marche.prices;
  if (!shop) throw new Error("no price");
  shop.amount = 15_500;
  world.priceTime = new Date(Date.parse(world.priceTime) + 60_000).toISOString();
  const list = held();
  reply("GET /v1/daily-prices", list.reply);
  await type(WORDS);
  await press("day-ask");
  expect(screen.getByTestId(line)).toHaveTextContent(/^15 500 F.*1 boutique$/u);
  await list.release();
  await settle();
  expect(sent("GET", "/v1/daily-prices")).toHaveLength(read + 1);
  await type("riz marché 25");
  expect(screen.getByTestId(line)).toHaveTextContent(/^15 500 F.*1 boutique$/u);
});

test("zones changed while the microphone waits behind a search: it starts nothing for the zones before", async () => {
  shelves();
  world.voice.on = true;
  given();
  await open();
  await type(WORDS);
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await press("day-ask");
  await press("day-help-cancel");
  await press("day-mic");
  const before = audio.started;
  world.profile = { ...ben(), zones: [gounghin, patteDoie] };
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.me() });
    await jest.advanceTimersByTimeAsync(400);
  });
  await slow.release();
  await settle();
  expect(sent("POST", START)).toHaveLength(1);
  expect(audio.started).toBe(before);
  await press("day-mic");
  expect(sent("POST", START)[1]?.body).toEqual({ zone_ids: [gounghin.id, patteDoie.id] });
  expect(audio.started).toBe(before + 1);
});

test("a size nothing followed has, where the phone can't name the others: only the size is said not to be (T64)", async () => {
  shelves();
  const cereales = {
    name: { value: "céréales", ...explicit },
    size: { value: { value: 50, unit: "kg" }, ...explicit },
  };
  world.dayGuide.next.push({ step: guidanceStep("no_match", "no_match"), filters: cereales, packs: [] });
  await open();
  await type("des céréales en 50 kg");
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await press("day-ask");
  expect(screen.getByText(tb("daily.noMatchSize"))).toBeTruthy();
  expect(screen.queryByText(tb("daily.noMatchBody"))).toBeNull();
  expect(screen.getByTestId("day-propose")).toBeTruthy();
  expect(said.mock.calls.at(-1)?.[0]).toBe(`${tb("daily.noMatch")}. ${tb("daily.noMatchSize")}`);
});

test("a choice that didn't go leaves the packs found, open to a tap", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  await open();
  await type(WORDS);
  await press("day-ask");
  reply(`POST ${ANSWERS}`, network);
  await press("day-choice-Marque du Marché");
  expect(screen.getByTestId("day-help-stopped")).toBeTruthy();
  expect(packs()).toEqual([MARCHE.id, GRENIER.id, MARCHE_5.id]);
});

test("a wrong choice is undone at the next question too, not only once the packs are there", async () => {
  const all = shelves();
  const sizes = [
    { value: 5, unit: "kg" as const },
    { value: 25, unit: "kg" as const },
  ];
  world.dayGuide.next.push(brandTurn(all), brandTurn(all));
  world.dayGuide.afterTaps.push({
    step: { ...guidanceStep("choose_value", "choose_size", { skippable: true }), sizes },
    packs: [all.marche, all.marche5],
  });
  await open();
  await type(WORDS);
  await press("day-ask");
  expect(screen.queryByTestId("day-change")).toBeNull();
  await press("day-choice-Marque du Marché");
  expect(questions()).toHaveTextContent(tb("daily.whichSize"), { exact: false });
  await press("day-change");
  expect(questions()).toHaveTextContent(tb("daily.whichBrand"), { exact: false });
  expect(sent("POST", `${START}/aig_day_2/messages`)[0]?.body).toEqual({ text: WORDS });
});

test("words nobody could read, then no connection: what may help stays, and nothing says no product was found", async () => {
  const all = shelves();
  world.dayGuide.next.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  reply(`POST ${MESSAGES}`, () => Promise.resolve(refusal(409, "AI_UNAVAILABLE")));
  await press("day-ask");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("day-hint")).toHaveTextContent(tb("daily.onlyName"));
  expect(screen.queryByTestId("day-ask")).toBeNull();
  expect(screen.queryByTestId("day-no-match")).toBeNull();
  expect(screen.queryByTestId("day-propose")).toBeNull();
  // Read since, they're no longer said not to be.
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  await press("day-ask");
  expect(packs()).toEqual([MARCHE.id]);
  await type("riz");
  await type(WORDS);
  expect(screen.queryByTestId("day-hint")).toBeNull();
});

test("too many searches started: the microphone says it couldn't begin, since nothing was recorded", async () => {
  shelves();
  world.voice.on = true;
  await open();
  reply(`POST ${START}`, () => Promise.resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 })));
  await press("day-mic");
  expect(screen.getByTestId("voice-line")).toHaveTextContent(tb("voice.notStarted"));
  await press("voice-retry");
  expect(screen.getByTestId("voice-consent")).toBeTruthy();
});

test("« Annuler » as the session starts: the words never leave", async () => {
  shelves();
  await open();
  await type(WORDS);
  const slow = held();
  reply(`POST ${START}`, slow.reply);
  await press("day-ask");
  await press("day-help-cancel");
  await slow.release();
  await settle();
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(screen.getByTestId("day-ask")).toBeTruthy();
});

test("a choice answered once the words changed is never drawn over them", async () => {
  const all = shelves();
  world.dayGuide.next.push(brandTurn(all));
  world.dayGuide.afterTaps.push(foundTurn(all.marche));
  await open();
  await type(WORDS);
  await press("day-ask");
  const slow = held();
  reply(`POST ${ANSWERS}`, slow.reply);
  await press("day-choice-Marque du Marché");
  await type("huile");
  await slow.release();
  await settle();
  expect(screen.getByTestId("day-search").props.value).toBe("huile");
  expect(packs()).toEqual([HUILE.id]);
  expect(screen.queryByTestId("day-change")).toBeNull();
});

test("another size's packs are said to be another size's (T51)", async () => {
  shelves();
  const riz = { name: { value: "riz", ...explicit }, size: { value: { value: 50, unit: "kg" }, ...explicit } };
  world.dayGuide.next.push({ step: guidanceStep("no_match", "no_match"), filters: riz, packs: [] });
  await open();
  await type("un gros sac de riz de 50 kg");
  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await press("day-ask");
  expect(said.mock.calls.map(([text]) => text)).toEqual([tb("guide.waiting"), tb("daily.otherFormats")]);
});
