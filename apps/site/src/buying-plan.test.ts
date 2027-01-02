// W04's model (src/buying-plan.ts): what a Plan d'achat's public page shows, picked field by field from
// `getBuyingPlan`'s and `listBuyingPlanProposals`' answers (T9, T12), and refused when it breaks the contract or
// contradicts itself.
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it } from "vitest";

import {
  offersWords,
  peopleWords,
  pickedBuyingPlan,
  pickedOffers,
  sharing,
  stillOpen,
  untilWords,
  zoneWords,
  type BuyingPlan,
  type Offers,
} from "./buying-plan.ts";

/** Where the contract's examples keep their photographs. */
const STORAGE = "https://storage.example.invalid/object/";
type Body = Record<string, unknown>;
type Examples = Readonly<Record<string, { readonly value: Body }>>;
const PLANS: Examples =
  openapi.paths["/v1/buying-plans/{buying_plan_id}"].get.responses["200"].content["application/json"].examples;
const OFFERS: Examples =
  openapi.paths["/v1/buying-plans/{buying_plan_id}/proposals"].get.responses["200"].content["application/json"]
    .examples;

const answer = (name = "open", more: Body = {}): Body => ({ ...PLANS[name]?.value, ...more });
const pick = (body: unknown) => pickedBuyingPlan(body, STORAGE);
function plan(name = "open", more: Body = {}): BuyingPlan {
  const picked = pick(answer(name, more));
  if (picked === null) throw new Error(`${name} was refused`);
  return picked;
}
const without = (key: string, body: Body): Body =>
  Object.fromEntries(Object.entries(body).filter(([one]) => one !== key));
const plain = (text: string) => text.replace(/\s/gu, " ");

const proposals = (more: Body = {}): Body => ({ ...OFFERS["three"]?.value, ...more });
const items = proposals()["items"] as Body[];
const first = items[0] ?? {};
function offers(more: Body = {}): Offers {
  const picked = pickedOffers(proposals(more), STORAGE);
  if (picked === null) throw new Error("the offers were refused");
  return picked;
}

