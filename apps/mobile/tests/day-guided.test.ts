// What B10 draws of a search in the buyer's own words (src/daily/dayGuided.ts; Stage 3, slice 10; ai §8.1,
// §12; docs/plans/stage-3-app-price-guidance.md): what waits for a tap, the one question asked, in the app's
// words with the catalog's names, and the packs listed under it (T47, T67, T70).
import { dayPack } from "../src/api/daily.ts";
import { isDailyPriceGuidance, type DailyPriceGuidanceBody } from "../src/api/shapes.ts";
import {
  changedAt,
  dayFoundOf,
  dayNeedsOf,
  namedOr,
  sizeWords,
  type DayFound,
  type DayListed,
} from "../src/daily/dayGuided.ts";
import type { DayGuideView } from "../src/daily/useDayGuide.ts";
import type { SchemaAttribute } from "../src/requests/terms.ts";
import {
  CATEGORIES,
  dayProductOf,
  follow,
  guidanceStep,
  installFakeApi,
  removeFakeApi,
  SERVER_TIME,
  TCL,
  TV_SCHEMA,
  type DayTurn,
  type Entry,
} from "./fake-api.ts";

beforeEach(installFakeApi);
afterEach(removeFakeApi);

const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque", attributes: [] });
const MARCHE = pack("var_marche_25", "Riz parfumé · Marque du Marché · sac de 25 kg");
const MARCHE_5 = pack("var_marche_5", "Riz parfumé · Marque du Marché · sac de 5 kg");
const GRENIER = pack("var_grenier_25", "Riz parfumé · Marque du Grenier · sac de 25 kg");
const explicit = { source: "explicit", confirmation_required: false };
const waiting = { source: "explicit", confirmation_required: true };
const plain = (text: string) => text.replace(/\s+/gu, " ");

/** A session at `turn`, as the server answers it. */
function sessionOf({ step, filters, packs = [], status = "awaiting_clarification" }: DayTurn): DailyPriceGuidanceBody {
  const session = {
    id: "aig_day_1",
    mode: "daily_price_search",
    version: 2,
    status,
    step,
    filters: { attributes: [], unknown_keys: [], ...filters },
    zones: [{ id: "zone_gounghin", name: "Gounghin" }],
    candidates: packs.map((one) => dayProductOf(one, [])),
    voice_available: false,
    messages_left: 29,
    created_at: SERVER_TIME,
    expires_at: SERVER_TIME,
    server_time: SERVER_TIME,
  };
  if (!isDailyPriceGuidance(session)) throw new Error("not a session the guard accepts");
  return session;
}
const followed = () => [follow(MARCHE), follow(MARCHE_5), follow(GRENIER)];
/** The phone's own list, read at the session's instant unless said. */
const listed = (packs: ReturnType<typeof followed>, readAt = SERVER_TIME): DayListed => ({
  readAt,
  items: packs.map((one) => {
    const product = sessionOf({ step: guidanceStep("no_match", "no_match"), packs: [one] }).candidates[0];
    if (!product) throw new Error("no pack");
    return dayPack(product);
  }),
});
const known = { categories: CATEGORIES, schema: TV_SCHEMA.attributes as unknown as SchemaAttribute[] };
const all: Parameters<typeof dayFoundOf>[3] = { canAsk: true, unread: false, known };
const answered = (session: DailyPriceGuidanceBody): DayGuideView => ({
  kind: "answered",
  session,
  busy: false,
  tapped: false,
});
const found = (turn: DayTurn, words = "", more = all): DayFound =>
  dayFoundOf(listed(followed()), words, answered(sessionOf(turn)), more);
const ids = ({ packs }: DayFound) => packs.map(({ entry }) => entry.id);

test("the phone's own list answers first; the server is offered only for words nothing there has, once (T68)", () => {
  const items = listed(followed());
  const off: DayGuideView = { kind: "off" };
  expect(dayFoundOf(items, "", off, all)).toMatchObject({ ask: false, missing: null, step: null });
  expect(ids(dayFoundOf(items, "riz grenier", off, all))).toEqual([GRENIER.id]);
  expect(dayFoundOf(items, "le prix du riz", off, all)).toMatchObject({ packs: [], ask: true, missing: null });
  // A guest, no connection, or words not served: as before this slice.
  expect(dayFoundOf(items, "le prix du riz", off, { ...all, canAsk: false })).toMatchObject({
    ask: false,
    missing: "notFollowed",
  });
  // These words went, and couldn't be read: a name alone may be found, and they can go again while served.
  for (const canAsk of [true, false])
    expect(dayFoundOf(items, "le prix du riz", off, { ...all, canAsk, unread: true })).toMatchObject({
      ask: canAsk,
      missing: "unclear",
    });
  for (const view of [{ kind: "waiting" }, { kind: "stopped", why: "lost", wait: null, session: null }] as const)
    expect(dayFoundOf(items, "riz", view, all)).toEqual({
      packs: [],
      otherFormats: false,
      missing: null,
      ask: false,
      step: null,
    });
});

