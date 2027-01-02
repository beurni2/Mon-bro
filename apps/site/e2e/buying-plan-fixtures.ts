// The API's answers W04's smoke tests read, served by the test double e2e/fake-api.ts by the plan's id: the contract's
// own examples of `getBuyingPlan` and `listBuyingPlanProposals`, which its tests check, and what they leave out, made
// from them. Any other id answers NOT_FOUND, as an unknown id and a removed plan do (T7). e2e/buying-plan.spec.ts's
// first test checks each against the contract. SENTINEL sits in every field the page must never show.
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };

import { error, SENTINEL, SHAPES, STORAGE, UNSAID_XOF, type Answer } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
type Examples = Readonly<Record<string, { readonly value: Body }>>;
const PATH = "/v1/buying-plans/{buying_plan_id}";
const PLANS: Examples = openapi.paths[PATH].get.responses["200"].content["application/json"].examples;
const PAGES: Examples = openapi.paths[`${PATH}/proposals`].get.responses["200"].content["application/json"].examples;

/** What the two operations answer for one plan. */
export interface BuyingPlanFixture {
  readonly plan: Answer;
  readonly offers: Answer;
}

/** A budget, in a figure no page says. */
const BUDGET_XOF = 97_531;
export const UNSAID = [SENTINEL, String(UNSAID_XOF), String(BUDGET_XOF)];

function example(all: Examples, name: string): Body {
  const body = all[name]?.value;
  if (body === undefined) throw new Error(`The contract has no example ${name}`);
  return body;
}
const object = (value: unknown) => value as Body;
const list = (value: unknown) => value as readonly Body[];

/** What nobody may read on the page: the ids, and what a later contract could add of those who joined, of the reports
 * or of a buyer's own request (T9, T12, T13). */
function plan(name: string, more: Body = {}): Answer {
  const body: Body = { ...example(PLANS, name), ...more };
  return {
    status: 200,
    body: {
      ...body,
      id: SENTINEL,
      product: { ...object(body["product"]), entry_id: SENTINEL },
      zones: list(body["zones"]).map((zone) => ({ ...zone, id: SENTINEL, interested: SENTINEL })),
      members: [{ name: SENTINEL, phone: SENTINEL, zones: [SENTINEL] }],
      interested_by_zone: [{ zone: { id: SENTINEL, name: SENTINEL }, interested: 32 }],
      reports: [{ reason: SENTINEL, reporter: SENTINEL }],
      creator: { id: SENTINEL, phone: SENTINEL },
      request: { budget_xof: BUDGET_XOF, note: SENTINEL },
    },
  };
}

const three = list(example(PAGES, "three")["items"]);
const serverTime = example(PAGES, "three")["server_time"];

/** The offers, as they stand, or `more` of each one changed. */
function offers(items: readonly Body[], page: Body = {}): Answer {
  return {
    status: 200,
    body: {
      items: items.map((item) => {
        const product = object(item["product"]);
        const shop = object(item["shop"]);
        return {
          ...item,
          product: { ...product, variant: { ...object(product["variant"]), id: SENTINEL } },
          shop: { ...shop, public_id: SENTINEL, zone: { ...object(shop["zone"]), id: SENTINEL } },
          being_paid: SENTINEL,
          buyers: [{ name: SENTINEL }],
          starting_xof: UNSAID_XOF,
        };
      }),
      total: items.length,
      server_time: serverTime,
      ...page,
    },
  };
}
const none = offers([]);
const full = { full_for_now: true, confirmed: 15, places: 15 };
const [awa = {}, wend = {}, issa = {}] = three;
/** The same offer under another id, as another shop's. */
const again = (item: Body, id: string, name: string): Body => ({
  ...item,
  id,
  shop: { ...object(item["shop"]), name },
});

const zones = (...names: readonly string[]) => names.map((name) => ({ id: name, name }));
const ended: Body = { state: "closed", takes_members: false, ended_at: "2026-12-03T09:00:00Z" };

const photo = (name: "face" | "dos" | "grille", kind: "exact" | "representative" = "exact") => ({
  id: SENTINEL,
  kind,
  alt_text: `Téléviseur, ${name}`,
  ...SHAPES[name],
  sizes: [160, 320, 640, 1200].map((width) => ({
    width,
    url: `${STORAGE}public/catalog/${name}/${String(width)}.webp`,
  })),
});

const television = object(example(PLANS, "open")["product"]);

