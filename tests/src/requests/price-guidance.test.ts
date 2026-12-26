// The buyer's search in words and voice in Le Prix du Jour (docs/plans/stage-3-price-guidance.md; B10; ai §3, §4.2,
// §5.2, §8.1, §11.2, §12.1, §16.2; cat §9.1; FQ98, FQ100; ADR-061, ADR-063, ADR-064; T1, T2, T6, T7, T9, T11, T54,
// T62, T65 to T70): from a sentence to the packs followed, one question at a time; the shops' prices read at each
// answer, never the model's; each tap; what the model is given; the switch, the limits and the key; and who may.
// The platform's AI switches are one row each for the whole database: this file turns `ai_price_guidance`,
// `ai_request_guidance` and `ai_voice` on, and leaves each as it found it.
import { randomUUID } from "node:crypto";
import {
  DISCLOSURE_VERSION,
  ensureAiPurge,
  FAKE_TRANSCRIPT,
  fakeEmbedding,
  MONTHLY_LIMIT_USD_MICROS,
  monthOf,
  plainM4a,
  purgeAi,
  PURGE_SUBJECT,
} from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ATTRIBUTES, Catalog, size, word } from "../catalog/published.ts";
import { Counter, idOf, type Seller } from "../counter/counter.ts";
import { buyer, call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { answerOf, factOf } from "./facts.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const SWITCHES = ["ai_price_guidance", "ai_request_guidance", "ai_voice"] as const;
const PATH = "/v1/daily-price-guidance";

let was: Record<string, boolean>;
let admin: { access: string; id: string };
let catalog: Catalog;
/** The rice's own word, which no other file's packs hold; its category, and a category beside it. */
let rice: string;
let grains: string;
let drinks: string;
const drinksName = `Boissons ${word("c")}`;
/** The family « Boissons » holds, its packs' only name, and one of them. */
let soda: string;
let drink: string;
/** Two brands no other file's packs have. */
let savor: string;
let dinor: string;
/** The rices, by brand, grade and size: Savor's 25 kg and 5 kg, fragrant and broken; Dinor's 25 kg and 5 000 g. */
const packs: Record<string, string> = {};
let shop: Seller & { readonly zoneId: string };
let far: Seller & { readonly zoneId: string };
let me: { access: string; id: string; phone: string };

const platformOn = async (key: string) =>
  (
    await kit.sql<{ enabled: boolean }[]>`
      SELECT enabled FROM app.feature_switch WHERE key = ${key} AND scope = 'platform'`
  )[0]?.enabled ?? false;

/** Previews and applies a platform switch as a fresh admin (S14), past its last change. */
async function switched(key: string, enabled: boolean): Promise<void> {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) kit.clock.advance(Math.ceil(last.ms - now) + 1000);
  const by = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", by.access, {
    payload: { key, scope: "platform", scope_id: "platform", enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`price-guidance: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", by.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai du guidage" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`price-guidance: the switch answered ${applied.body}`);
}

const send = (path: string, body: Json, version: number | null, key: string | null = randomUUID(), who = me) =>
  call(kit, "POST", `${PATH}${path}`, who.access, {
    payload: body,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });
const made = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 201) {
    throw new Error(
      `price-guidance: answered ${String(answer.statusCode)} ${answer.body} ${kit.logs.slice(-3).join("\n")}`,
    );
  }
  return answer.json<Json>();
};
const started = async (zones: readonly string[] = [shop.zoneId], who = me): Promise<Json> =>
  made(await send("", { zone_ids: zones }, null, randomUUID(), who));
const say = async (session: Json, text: string): Promise<Json> =>
  made(await send(`/${idOf(session)}/messages`, { text }, session["version"] as number));
const tap = async (session: Json, answer: Json): Promise<Json> =>
  made(await send(`/${idOf(session)}/answers`, answer, session["version"] as number));
const read = (id: string, who: { access: string } = me) => call(kit, "GET", `${PATH}/${id}`, who.access);
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const step = (session: Json) => session["step"] as Json;
const filters = (session: Json) => session["filters"] as Json;
const categoryIn = (session: Json) => ((filters(session)["category"] as Json | undefined)?.["category"] as Json)["id"];
const entries = (session: Json) => (session["candidates"] as Json[]).map((each) => (each["variant"] as Json)["id"]);
/** The words said, the model answering these facts. */
const saying = async (session: Json, text: string, ...facts: ReturnType<typeof factOf>[]): Promise<Json> => {
  kit.language.script(answerOf(...facts));
  return say(session, text);
};
/** The packs answered, by their name here, each with its lowest price. */
const found = (session: Json) =>
  (session["candidates"] as Json[]).map((each) => {
    const id = (each["variant"] as Json)["id"];
    const name = Object.entries(packs).find(([, pack]) => pack === id)?.[0] ?? id;
    return [name, (each["lowest"] as Json | undefined)?.["amount_xof"]];
  });
const rowsOf = async (id: string) =>
  (
    await kit.sql<{ status: string; version: number; terms: Json }[]>`
      SELECT status, version, terms FROM app.ai_session WHERE id = ${id}`
  )[0];

beforeAll(async () => {
  await daily.setUp();
  was = Object.fromEntries(await Promise.all(SWITCHES.map(async (key) => [key, await platformOn(key)] as const)));
  for (const key of SWITCHES) if (!was[key]) await switched(key, true);
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  rice = word("riz");
  savor = `Savor${word("b")}`;
  dinor = `Dinor${word("b")}`;
  grains = await catalog.category(`Cereales ${word("c")}`);
  drinks = await catalog.category(drinksName);
  const family = idOf(await catalog.family(grains, `Grain ${rice}`, { attributes: [] }));
  const pack = async (name: string, brand: string, grade: string, value: number, unit: string) => {
    packs[name] = await daily.pack({
      family_id: family,
      title: `${brand} ${grade} ${String(value)} ${unit}`,
      brand,
      model: `M ${word("m")}`,
      grade,
      pack: { count: 1, container: "sac", size: { value, unit } },
    });
  };
  await pack("savor25", savor, "Parfumé", 25, "kg");
  await pack("savor5", savor, "Parfumé", 5, "kg");
  await pack("savor25broken", savor, "Brisé", 25, "kg");
  await pack("dinor25", dinor, "Parfumé", 25, "kg");
  await pack("dinor5", dinor, "Parfumé", 5_000, "g");
  await pack("dinor5broken", dinor, "Brisé", 5, "kg");
  soda = word("limonade");
  const sodas = idOf(await catalog.family(drinks, `Bouteille de ${soda}`, { attributes: [] }));
  drink = await daily.pack({ family_id: sodas, title: `Pop ${word("p")}` });
  shop = await daily.shop(Object.values(packs));
  far = await daily.shop(Object.values(packs));
});
beforeEach(async () => {
  // A fresh buyer: an account starts 20 sessions in ten minutes, and the clock moves past a session below.
  me = await buyer(kit);
});
afterAll(async () => {
  for (const key of SWITCHES) if (!was[key]) await switched(key, false);
  await places.remove();
  await kit.close();
});

/** Two screens of one brand followed, by their size: 43 and 32 pouces. */
async function screens(): Promise<Record<"brand" | "category" | "categoryId" | "large" | "small", string>> {
  admin = await operator(kit, "admin");
  const [name, brand] = [word("ecrans"), `Hisa${word("b")}`];
  const category = await catalog.category(`${name.charAt(0).toUpperCase()}${name.slice(1)}`);
  const family = idOf(await catalog.family(category, `Modeles ${word("f")}`, { attributes: [] }));
  const pack = (value: number) =>
    daily.pack({
      family_id: family,
      title: `${brand} ${String(value)}`,
      brand,
      model: `M ${word("m")}`,
      attributes: [size(value)],
    });
  return { brand, category: name, categoryId: category, large: await pack(43), small: await pack(32) };
}

describe("from a sentence to the packs (B10; ai §8.1)", () => {
  it("starts with the words box, in the zones named, holding nothing", async () => {
    const session = await started([far.zoneId, shop.zoneId]);
    expect(session).toMatchObject({
      version: 1,
      status: "created",
      mode: "daily_price_search",
      step: { component: "describe", question: "describe_product", skippable: false },
      filters: { attributes: [], unknown_keys: [] },
      candidates: [],
      messages_left: 30,
      voice_available: true,
    });
    expect((session["zones"] as Json[]).map((zone) => zone["id"]).sort()).toEqual([shop.zoneId, far.zoneId].sort());
    expect(Object.keys(filters(session)).sort()).toEqual(["attributes", "unknown_keys"]);
  });

  it("asks one thing at a time while too many match, then shows the packs with the shops' prices", async () => {
    await daily.confirm(shop, packs["savor25"] ?? "", 17_500);
    await daily.confirm(shop, packs["dinor25"] ?? "", 16_900);
    await daily.confirm(far, packs["savor5"] ?? "", 4_000);
    // The family's own word finds its packs, which their titles don't hold.
    let session = await say(await started(), `c combien le ${rice} ?`);
    expect(filters(session)["name"]).toEqual({ value: rice, source: "explicit", confirmation_required: false });
    expect(step(session)).toEqual({
      component: "choose_value",
      question: "choose_brand",
      names: [dinor, savor],
      skippable: true,
    });
    // Those with a price in the zones first; another zone's price is never shown.
    expect(found(session).slice(0, 2)).toEqual([
      ["dinor25", 16_900],
      ["savor25", 17_500],
    ]);
    expect(found(session)).toHaveLength(6);
    expect(JSON.stringify(session)).not.toContain("4000");
    // « Je ne sais pas » for the brand: the grade next, never the brand again.
    session = await tap(session, { kind: "clear", field: "brand" });
    expect(step(session)).toMatchObject({ question: "choose_grade", names: ["Brisé", "Parfumé"] });
    session = await tap(session, { kind: "grade", grade: "parfume" });
    // The catalog's own spelling; four are read at a glance.
    expect(filters(session)["grade"]).toMatchObject({ value: "Parfumé", source: "explicit" });
    expect(step(session)).toMatchObject({ component: "choose_product", question: "choose_product" });
    expect(step(session)["entry_ids"]).toEqual(
      (session["candidates"] as Json[]).map((each) => (each["variant"] as Json)["id"]),
    );
    expect(session["status"]).toBe("ready_for_review");
    // A size, whatever its unit: 5 kg finds the pack of 5 000 g too.
    session = await tap(session, { kind: "size", size: { value: 5, unit: "kg" } });
    expect(found(session).map(([name]) => name)).toEqual(["dinor5", "savor5"]);
  });

  it("reads the brand, the grade and the size the words say, and opens nothing by itself", async () => {
    const session = await say(await started(), `je cherche ${rice} ${savor} brisé en sac de 25 kg`);
    expect(found(session).map(([name]) => name)).toEqual(["savor25broken"]);
    expect(filters(session)).toMatchObject({
      name: { value: rice },
      brand: { value: savor, source: "explicit" },
      grade: { value: "Brisé", source: "explicit" },
      size: { value: { value: 25, unit: "kg" }, source: "explicit" },
    });
    expect(step(session)).toMatchObject({ component: "choose_product", entry_ids: [packs["savor25broken"]] });
  });

  it("ends at no_match for a pack nobody follows, and proposes no other feature (T66)", async () => {
    const session = await say(await started(), "un accordéon rouge");
    expect(step(session)).toEqual({ component: "no_match", question: "no_match", skippable: false });
    expect(session["candidates"]).toEqual([]);
  });

  it("gives way to the category the words name when no pack is called so", async () => {
    const session = await saying(await started(), drinksName, factOf(drinksName, "NAME", drinksName));
    expect(filters(session)["name"]).toBeUndefined();
    expect(filters(session)["category"]).toMatchObject({ source: "explicit", confirmation_required: false });
    expect(categoryIn(session)).toBe(drinks);
    expect(entries(session)).toEqual([drink]);
    // Its first word alone may name another (« une huile » is no « Huiles moteur »): a tap says so.
    const less = await saying(await started(), "une boisson", factOf("boisson", "NAME", "boisson"));
    expect(filters(less)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    expect([categoryIn(less), step(less)["component"], entries(less)]).toEqual([drinks, "confirm_values", []]);
  });

  it("asks before a category that says less than the words, or that only the model says, and never adds the one held", async () => {
    // « Boisson au gingembre »: the category isn't all they said.
    const ginger = [factOf("boisson au gingembre", "NAME", "boisson au gingembre")];
    const more = await saying(
      await started(),
      "une boisson au gingembre",
      ...ginger,
      factOf("boisson", "CATEGORY", drinks),
    );
    expect(filters(more)["name"]).toBeUndefined();
    expect(filters(more)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    expect([step(more)["component"], entries(more)]).toEqual(["confirm_values", []]);
    // A word nothing names, the category a guess.
    const guess = [
      factOf("rafraîchissement", "NAME", "rafraîchissement"),
      factOf("rafraîchissement", "CATEGORY", drinks),
    ];
    const guessed = await saying(await started(), "un rafraîchissement", ...guess);
    expect(filters(guessed)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    // Beside the category held, the guess says nothing new: the name stays, and nothing is called so.
    const held = await tap(await started(), { kind: "category", category_id: drinks });
    const none = await saying(held, "un rafraîchissement", ...guess);
    expect(filters(none)["name"]).toMatchObject({ value: "rafraîchissement" });
    expect(step(none)).toMatchObject({ component: "no_match" });
  });

  it("drops a guessed category the packs found aren't in, and is sure of the one they are in", async () => {
    const facts = (category: string) => [factOf(rice, "NAME", rice), factOf(rice, "CATEGORY", category)];
    const wrong = await saying(await started(), `du ${rice}`, ...facts(drinks));
    expect(filters(wrong)["category"]).toBeUndefined();
    expect(found(wrong)).toHaveLength(6);
    const right = await saying(await started(), `du ${rice}`, ...facts(grains));
    expect(filters(right)["category"]).toMatchObject({ source: "explicit", confirmation_required: false });
  });

  it("finds a pack by its family's words as people say them: a plural, a small word between", async () => {
    // « Bouteille de limonade » is the family's name alone; no word of the pack's title is said.
    for (const words of [soda, `bouteille ${soda}`, `bouteilles de ${soda}`]) {
      const session = await saying(await started(), words, factOf(words, "NAME", words));
      expect(entries(session), words).toEqual([drink]);
    }
  });

  it("asks before any price, when the words say more than the model kept of them (T67)", async () => {
    const [kept, five] = [factOf(rice, "NAME", rice), factOf("5 kg", "PACK", null)];
    // Rice there is, but none from there: what was understood waits for a tap, and nothing is shown for it.
    const session = await saying(await started(), `${rice} de Bama 5 kg`, kept, five);
    const waits = { confirmation_required: true };
    expect(filters(session)).toMatchObject({ name: { value: rice, ...waits }, size: waits });
    expect([step(session)["component"], entries(session)]).toEqual(["confirm_values", []]);
    expect(found(await tap(session, { kind: "confirm" })).map(([name]) => name)).toEqual(
      expect.arrayContaining(["savor5", "dinor5", "dinor5broken"]),
    );
    // In a second message too, whether the name held is said again or not.
    for (const [words, ...facts] of [
      [`${rice} de Bama`, kept],
      ["5 kg de Bama", five],
    ] as const) {
      const held = await saying(await started(), rice, kept);
      expect(filters(held)["name"], words).toMatchObject({ value: rice, confirmation_required: false });
      const more = await saying(held, words, ...facts);
      expect(filters(more)["name"], words).toMatchObject({ value: rice, ...waits });
      expect([step(more)["component"], entries(more)], words).toEqual(["confirm_values", []]);
    }
    const on = await saying(await saying(await started(), rice, kept), `5 kg ${dinor}`, five);
    expect(filters(on)["name"]).toMatchObject({ value: `${rice} ${dinor}`, confirmation_required: false });
    expect(found(on).map(([name]) => name)).toEqual(expect.arrayContaining(["dinor5", "dinor5broken"]));
    // A pack is called so, by its family's words or its own: they're the name, and nothing waits.
    const whole = await saying(await started(), `${rice} de ${dinor}`, kept);
    expect(filters(whole)["name"]).toMatchObject({ value: `${rice} de ${dinor}`, confirmation_required: false });
    expect(found(whole).map(([name]) => name)).toEqual(expect.arrayContaining(["dinor25", "dinor5", "dinor5broken"]));
    // Beside a category held alone, one of its products, or nothing sure.
    const drink = await saying(await started(), "une boisson", factOf("boisson", "CATEGORY", drinks));
    const other = await saying(drink, `5 kg ${dinor}`, five);
    expect([categoryIn(other), step(other)["component"], entries(other)]).toEqual([drinks, "confirm_values", []]);
    // None is called by what was kept either: their own words stay, and nothing is found.
    const none = await saying(await started(), "attieke de Bouake", factOf("attieke", "NAME", "attieke"));
    expect(filters(none)["name"]).toMatchObject({ value: "attieke de Bouake", confirmation_required: false });
    expect([step(none)["component"], entries(none)]).toEqual(["no_match", []]);
    // Beside a category's words, as beside a name's.
    for (const fact of [factOf("boisson", "NAME", "boisson"), factOf("boisson", "CATEGORY", drinks)]) {
      const orange = await saying(await started(), "une boisson d'orange", fact);
      expect(filters(orange)["category"]).toMatchObject(waits);
      expect([step(orange)["component"], entries(orange)]).toEqual(["confirm_values", []]);
    }
  });

  it("starts again with another product, however the first was named (T67)", async () => {
    // A category, then a name whose packs it doesn't hold.
    let session = await saying(await started(), "une boisson", factOf("boisson", "NAME", "boisson"));
    session = await saying(session, `du ${rice}`, factOf(rice, "NAME", rice));
    expect(filters(session)["category"]).toBeUndefined();
    expect(found(session)).toHaveLength(6);
    // A name, a size, then a category that holds none of its packs.
    session = await tap(session, { kind: "clear", field: "brand" });
    session = await saying(session, "en 25 kg", factOf("25 kg", "PACK", null));
    session = await saying(session, "plutôt une boisson", factOf("boisson", "CATEGORY", drinks));
    expect(Object.keys(filters(session)).sort()).toEqual(["attributes", "category", "unknown_keys"]);
    expect(entries(session)).toEqual([drink]);
    // One the model only guesses then says nothing: the name held finds packs.
    session = await saying(session, `je veux du ${rice}`, factOf(rice, "NAME", rice));
    session = await saying(session, "pour la maison", factOf("maison", "CATEGORY", drinks));
    expect(filters(session)["name"]).toMatchObject({ value: rice });
    expect(filters(session)["category"]).toBeUndefined();
    // Nor does one whose category they name in part: it waits, and the first is forgotten.
    const ginger = "boisson au gingembre";
    const facts = [factOf(ginger, "NAME", ginger), factOf("boisson", "CATEGORY", drinks)];
    const other = await saying(await say(await started(), `du ${rice}`), `une ${ginger}`, ...facts);
    expect(filters(other)["name"]).toBeUndefined();
    expect(filters(other)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    // Beside that category held, the name stays: nothing is called so.
    const held = await saying(await tap(await started(), { kind: "category", category_id: drinks }), ginger, ...facts);
    expect([filters(held)["name"], step(held)["component"]]).toMatchObject([{ value: ginger }, "no_match"]);
    // What they tapped isn't dropped unseen: the new one waits.
    session = await tap(session, { kind: "brand", brand: savor });
    session = await saying(session, "une boisson", factOf("boisson", "CATEGORY", drinks));
    expect(filters(session)["category"]).toMatchObject({ source: "explicit", confirmation_required: true });
    expect([step(session)["component"], filters(session)["brand"]]).toEqual(["confirm_values", undefined]);
  });

  it("asks which category an unclear word means, unless the packs it names are few enough to show", async () => {
    const unclear = word("q");
    const more = [await catalog.category(`Rayon ${word("c")}`), drinks];
    admin = await operator(kit, "admin");
    const vague = async (phrase: string, category_ids: string[]) => {
      const term = await call(kit, "POST", "/v1/studio/ai/vocabulary", admin.access, {
        payload: { kind: "clarify", phrase, category_ids, reason: "Dit comme ça en boutique" },
        headers: { "idempotency-key": randomUUID() },
      });
      expect(term.statusCode).toBe(201);
    };
    await vague(unclear, more);
    const asked = await saying(await started(), `un ${unclear}`, factOf(unclear, "CATEGORY", drinks));
    expect(step(asked)).toMatchObject({ component: "choose_category", reason: "ambiguous_term" });
    expect([...(step(asked)["category_ids"] as string[])].sort()).toEqual([...more].sort());
    expect(filters(asked)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    // Beside a category the word doesn't mean, named too: which of the two is it about? It waits, and the word is asked.
    const other = word("q");
    const shelves = [more[0] ?? "", await catalog.category(`Rayon ${word("c")}`)];
    await vague(other, shelves);
    const words = `un ${other} pour ma boisson`;
    const beside = await saying(await started(), words, factOf("boisson", "CATEGORY", drinks));
    expect(filters(beside)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    expect(step(beside)).toMatchObject({ component: "choose_category", reason: "ambiguous_term" });
    const shown = await saying(
      await started(),
      `${savor} ${rice} ${unclear} 5 kg`,
      factOf(rice, "NAME", rice),
      factOf(savor, "BRAND", savor),
    );
    expect(step(shown)).toMatchObject({ component: "choose_product" });
  });
});

describe("the prices (T2, T11, T67, T68)", () => {
  it("never reach the model, nor a shop, a zone, a count or a contact, and none it says is kept", async () => {
    await daily.confirm(shop, packs["savor25"] ?? "", 17_350);
    const calls = kit.language.received.length;
    kit.language.script(answerOf(factOf(rice, "NAME", rice), factOf("9 999 F", "OTHER", 9_999)));
    const session = await say(await started(), `${rice} à 9 999 F, appelle-moi au 70 12 34 56`);
    const sent = kit.language.received.slice(calls);
    expect(sent).toHaveLength(1);
    const context = JSON.parse(sent[0]?.context ?? "{}") as Json;
    expect(Object.keys(context).sort()).toEqual(
      ["brands", "categories", "filters", "grades", "locale", "mode", "names", "schemas", "vocabulary", "words"].sort(),
    );
    const [branch] = await kit.sql<{ name: string; public_id: string }[]>`
      SELECT name, public_id FROM app.branch WHERE id = ${shop.branchId}`;
    for (const secret of ["17350", "17 350", "70 12", branch?.name, branch?.public_id, shop.zoneId, shop.branchId]) {
      expect(JSON.stringify(sent)).not.toContain(secret);
    }
    expect(JSON.stringify(session)).not.toContain("9999");
    // The names, brands and grades of the packs followed, those the words name first.
    expect((context["names"] as string[])[0]).toBe(`Grain ${rice}`);
    expect(context["brands"]).toEqual(expect.arrayContaining([savor, dinor]));
  });

  it("never a name they typed with a contact in it either, whose words the next message would send (T68)", async () => {
    const session = await started();
    for (const name of [`${rice} 70 12 34 56`, `${rice} wa.me/22670123456`, "awa@exemple.bf"]) {
      const answer = await send(`/${idOf(session)}/answers`, { kind: "name", name }, 1);
      expect(codeOf(answer), name).toEqual([422, "INVALID_REQUEST", "name"]);
    }
    expect((await rowsOf(idOf(session)))?.version).toBe(1);
  });

  it("names first what the words name, and gives the values of its category (ai §5.2)", async () => {
    const { brand } = await screens();
    await say(await started(), `du ${rice}`);
    const context = JSON.parse(kit.language.received.at(-1)?.context ?? "{}") as Json;
    expect((context["names"] as string[])[0]).toBe(`Grain ${rice}`);
    await say(await started(), brand);
    const screen = JSON.parse(kit.language.received.at(-1)?.context ?? "{}") as Json;
    expect((screen["brands"] as string[])[0]).toBe(brand);
    expect(JSON.stringify(screen["schemas"])).toContain("ecran_pouces");
  });

  it("carry no pack stopped since, and say none is left when they all are", async () => {
    const millet = `Mil ${word("f")}`;
    const family = idOf(await catalog.family(grains, millet, { attributes: [] }));
    const lone = async () => {
      const brand = `Seul${word("b")}`;
      return { brand, id: await daily.pack({ family_id: family, title: `Mil ${brand}`, brand }) };
    };
    const [stopped, used] = [await lone(), await lone()];
    const session = await say(await started(), `mil ${stopped.brand}`);
    expect(step(session)).toMatchObject({ component: "choose_product", entry_ids: [stopped.id] });
    await daily.stop(stopped.id);
    const after = (await read(idOf(session))).json<Json>();
    expect(after["candidates"]).toEqual([]);
    expect(step(after)).toMatchObject({ component: "no_match" });
    // Followed still, but no longer sold new: Le Prix du Jour compares it no more (FQ108).
    await daily.nextVersion(used.id, { conditions: ["used"] });
    expect(step(await say(await started(), `mil ${used.brand}`))).toMatchObject({ component: "no_match" });
    // Nor is it told apart from the others: five are read at a glance, a sixth would ask the brand.
    admin = await operator(kit, "admin");
    for (let more = 0; more < 5; more += 1) await lone();
    me = { ...me, access: (await kit.signIn(me.phone, kit.installation())).access };
    const five = await say(await started(), millet);
    expect([step(five)["component"], entries(five).length]).toEqual(["choose_product", 5]);
  });
});

describe("a tap (answerDailyPriceGuidance; ai §4.2)", () => {
  it("is refused when no pack followed has it, naming the field, and changes nothing", async () => {
    const session = await say(await started(), rice);
    const refused: readonly (readonly [Json, unknown[]])[] = [
      [{ kind: "brand", brand: "Personne" }, [422, "INVALID_REQUEST", "brand"]],
      [{ kind: "grade", grade: "Personne" }, [422, "INVALID_REQUEST", "grade"]],
      [{ kind: "size", size: { value: 7, unit: "kg" } }, [422, "INVALID_REQUEST", "size"]],
      [{ kind: "size", size: { value: 25, unit: "l" } }, [422, "INVALID_REQUEST", "size"]],
      [{ kind: "name", name: "???" }, [422, "INVALID_REQUEST", "name"]],
      [{ kind: "category", category_id: "cat_nowhere" }, [404, "NOT_FOUND", "category_id"]],
      [{ kind: "attribute", value: { type: "boolean", key: "wifi", value: true } }, [422, "INVALID_REQUEST"]],
    ];
    for (const [answer, expected] of refused) {
      const got = codeOf(await send(`/${idOf(session)}/answers`, answer, session["version"] as number));
      expect(got.slice(0, expected.length), JSON.stringify(answer)).toEqual(expected);
    }
    expect((await rowsOf(idOf(session)))?.version).toBe(session["version"]);
  });

  it("takes each size the step offers, one no pack followed has too", async () => {
    let session = await tap(await say(await started(), rice), { kind: "size", size: { value: 25, unit: "kg" } });
    session = await saying(session, "non, 40 kg", factOf("40 kg", "PACK", null));
    const offered = { question: "choose_size", reason: "conflicting_values" };
    expect(step(session)).toMatchObject({
      ...offered,
      sizes: [
        { value: 25, unit: "kg" },
        { value: 40, unit: "kg" },
      ],
    });
    session = await tap(session, { kind: "size", size: { value: 40, unit: "kg" } });
    expect(step(session)).toMatchObject({ component: "no_match" });
    // Once held, it may be tapped again; another no pack has stays refused.
    session = await tap(session, { kind: "size", size: { value: 40_000, unit: "g" } });
    const other = { kind: "size", size: { value: 41, unit: "kg" } };
    expect(codeOf(await send(`/${idOf(session)}/answers`, other, session["version"] as number))).toEqual([
      422,
      "INVALID_REQUEST",
      "size",
    ]);
  });

  it("is one at a time: of two at one version, the second reads the session again (T54)", async () => {
    const session = await say(await started(), rice);
    const path = `/${idOf(session)}/answers`;
    const both = await Promise.all([
      send(path, { kind: "brand", brand: savor }, 2),
      send(path, { kind: "brand", brand: dinor }, 2),
    ]);
    expect(both.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(codeOf(both.find((answer) => answer.statusCode === 409) ?? both[0])).toEqual([409, "VERSION_CONFLICT"]);
    expect((await rowsOf(idOf(session)))?.version).toBe(3);
  });

  it("works with the switch off, once and at its version (T54, T69)", async () => {
    const session = await say(await started(), rice);
    await switched("ai_price_guidance", false);
    try {
      me = { ...me, access: (await kit.signIn(me.phone, kit.installation())).access };
      const key = randomUUID();
      const path = `/${idOf(session)}/answers`;
      const answer = { kind: "brand", brand: savor };
      const first = await send(path, answer, 2, key);
      expect(first.statusCode).toBe(201);
      expect((await send(path, answer, 2, key)).body).toBe(first.body);
      expect(codeOf(await send(path, { kind: "brand", brand: dinor }, 2, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
      expect(codeOf(await send(path, answer, 2))).toEqual([409, "VERSION_CONFLICT"]);
      expect(codeOf(await send(path, answer, null))).toEqual([422, "INVALID_REQUEST", "If-Match"]);
      // But no words, and no new session.
      expect(codeOf(await send(`/${idOf(session)}/messages`, { text: rice }, 3))).toEqual([409, "AI_UNAVAILABLE"]);
      expect((await rowsOf(idOf(session)))?.status).toBe("failed");
      expect(codeOf(await send("", { zone_ids: [shop.zoneId] }, null))).toEqual([409, "AI_UNAVAILABLE"]);
    } finally {
      await switched("ai_price_guidance", true);
    }
  });
});

/** The buyer's words said aloud, as B10 sends them: the consent, a recording, its transcript, then the words. */
async function speak(session: Json, text: string): Promise<Json> {
  const consent = await call(kit, "POST", "/v1/me/voice-consent", me.access, {
    payload: { disclosure_version: DISCLOSURE_VERSION },
    headers: { "idempotency-key": randomUUID() },
  });
  if (consent.statusCode !== 201) throw new Error(`price-guidance: the consent answered ${consent.body}`);
  const file = plainM4a({ ms: 2_000 });
  const path = `/${idOf(session)}/recordings`;
  const ticket = made(
    await send(path, { content_type: "audio/mp4", byte_size: file.length, duration_ms: 2_000 }, null),
  );
  expect(kit.storage.arrive(ticket["upload_url"] as string, file, "audio/mp4")).toBe(true);
  const recording = ticket["recording_id"] as string;
  const heard = made(await send(`${path}/${recording}/transcription`, {}, null));
  expect(heard["text"]).toBe(FAKE_TRANSCRIPT);
  const body = { text, recording_id: recording };
  return made(await send(`/${idOf(session)}/messages`, body, session["version"] as number));
}

describe("the page's list, before any search (listDailyProducts; T69)", () => {
  it("says to anyone whether words are read now, and the microphone heard", async () => {
    const served = async (q = "") => {
      const answer = await call(kit, "GET", `/v1/daily-prices?zone_id=${shop.zoneId}${q}`, undefined);
      expect(answer.statusCode).toBe(200);
      const page = answer.json<Json>();
      return [page["words_served"], page["voice_served"]];
    };
    // Words that find nothing, and words that are none, are told the same.
    expect([await served(), await served("&q=accordeon"), await served("&q=%3F%3F")]).toEqual([
      [true, true],
      [true, true],
      [true, true],
    ]);
    const turn = async (key: string, on: boolean) => {
      if ((await platformOn(key)) !== on) await switched(key, on);
    };
    try {
      await turn("ai_voice", false);
      expect(await served()).toEqual([true, false]);
      // The microphone is this search's: without the words, it's none.
      await turn("ai_voice", true);
      await turn("ai_price_guidance", false);
      expect([await served(), await served("&q=%3F%3F")]).toEqual([
        [false, false],
        [false, false],
      ]);
    } finally {
      await turn("ai_voice", true);
      await turn("ai_price_guidance", true);
    }
  });
});

describe("spoken words (T70)", () => {
  it("give values that wait for one tap, and find nothing until then", async () => {
    let spoken = await speak(await started(), `${rice} ${savor} 25 kg`);
    expect(step(spoken)).toMatchObject({ component: "confirm_values", question: "confirm_values" });
    expect(spoken["candidates"]).toEqual([]);
    for (const field of ["name", "brand", "size"]) {
      expect(filters(spoken)[field], field).toMatchObject({ source: "explicit", confirmation_required: true });
    }
    spoken = await tap(spoken, { kind: "confirm" });
    expect(found(spoken).map(([name]) => name)).toEqual(expect.arrayContaining(["savor25", "savor25broken"]));
    expect(found(spoken)).toHaveLength(2);
    expect(filters(spoken)["name"]).toMatchObject({ source: "confirmed", confirmation_required: false });
  });
});

describe("a category's values (ai §5.2, §8.1)", () => {
  it("narrow the packs once said, or tapped, and only a followed pack's", async () => {
    const { brand, category, large, small } = await screens();
    let session = await say(await started(), `${category} ${brand} 43 pouces`);
    expect(filters(session)["attributes"]).toMatchObject([
      { value: { key: "ecran_pouces", value: 43 }, source: "explicit", confirmation_required: false },
    ]);
    expect(entries(session)).toEqual([large]);
    session = await tap(session, { kind: "clear", field: "attribute", key: "ecran_pouces" });
    expect(entries(session)).toEqual([small, large]);
    session = await tap(session, { kind: "attribute", value: { type: "number", key: "ecran_pouces", value: 32 } });
    // At least 32 (the schema's own comparison): both fit.
    expect(entries(session)).toEqual([small, large]);
    session = await tap(session, { kind: "attribute", value: { type: "number", key: "ecran_pouces", value: 50 } });
    expect(step(session)).toMatchObject({ component: "no_match" });
  });

  it("finds maize by its name, however it's written, and never what isn't", async () => {
    admin = await operator(kit, "admin");
    const flours = await catalog.category(`Farines ${word("c")}`);
    const flour = `Farine${word("f")}`;
    const family = idOf(await catalog.family(flours, flour, { attributes: [] }));
    const maize = await daily.pack({ family_id: family, title: `${flour} de maïs`, brand: `Mais${word("b")}` });
    const wheat = await daily.pack({ family_id: family, title: `${flour} de blé`, brand: `Ble${word("b")}` });
    const kept = factOf(flour, "NAME", flour);
    for (const words of [`${flour} de maïs`, `${flour} de mais`]) {
      expect(entries(await saying(await started(), words, kept)), words).toEqual([maize]);
      expect(entries(await saying(await started(), words, factOf(words, "NAME", words))), words).toEqual([maize]);
    }
    const refused = await saying(await started(), `${flour} pas de blé`, kept);
    expect([step(refused)["component"], entries(refused)]).toEqual(["confirm_values", []]);
    expect(entries(await tap(refused, { kind: "confirm" })).sort()).toEqual([maize, wheat].sort());
  });

  it("name their category when the words don't, sure when the brand has no pack elsewhere", async () => {
    const { brand, categoryId, large } = await screens();
    const facts = [factOf(brand, "BRAND", brand), factOf("43 pouces", "ecran_pouces", 43)];
    const words = `${brand} 43 pouces`;
    const [sure, waits] = [{ confirmation_required: false }, { source: "inferred", confirmation_required: true }];
    const session = await saying(await started(), words, ...facts);
    expect(filters(session)["category"]).toMatchObject({ source: "explicit", ...sure });
    expect([categoryIn(session), entries(session)]).toEqual([categoryId, [large]]);
    // After another product, it starts again with this one.
    const after = await saying(await saying(await started(), rice, factOf(rice, "NAME", rice)), words, ...facts);
    expect(filters(after)["name"]).toBeUndefined();
    expect([categoryIn(after), entries(after)]).toEqual([categoryId, [large]]);
    // The brand makes something else too: which of them the values are about waits for a tap.
    const without = await catalog.category(`Rayon ${word("c")}`, undefined, true, ATTRIBUTES.slice(1));
    const cooler = { attributes: [], required_attribute_keys: [] };
    const other = idOf(await catalog.family(without, `Glaciere ${word("g")}`, cooler));
    const model = `M ${word("m")}`;
    // However its brand is written there.
    const cold = { family_id: other, title: `${brand} glaciere`, brand: brand.toUpperCase(), model, attributes: [] };
    const cooled = await daily.pack(cold);
    const either = await saying(await started(), words, ...facts);
    expect(filters(either)["category"]).toMatchObject(waits);
    expect([categoryIn(either), step(either)["component"]]).toEqual([categoryId, "confirm_values"]);
    // Followed no more, it says nothing.
    await daily.stop(cooled);
    const alone = await saying(await started(), words, ...facts);
    expect(filters(alone)["category"]).toMatchObject({ source: "explicit", ...sure });
    // Said aloud, the brand itself waits for a tap, and so does what it says (T70).
    kit.language.script(answerOf(...facts));
    const spoken = await speak(await started(), words);
    expect(filters(spoken)).toMatchObject({ brand: { confirmation_required: true }, category: waits });
    expect(entries(spoken)).toEqual([]);
  });

  it("take a wider category the model alone says, when the brand's packs are all under it", async () => {
    admin = await operator(kit, "admin");
    const [aisle, brand] = [await catalog.category(`Rayon ${word("c")}`), `Nid${word("b")}`];
    const shelf = await catalog.category(`Etagere ${word("c")}`, aisle);
    const family = idOf(await catalog.family(shelf, `Modeles ${word("f")}`, { attributes: [] }));
    const pack = await daily.pack({ family_id: family, title: `${brand} 1`, brand, model: `M ${word("m")}` });
    const facts = [factOf(brand, "BRAND", brand), factOf("maison", "CATEGORY", aisle)];
    const session = await saying(await started(), `${brand} pour la maison`, ...facts);
    expect(filters(session)["category"]).toMatchObject({ source: "explicit", confirmation_required: false });
    expect([categoryIn(session), entries(session)]).toEqual([aisle, [pack]]);
  });

  it("filter nothing while they wait for a tap (T70)", async () => {
    const { brand, category, categoryId, large, small } = await screens();
    // Nothing settled at all shows nothing, whatever waits: here a category guessed, and a value of it said aloud.
    const guess = `${category} en verre`;
    kit.language.script(
      answerOf(
        factOf(guess, "NAME", guess),
        factOf(category, "CATEGORY", categoryId),
        factOf("43 pouces", "ecran_pouces", 43),
      ),
    );
    const waiting = await speak(await started(), `${guess} 43 pouces`);
    expect(filters(waiting)).toMatchObject({
      category: { confirmation_required: true },
      attributes: [{ confirmation_required: true }],
    });
    expect([step(waiting)["component"], entries(waiting)]).toEqual(["confirm_values", []]);
    let session = await say(await started(), `${category} ${brand}`);
    session = await speak(session, "43 pouces");
    expect(filters(session)["attributes"]).toMatchObject([{ source: "explicit", confirmation_required: true }]);
    expect(step(session)).toMatchObject({ component: "confirm_values" });
    expect(entries(session)).toEqual([small, large]);
    expect(entries(await tap(session, { kind: "confirm" }))).toEqual([large]);
  });
});

describe("who may, and how often (T6, T7, T66; ai §16.2; FQ98)", () => {
  it("is its buyer alone, on this mode's routes: anyone else's reads as missing, and a guest signs in", async () => {
    const session = await started();
    const id = idOf(session);
    const other = await buyer(kit);
    const missing = codeOf(await read("aig_nowhere"));
    expect(missing).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await read(id, other))).toEqual(missing);
    expect(codeOf(await send(`/${id}/messages`, { text: rice }, 1, randomUUID(), other))).toEqual(missing);
    expect(codeOf(await send(`/${id}/answers`, { kind: "confirm" }, 1, randomUUID(), other))).toEqual(missing);
    expect(codeOf(await send(`/${id}/discard`, {}, null, randomUUID(), other))).toEqual(missing);
    expect((await call(kit, "GET", `${PATH}/${id}`, undefined)).statusCode).toBe(401);
    expect((await call(kit, "POST", PATH, undefined, { payload: { zone_ids: [shop.zoneId] } })).statusCode).toBe(401);
    // Another feature's session of their own, on this one's routes, and this one's there (T66).
    const request = await call(kit, "POST", "/v1/intent-guidance", me.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(request.statusCode).toBe(201);
    expect(codeOf(await read(idOf(request.json<Json>())))).toEqual(missing);
    expect(codeOf(await call(kit, "GET", `/v1/intent-guidance/${id}`, me.access))).toEqual(missing);
  });

  it("refuses a zone that isn't open, and keeps nothing", async () => {
    const closed = (await places.zone(counter.cityId(), false, `Zone ${word("z")}`)).id;
    for (const zones of [[closed], [shop.zoneId, closed], ["zon_nowhere"]]) {
      expect(codeOf(await send("", { zone_ids: zones }, null))).toEqual([422, "ZONE_NOT_ACTIVE", "zone_ids"]);
    }
    const [kept] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_session s WHERE s.user_id = ${me.id}`;
    expect(kept?.n).toBe(0);
  });

  it("counts its sessions with the account's others: 20 in ten minutes", async () => {
    for (let i = 0; i < 20; i += 1) await started();
    expect(codeOf(await send("", { zone_ids: [shop.zoneId] }, null))).toEqual([429, "RATE_LIMITED"]);
    const request = await call(kit, "POST", "/v1/intent-guidance", me.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(codeOf(request)).toEqual([429, "RATE_LIMITED"]);
  });

  it("takes one message at a time, and replays an answered one without a second call", async () => {
    const session = await started();
    let release = () => {};
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    kit.language.script({ wait });
    const key = randomUUID();
    const calls = kit.language.received.length;
    const first = send(`/${idOf(session)}/messages`, { text: rice }, 1, key);
    for (let tries = 0; tries < 500 && kit.language.received.length === calls; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect((await read(idOf(session))).json<Json>()["status"]).toBe("understanding");
    expect(codeOf(await send(`/${idOf(session)}/messages`, { text: savor }, 1))).toEqual([429, "RATE_LIMITED"]);
    release();
    const answered = await first;
    expect(answered.statusCode).toBe(201);
    const after = kit.language.received.length;
    expect((await send(`/${idOf(session)}/messages`, { text: rice }, 1, key)).body).toBe(answered.body);
    expect(kit.language.received).toHaveLength(after);
  });

  it("answers a retry with the prices of now, and keeps neither the words nor a price in its receipts (T2, T54, T68)", async () => {
    shop.owner = await counter.again(shop.owner);
    await daily.confirm(shop, packs["savor25broken"] ?? "", 17_700);
    const [start, sent, tapped, ended] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const zones = { zone_ids: [shop.zoneId] };
    const id = idOf(made(await send("", zones, null, start)));
    const words = { text: `${rice} ${savor} brisé` };
    expect(found(made(await send(`/${id}/messages`, words, 1, sent)))).toEqual([["savor25broken", 17_700]]);
    const size25 = { kind: "size", size: { value: 25, unit: "kg" } };
    made(await send(`/${id}/answers`, size25, 2, tapped));
    await daily.confirm(shop, packs["savor25broken"] ?? "", 17_200);
    const calls = kit.language.received.length;
    for (const again of [
      await send(`/${id}/messages`, words, 1, sent),
      await send(`/${id}/answers`, size25, 2, tapped),
      await send("", zones, null, start),
    ]) {
      const now = made(again);
      expect([now["version"], found(now)]).toEqual([3, [["savor25broken", 17_200]]]);
    }
    expect(kit.language.received).toHaveLength(calls);
    made(await send(`/${id}/discard`, {}, null, ended));
    const receipts = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record WHERE caller_id = ${me.id} AND idempotency_key = ANY (${[start, sent, tapped, ended]}::uuid[])`;
    expect(receipts.map(({ answer }) => JSON.parse(answer) as Json)).toEqual([{ id }, { id }, { id }, { id }]);
    // Ended, it answers a retry without the words either.
    expect(filters(made(await send(`/${id}/messages`, words, 1, sent)))["name"]).toBeUndefined();
  });

  it("forgets the buyer's words when it ends: discarded, failed, or expired by the purge (T68)", async () => {
    const [discarded, failed, expired] = [
      await say(await started(), rice),
      await say(await started(), rice),
      await say(await started(), rice),
    ];
    // Its filters, and the answers the model gave of it, which a repeated sentence would be read from.
    const named = async (session: Json) => {
      const answers = await kit.sql`SELECT 1 FROM app.ai_cache WHERE session_id = ${idOf(session)}`;
      const name = Object.hasOwn((await rowsOf(idOf(session)))?.terms ?? {}, "name");
      expect(answers.length > 0, "the answers go with the name").toBe(name);
      return name;
    };
    expect(await named(discarded)).toBe(true);
    made(await send(`/${idOf(discarded)}/discard`, {}, null));
    const month = monthOf(kit.clock.peek().epochMicroseconds);
    const at = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    await kit.sql`
      INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, crossed_50_at, crossed_80_at,
                                       crossed_100_at, created_at, changed_at)
      VALUES (${month}, ${MONTHLY_LIMIT_USD_MICROS}, ${MONTHLY_LIMIT_USD_MICROS}, ${at}, ${at}, ${at}, ${at}, ${at})
      ON CONFLICT (month) DO UPDATE SET crossed_50_at = ${at}, crossed_80_at = ${at}, crossed_100_at = ${at}`;
    try {
      // The month's inference spent (T69): no words, no new search, taps as before.
      const calls = kit.language.received.length;
      expect(codeOf(await send(`/${idOf(failed)}/messages`, { text: rice }, 2))).toEqual([409, "AI_UNAVAILABLE"]);
      expect(codeOf(await send("", { zone_ids: [shop.zoneId] }, null))).toEqual([409, "AI_UNAVAILABLE"]);
      expect((await tap(expired, { kind: "brand", brand: savor }))["voice_available"]).toBe(false);
      expect(kit.language.received).toHaveLength(calls);
    } finally {
      await kit.sql.begin(async (tx) => {
        await tx`ALTER TABLE app.ai_budget_month DISABLE TRIGGER ai_budget_month_kept`;
        await tx`DELETE FROM app.ai_budget_month WHERE month = ${month}`;
        await tx`ALTER TABLE app.ai_budget_month ENABLE TRIGGER ai_budget_month_kept`;
      });
    }
    expect((await rowsOf(idOf(failed)))?.status).toBe("failed");
    expect([await named(discarded), await named(failed), await named(expired)]).toEqual([false, false, true]);
  });

  it("keeps no answer of a search closed while the model reads its words (T68)", async () => {
    const session = await started();
    let release = () => {};
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    kit.language.script({ wait });
    const calls = kit.language.received.length;
    const sent = send(`/${idOf(session)}/messages`, { text: `du ${rice}` }, 1);
    for (let tries = 0; tries < 500 && kit.language.received.length === calls; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(made(await send(`/${idOf(session)}/discard`, {}, null))["status"]).toBe("discarded");
    release();
    expect((await sent).statusCode).toBe(409);
    expect(await kit.sql`SELECT 1 FROM app.ai_cache WHERE session_id = ${idOf(session)}`).toHaveLength(0);
    expect((await rowsOf(idOf(session)))?.terms).not.toHaveProperty("name");
  });

  it("ends by its buyer's discard, which nothing follows, and never completes", async () => {
    const session = await say(await started(), rice);
    const ended = made(await send(`/${idOf(session)}/discard`, {}, null));
    expect(ended["status"]).toBe("discarded");
    expect(codeOf(await send(`/${idOf(session)}/messages`, { text: rice }, 3))).toEqual([409, "STATE_CONFLICT"]);
    expect(codeOf(await send(`/${idOf(session)}/answers`, { kind: "confirm" }, 3))).toEqual([409, "STATE_CONFLICT"]);
    expect(made(await send(`/${idOf(session)}/discard`, {}, null))["version"]).toBe(3);
  });
});

// Last: a day passes, and every other session here ends with it.
describe("a price's 24 hours (T1, T2)", () => {
  it("are read at each answer: one that ended leaves, and the search ends with it", async () => {
    const late = await daily.shop([packs["savor5"] ?? ""]);
    await daily.confirm(late, packs["savor5"] ?? "", 4_100);
    let session = await say(await started([late.zoneId]), `${rice} ${savor} 5 kg`);
    expect(found(session)).toEqual([["savor5", 4_100]]);
    kit.clock.advance(23 * HOUR_MS);
    me = { ...me, access: (await kit.signIn(me.phone, kit.installation())).access };
    const still = await read(idOf(session));
    expect(found(still.json<Json>())).toEqual([["savor5", 4_100]]);
    kit.clock.advance(HOUR_MS - 60_000);
    me = { ...me, access: (await kit.signIn(me.phone, kit.installation())).access };
    kit.clock.advance(60_000);
    // The price's 24 hours are over, and so are the session's: it reads expired, with no price.
    session = (await read(idOf(session))).json<Json>();
    expect(session["status"]).toBe("expired");
    expect(found(session)).toEqual([["savor5", undefined]]);
    // Nor the words, which the hourly purge hasn't reached yet: read, retried or closed.
    expect(filters(session)["name"]).toBeUndefined();
    expect(filters(made(await send(`/${idOf(session)}/discard`, {}, null)))["name"]).toBeUndefined();
    // Nothing more is taken, and the purge's run forgets the words (T68).
    for (const [path, body] of [
      ["messages", { text: rice }],
      ["answers", { kind: "confirm" }],
    ] as const) {
      expect(codeOf(await send(`/${idOf(session)}/${path}`, body, 2)), path).toEqual([409, "SESSION_EXPIRED"]);
    }
    expect((await rowsOf(idOf(session)))?.terms).toHaveProperty("name");
    await kit.sql`DELETE FROM app.job WHERE kind = 'ai.purge'`;
    await ensureAiPurge(kit);
    const [job] = await kit.sql<{ id: string; claims: number }[]>`
      UPDATE app.job SET state = 'running', claims = claims + 1, lease_until = now() + interval '1 minute'
      WHERE kind = 'ai.purge' RETURNING id, claims`;
    const claimed = { kind: "ai.purge", subjectId: PURGE_SUBJECT, attempt: 1, crashes: 0 } as const;
    await purgeAi(
      { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() },
      { ...claimed, id: job?.id ?? "", claim: job?.claims ?? 0 },
    );
    const row = await rowsOf(idOf(session));
    expect(row?.status).toBe("expired");
    expect(row?.terms).not.toHaveProperty("name");
  });

  it("end a price while the search stays open: the next answer leaves it out", async () => {
    const late = await daily.shop([packs["savor5"] ?? ""]);
    await daily.confirm(late, packs["savor5"] ?? "", 4_200);
    kit.clock.advance(2 * HOUR_MS);
    me = await buyer(kit);
    let session = await say(await started([late.zoneId]), `${rice} ${savor} 5 kg`);
    expect(found(session)).toEqual([["savor5", 4_200]]);
    kit.clock.advance(22 * HOUR_MS);
    me = { ...me, access: (await kit.signIn(me.phone, kit.installation())).access };
    session = (await read(idOf(session))).json<Json>();
    expect(session["status"]).toBe("ready_for_review");
    expect(found(session)).toEqual([["savor5", undefined]]);
    expect(found(await tap(session, { kind: "confirm" }))).toEqual([["savor5", undefined]]);
  });
});