test("what was understood and waits is shown together, in a title's order, each with the tap that removes it (T67)", () => {
  const { step } = found({
    step: guidanceStep("confirm_values", "confirm_values"),
    filters: {
      category: { category: { id: "cat_alim", name: "Alimentation" }, ...waiting },
      name: { value: "riz", ...waiting },
      brand: { value: "Marque du Marché", source: "inferred", confirmation_required: false },
      grade: { value: "brisé", ...explicit },
      size: { value: { value: 0.75, unit: "l" }, ...waiting },
      attributes: [
        {
          value: {
            type: "number",
            key: "ecran_pouces",
            label: "Écran",
            display: "43 pouces",
            value: 43,
            on_card: true,
          },
          ...waiting,
        },
      ],
    },
  });
  if (step?.kind !== "confirm") throw new Error("not a confirmation");
  expect(step.values.map(({ label, answer }) => [plain(label), answer])).toEqual([
    ["Alimentation", { kind: "clear", field: "category" }],
    ["Riz", { kind: "clear", field: "name" }],
    ["Marque du Marché", { kind: "clear", field: "brand" }],
    ["0,75 L", { kind: "clear", field: "size" }],
    ["Écran : 43 pouces", { kind: "clear", field: "attribute", key: "ecran_pouces" }],
  ]);
});

test("brands, qualities and sizes are asked as the packs have them, « Je ne sais pas » only where it may be skipped", () => {
  const packs = followed();
  const asks = (question: string, more: Partial<DayTurn["step"]>, skippable = true) =>
    found({ step: { ...guidanceStep("choose_value", question, { skippable }), ...more }, packs }).step;
  expect(asks("choose_brand", { names: ["Marque du Grenier", "Marque du Marché"] })).toEqual({
    kind: "question",
    question: {
      title: "Quelle marque\u00A0?",
      choices: ["Marque du Grenier", "Marque du Marché"].map((brand) => ({
        id: brand,
        label: brand,
        answer: { kind: "brand", brand },
      })),
      number: null,
      skip: { kind: "clear", field: "brand" },
    },
  });
  expect(asks("choose_grade", { names: ["brisé", "long grain"] }, false)).toMatchObject({
    question: {
      title: "Quelle qualité\u00A0?",
      choices: [{ label: "Brisé", answer: { kind: "grade", grade: "brisé" } }, { label: "Long grain" }],
      skip: null,
    },
  });
  expect(
    asks("choose_size", {
      sizes: [
        { value: 5, unit: "kg" },
        { value: 25, unit: "kg" },
      ],
    }),
  ).toMatchObject({
    question: {
      title: "Quel format\u00A0?",
      choices: [
        { label: "5\u00A0kg", answer: { kind: "size", size: { value: 5, unit: "kg" } } },
        { label: "25\u00A0kg" },
      ],
      skip: { kind: "clear", field: "size" },
    },
  });
});

test("a question with one choice, or with none the catalog backs, isn't asked: the packs found are listed (T67)", () => {
  const packs = followed();
  const tv = { category: { category: { id: "cat_tv", name: "Téléviseurs" }, ...explicit } };
  for (const step of [
    { ...guidanceStep("choose_value", "choose_brand"), names: ["Marque du Marché"] },
    guidanceStep("choose_value", "choose_size"),
    guidanceStep("choose_category", "choose_category", { category_ids: ["cat_tv", "cat_inconnue"] }),
    guidanceStep("choose_value", "choose_attribute", { attribute_key: "inconnu", option_values: ["a", "b"] }),
    guidanceStep("choose_value", "choose_attribute", {
      attribute_key: "resolution",
      option_values: ["full_hd", "uhd_8k"],
    }),
    // Not a component a question is drawn with.
    { ...guidanceStep("review", "choose_brand"), names: ["Marque du Marché", "Marque du Grenier"] },
  ])
    expect([step.question, found({ step, packs, filters: tv }).step]).toEqual([step.question, { kind: "packs" }]);
  // With no pack to list either, nothing usable was understood.
  expect(found({ step: guidanceStep("choose_value", "choose_size") })).toMatchObject({
    step: { kind: "lost" },
    missing: "unclear",
  });
  expect(found({ step: guidanceStep("manual", "manual_form", { reason: "model_invalid" }), packs })).toMatchObject({
    packs: [],
    missing: "unclear",
    ask: true,
  });
});

test("a question waits for the catalog it's drawn from, and is asked for the category understood alone", () => {
  const step = guidanceStep("choose_value", "choose_attribute", {
    attribute_key: "resolution",
    option_values: ["full_hd", "uhd_4k"],
    skippable: true,
  });
  const tv = { category: { category: { id: "cat_tv", name: "Téléviseurs" }, ...explicit } };
  const packs = followed();
  expect(dayNeedsOf(sessionOf({ step, filters: tv }))).toEqual({ kind: "schema", of: "cat_tv" });
  expect(dayNeedsOf(sessionOf({ step }))).toBeNull();
  expect(
    dayNeedsOf(sessionOf({ step: guidanceStep("choose_category", "choose_category", { category_ids: ["a", "b"] }) })),
  ).toEqual({ kind: "categories" });
  const unread = { ...all, known: { categories: undefined, schema: undefined } };
  expect(found({ step, filters: tv, packs }, "", unread).step).toEqual({ kind: "reading" });
  expect(found({ step, filters: tv, packs }).step).toMatchObject({ kind: "question" });
});