export const BUYING_PLANS: Readonly<Record<string, BuyingPlanFixture>> = {
  ...Object.fromEntries(Object.keys(PLANS).map((name) => [name, { plan: plan(name), offers: none }])),
  // The television's, with its three offers.
  open: { plan: plan("open"), offers: offers(three) },
  // On its first day: its creator alone, in one zone.
  one_person: { plan: plan("open", { interested: 1, proposals: 0, zones: zones("Gounghin") }), offers: none },
  one_offer: { plan: plan("open", { proposals: 1 }), offers: offers([awa]) },
  many_offers: {
    plan: plan("open", { proposals: 5 }),
    offers: offers([...three, again(wend, "pl_quatre", "Faso Électro"), again(issa, "pl_cinq", "Chez Salif")]),
  },
  // More than one page of them.
  more_offers: {
    plan: plan("open", { proposals: 104 }),
    offers: offers([...three, again(wend, "pl_quatre", "Faso Électro")], { total: 104, next_cursor: "suite" }),
  },
  // The same, with fewer on its first page than the page shows at once.
  more_few: {
    plan: plan("open", { proposals: 5 }),
    offers: offers([awa, wend], { total: 5, next_cursor: "suite" }),
  },
  highest_price: { plan: plan("open", { desired_xof: 1_000_000_000, proposals: 0 }), offers: none },
  // Its last day has come.
  last_day: { plan: plan("open", { server_time: "2026-12-31T08:00:00Z", proposals: 0 }), offers: none },
  // One takes real money, the others none.
  mixed_money: { plan: plan("open"), offers: offers([{ ...awa, simulated: false }, wend, issa]) },
  // Full, stopped and not open yet: on the page like the others.
  mixed_offers: {
    plan: plan("open"),
    offers: offers([
      { ...awa, ...full, provisional_xof: 105_000 },
      { ...wend, suspended: true },
      { ...issa, state: "scheduled", confirmed: 0, opens_at: "2026-12-04T08:00:00Z" },
    ]),
  },
  many_zones: {
    plan: plan("open", {
      zones: zones(
        "Gounghin",
        "Pissy",
        "Patte d’Oie",
        "Ouaga 2000",
        "Tampouy",
        "Cissin",
        "Dassasgho",
        "Karpala",
        "Tanghin",
        "Zogona",
        "Wemtenga",
        "Kossodo",
        "Saaba",
        "Larlé",
        "Kamsonghin",
      ),
    }),
    offers: offers(three),
  },
  photos: {
    plan: plan("open", {
      product: { ...television, image: photo("face") },
      images: [photo("face"), photo("dos"), photo("grille", "representative")],
    }),
    offers: offers(three),
  },
  photo: {
    plan: plan("open", { product: { ...television, image: photo("face") }, images: [photo("face")] }),
    offers: offers(three),
  },
  // An exact variant, in a pack its title doesn't state, and details of each kind.
  pack: {
    plan: plan("open", {
      product: {
        ...television,
        kind: "variant",
        title: "Riz parfumé Marque du Marché",
        pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
      },
      details: [
        { type: "choice", key: "grain", label: "Grain", display: "long", value: "long" },
        { type: "boolean", key: "brise", label: "Brisé", display: "Non", value: false },
        {
          type: "number",
          key: "brisures",
          label: "Brisures",
          display: "5 %",
          value: 5,
          comparison: "at_most",
        },
      ],
      condition: "used",
      desired_xof: 12_500,
    }),
    offers: none,
  },
  // Ended: every offer still takes buyers, one of three, none of them, or there's none.
  closed: { plan: plan("open", { ...ended }), offers: offers(three) },
  closed_some: {
    plan: plan("open", { ...ended }),
    offers: offers([{ ...awa, ...full, provisional_xof: 105_000 }, { ...wend, suspended: true }, issa]),
  },
  closed_full: {
    plan: plan("open", { ...ended, proposals: 2 }),
    offers: offers([
      { ...awa, ...full, provisional_xof: 105_000 },
      { ...wend, suspended: true },
    ]),
  },
  closed_none: { plan: plan("open", { ...ended, proposals: 0 }), offers: none },
  // For the picture: the catalog's longest title, a first name as long as one may be, in every count.
  long_names: {
    plan: plan("open", {
      product: {
        ...television,
        title:
          "Réfrigérateur-congélateur deux portes Samsung RT38 de 380 litres, classe énergétique A+, froid ventilé, couleur argent X",
        pack: { count: 12, size: { value: 1.5, unit: "l" }, container: "carton" },
      },
      details: [],
      creator_name: "Wendpanga-Abdoul-Razakou-Emmanuel-Désiré",
      condition: "either",
      desired_xof: 1_285_000,
      interested: 1_284,
      proposals: 104,
    }),
    offers: offers(three, { total: 104, next_cursor: "suite" }),
  },
  unwritable_name: { plan: plan("open", { creator_name: "متجر" }), offers: offers(three) },
  unwritable: { plan: plan("open", { product: { ...television, title: "扇" }, details: [] }), offers: none },
  // The plan alone answers.
  offers_refused: { plan: plan("open"), offers: error("RATE_LIMITED", { retry_after_seconds: 30 }) },
  offers_missing: { plan: plan("open"), offers: error("NOT_FOUND") },
  offers_wrong: { plan: plan("open"), offers: offers(three, { total: 2 }) },
  // Removed by Mon Bro: the contract's NOT_FOUND, as for an id nobody has (T7).
  removed: { plan: error("NOT_FOUND"), offers: error("NOT_FOUND") },
  // Nor the plan: an answer that contradicts itself, a state the public never reads, a refusal, a slow NOT_FOUND.
  closed_open: { plan: plan("open", { ...ended, takes_members: true }), offers: offers(three) },
  said_removed: { plan: plan("open", { ...ended, state: "removed" }), offers: offers(three) },
  refused: { plan: error("RATE_LIMITED", { retry_after_seconds: 30 }), offers: offers(three) },
  slow_missing: { plan: { ...error("NOT_FOUND"), delayMs: 4000 }, offers: error("NOT_FOUND") },
};