describe("pickedBuyingPlan", () => {
  it("keeps the fields the page shows, and no other", () => {
    expect(
      plan("open", {
        images: [],
        product: without("image", answer()["product"] as Body),
        members: [{ name: "Debby", zones: ["Pissy"] }],
        interested_by_zone: [{ zone: "Pissy", interested: 32 }],
        reports: 1,
      }),
    ).toEqual({
      serverTime: "2026-12-03T10:00:00Z",
      title: "Smart TV 43 pouces",
      brand: null,
      pack: null,
      details: ["Wi-Fi"],
      photos: [],
      condition: "new",
      desiredXof: 110_000,
      creator: "Ben",
      interested: 46,
      offers: 3,
      open: true,
      joinable: true,
      endsAt: "2026-12-31T09:20:00Z",
      zones: ["Gounghin", "Pissy", "Patte d’Oie", "Ouaga 2000"],
    });
    expect(plan().photos).toHaveLength(1);
  });

  it("reads every one of the contract's examples", () => {
    const read = Object.fromEntries(
      Object.keys(PLANS).map((name) => {
        const { open, joinable, creator, condition, pack } = plan(name);
        return [name, { open, joinable, creator, condition, pack: pack === null ? null : plain(pack) }];
      }),
    );
    expect(read).toEqual({
      open: { open: true, joinable: true, creator: "Ben", condition: "new", pack: null },
      no_offer_yet: { open: true, joinable: true, creator: "Debby", condition: "either", pack: null },
      closed: { open: false, joinable: false, creator: "Ben", condition: "new", pack: null },
      ended_long_ago: { open: false, joinable: false, creator: null, condition: "new", pack: null },
      takes_nobody: { open: true, joinable: false, creator: "Debby", condition: "either", pack: null },
    });
  });

  it("says each detail in words, and none that the title has already said", () => {
    const number = {
      type: "number",
      key: "ecran",
      label: "Écran",
      value: 43,
      comparison: "equal",
      display: "43 pouces",
    };
    const yes = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui" };
    const choice = { type: "choice", key: "definition", label: "Résolution", value: "full_hd", display: "Full HD" };
    const said = (...details: Body[]) => plan("open", { details }).details.map(plain);
    expect(said(number, yes, choice)).toEqual(["Wi-Fi", "Full HD"]);
    // Larger ones will do: the title doesn't say that.
    expect(
      said(
        { ...number, comparison: "at_least" },
        { ...number, comparison: "at_most", value: 50, display: "50 pouces" },
      ),
    ).toEqual(["au moins 43 pouces", "au plus 50 pouces"]);
    // « 3 pouces » isn't in « 43 pouces ».
    expect(said({ ...number, value: 3, display: "3 pouces" }, { ...yes, value: false, display: "Non" })).toEqual([
      "3 pouces",
      "Wi-Fi : Non",
    ]);
    expect(said({ ...number, label: "Ports HDMI", value: 2, display: "2", comparison: "at_least" })).toEqual([
      "Ports HDMI au moins 2",
    ]);
    // « 43″ » says it too, and a brand its title leaves out is said.
    const product = { ...(answer()["product"] as Body), brand: "Écranor" };
    const named = (title: string) => plan("open", { product: { ...product, title }, details: [number, yes] });
    expect(named("Téléviseur Écranor 43″")).toMatchObject({ brand: null, details: ["Wi-Fi"] });
    expect(named("Téléviseur 43EX1")).toMatchObject({ brand: "Écranor", details: ["43 pouces", "Wi-Fi"] });
    expect(pick(answer("open", { details: [{ ...number, comparison: "near" }] }))).toBeNull();
    expect(pick(answer("open", { details: [{ type: "color", label: "Couleur", display: "Bleu" }] }))).toBeNull();
  });

  it("refuses an answer that breaks the contract or contradicts itself", () => {
    for (const key of [
      "product",
      "details",
      "condition",
      "desired_xof",
      "interested",
      "proposals",
      "state",
      "takes_members",
      "ends_at",
      "zones",
      "server_time",
    ])
      expect(pick(without(key, answer())), key).toBeNull();
    for (const [why, more] of [
      ["removed, which the public never reads", { state: "removed" }],
      ["closed, and one can join", { state: "closed", ended_at: "2026-12-03T09:00:00Z" }],
      ["closed, without saying when", { state: "closed", takes_members: false }],
      ["closed later than now", { state: "closed", takes_members: false, ended_at: "2026-12-03T11:00:00Z" }],
      ["open, and ended", { ended_at: "2026-12-03T09:00:00Z" }],
      ["open after its last moment", { ends_at: "2026-12-03T10:00:00Z" }],
      ["one can join, and nowhere", { zones: [] }],
      ["a price that isn't whole", { desired_xof: 110_000.5 }],
      ["a count below nothing", { interested: -1 }],
      ["a zone without a name", { zones: [{ id: "z1" }] }],
    ] as const)
      expect(pick(answer("open", more)), why).toBeNull();
    for (const broken of [null, [], "plan"]) expect(pick(broken)).toBeNull();
  });

  it("shows no photograph from elsewhere than the public copies (T71)", () => {
    const [image] = answer()["images"] as Body[];
    const elsewhere = { ...image, sizes: [{ width: 640, url: "https://elsewhere.example/tv.webp" }] };
    expect(plan("open", { images: [elsewhere, image] }).photos).toHaveLength(1);
    expect(plan("open", { images: [elsewhere] }).photos).toEqual([]);
  });
});

describe("the page's counts and its date", () => {
  it("say one as one, and a thousand with its space", () => {
    expect([1, 46, 1_284].map(peopleWords)).toEqual([
      "1 acheteur intéressé",
      "46 acheteurs intéressés",
      "1\u202F284 acheteurs intéressés",
    ]);
    expect([1, 3].map(offersWords)).toEqual(["1 proposition de boutique", "3 propositions de boutiques"]);
  });

  it("say the last day, and its hour once it has come (T4)", () => {
    const until = (serverTime: string) => plain(untilWords({ serverTime, endsAt: "2026-12-31T09:20:00Z" }));
    expect(until("2026-12-30T23:59:59Z")).toBe("Jusqu’au 31 décembre");
    expect(until("2026-12-31T00:00:00Z")).toBe("Jusqu’au 31 décembre à 09:20");
  });
});