test("the packs found are the list's own, in the session's order, so their prices are read and end as the others' (T2)", () => {
  const packs = followed();
  const items = listed(packs);
  const step = guidanceStep("choose_product", "choose_product", { entry_ids: [GRENIER.id, MARCHE.id] });
  const answer = dayFoundOf(items, "", answered(sessionOf({ step, packs })), all);
  expect(ids(answer)).toEqual([GRENIER.id, MARCHE.id]);
  expect(answer.packs[0]).toBe(items.items[2]);
  // One the list hasn't read yet comes from the session.
  expect(ids(dayFoundOf(listed(packs.slice(0, 2)), "", answered(sessionOf({ step, packs })), all))).toEqual([
    GRENIER.id,
    MARCHE.id,
  ]);
});

test("a price the session read after the list is the one shown, and the list is read again (T2)", () => {
  const packs = [follow(MARCHE)];
  const step = guidanceStep("choose_product", "choose_product", { entry_ids: [MARCHE.id] });
  const session = sessionOf({ step, packs });
  const [candidate] = session.candidates;
  if (!candidate) throw new Error("no candidate");
  const dearer: DailyPriceGuidanceBody = { ...session, candidates: [{ ...candidate, shops: 3 }] };
  const before = listed(packs, "2026-12-03T00:00:00.000Z");
  const view = answered(dearer);
  expect(dayFoundOf(before, "", view, all).packs[0]?.shops).toBe(3);
  expect(changedAt(before, view)).toBe(Date.parse(SERVER_TIME));
  // The same answer: the session's is drawn, and nothing is read for it.
  expect(changedAt(before, answered(session))).toBe(0);
  // The list read since: its own.
  const after = listed(packs, "2026-12-31T00:00:00.000Z");
  expect(dayFoundOf(after, "", view, all).packs[0]).toBe(after.items[0]);
  expect(changedAt(after, view)).toBe(0);
});

test("nothing in the size asked: the product's other sizes, said so; nothing like it: « Pas de produit »", () => {
  const none = (filters: DayTurn["filters"]) =>
    found({ step: guidanceStep("no_match", "no_match"), ...(filters ? { filters } : {}) }, "le riz en 50 kg");
  const riz = { name: { value: "riz", ...explicit }, size: { value: { value: 50, unit: "kg" }, ...explicit } };
  expect(ids(none(riz))).toEqual([MARCHE.id, MARCHE_5.id, GRENIER.id]);
  expect(none(riz)).toMatchObject({ otherFormats: true, missing: null });
  expect(ids(none({ ...riz, brand: { value: "Marque du Grenier", ...explicit } }))).toEqual([GRENIER.id]);
  expect(none({ name: { value: "sucre", ...explicit } })).toMatchObject({ packs: [], missing: "notFollowed" });
  expect(none(undefined)).toMatchObject({ packs: [], otherFormats: false, missing: "notFollowed" });
  // Followed in another size under a title without these words, for all the phone knows.
  expect(none({ ...riz, name: { value: "céréales", ...explicit } })).toMatchObject({
    packs: [],
    otherFormats: false,
    missing: "notInSize",
  });
  // With a characteristic asked too, the size may be there: nothing is said of it.
  const screen43 = {
    value: { type: "number", key: "ecran_pouces", label: "Écran", display: "43 pouces", value: 43, on_card: true },
    ...explicit,
  };
  expect(none({ ...riz, attributes: [screen43] })).toMatchObject({ otherFormats: false, missing: "notInSize" });
});

test("a size is written as the catalog's titles write it, and a proposal takes the name understood", () => {
  expect(
    [
      { value: 25, unit: "kg" as const },
      { value: 0.75, unit: "l" as const },
      { value: 1_000, unit: "g" as const },
    ].map((one) => plain(sizeWords(one))),
  ).toEqual(["25 kg", "0,75 L", "1 000 g"]);
  const step = guidanceStep("no_match", "no_match");
  expect(namedOr(sessionOf({ step, filters: { name: { value: "sucre", ...explicit } } }), "du sucre")).toBe("sucre");
  const whole = {
    name: { value: "riz", ...explicit },
    grade: { value: "brisé", ...explicit },
    brand: { value: "Marque du Marché", ...explicit },
    size: { value: { value: 50, unit: "kg" }, ...explicit },
  };
  expect(plain(namedOr(sessionOf({ step, filters: whole }), "le prix du riz"))).toBe(
    "riz brisé Marque du Marché 50 kg",
  );
  expect(namedOr(sessionOf({ step }), "du sucre")).toBe("du sucre");
});