describe("zoneWords", () => {
  it("names up to four, then three and how many others (ADR-113)", () => {
    const names = ["Gounghin", "Pissy", "Patte d’Oie", "Ouaga 2000", "Tampouy", "Cissin"];
    expect([0, 1, 2, 3, 4, 5, 6].map((count) => zoneWords(names.slice(0, count)))).toEqual([
      "",
      "Gounghin",
      "Gounghin et Pissy",
      "Gounghin, Pissy et Patte d’Oie",
      "Gounghin, Pissy, Patte d’Oie et Ouaga 2000",
      "Gounghin, Pissy, Patte d’Oie et 2 autres zones",
      "Gounghin, Pissy, Patte d’Oie et 3 autres zones",
    ]);
  });
});

describe("pickedOffers", () => {
  it("keeps the shops' order, their name and zone, and the plan as its own line says it (T73)", () => {
    const { total, more, items: read } = offers();
    expect([total, more]).toEqual([3, false]);
    expect(
      read.map(({ shop, plan: { title, price, confirmed, places } }) => [
        shop.name,
        shop.zone,
        title,
        price.xof,
        confirmed,
        places,
      ]),
    ).toEqual([
      ["Maison Awa", "Gounghin", "Écranor 43EX1 · 43 pouces", 110_000, 8, 15],
      ["Wend Électronique", "Pissy", "Télésahel 43TS · 43 pouces", 118_000, 5, 12],
      ["Boutique Issa", "Ouaga 2000", "Écranor 43EX1 · 43 pouces", 105_000, 6, 20],
    ]);
  });

  it("says that there are more than it holds", () => {
    expect(offers({ total: 104, next_cursor: "abc" })).toMatchObject({ total: 104, more: true });
  });

  it("refuses a list that breaks the contract or contradicts itself, even in one offer", () => {
    for (const [why, more] of [
      ["more offers than there are", { total: 2 }],
      ["fewer, without a next page", { total: 4 }],
      ["a next page after an empty one", { items: [], total: 4, next_cursor: "abc" }],
      ["an offer without its shop", { items: [without("shop", first)], total: 1 }],
      ["an offer that has closed", { items: [{ ...first, closes_at: "2026-12-03T10:00:00Z" }], total: 1 }],
      ["an offer without its price", { items: [without("provisional_xof", first)], total: 1 }],
    ] as const)
      expect(pickedOffers(proposals(more), STORAGE), why).toBeNull();
    for (const key of ["items", "total", "server_time"])
      expect(pickedOffers(without(key, proposals()), STORAGE), key).toBeNull();
  });
});

describe("stillOpen", () => {
  const taking = (...taken: readonly ("yes" | "full" | "stopped" | "later")[]) =>
    offers({
      items: taken.map((one) => ({
        ...first,
        full_for_now: one === "full",
        suspended: one === "stopped",
        ...(one === "later" ? { state: "scheduled", opens_at: "2026-12-04T08:00:00Z" } : {}),
      })),
      total: taken.length,
    });

  it("counts the offers that still take buyers, and says « les » only of all of them", () => {
    expect(stillOpen(taking("yes", "yes"))).toBe("Les offres des boutiques restent ouvertes.");
    expect(stillOpen(taking("yes", "yes", "full"))).toBe("Des offres de boutiques restent ouvertes.");
    expect(stillOpen(taking("yes", "stopped", "later"))).toBe("Une offre de boutique reste ouverte.");
    expect(stillOpen(taking("yes"))).toBe("Une offre de boutique reste ouverte.");
    for (const none of [taking(), taking("full", "stopped", "later")]) expect(stillOpen(none)).toBeNull();
    // What the page doesn't hold, it says nothing of.
    expect(stillOpen({ ...taking("yes", "yes"), total: 9, more: true })).toBe(
      "Des offres de boutiques restent ouvertes.",
    );
    expect(stillOpen({ ...taking("yes", "full"), total: 9, more: true })).toBeNull();
  });

  it("lets a plan be shared while one can join it, or an offer of it", () => {
    expect(sharing(plan(), null)).toBe(true);
    expect(sharing(plan("takes_nobody"), taking())).toBe(false);
    expect(sharing(plan("closed"), taking("yes"))).toBe(true);
    for (const rest of [null, taking(), taking("full")]) expect(sharing(plan("closed"), rest)).toBe(false);
  });
});
