// Which of a business's shops a page is about (src/pro/place.ts; T20): its zone, and its own name when another of the
// business's shops is in that zone too.
import type { OwnProposal } from "../src/api/proposals.ts";
import type { ProBody } from "../src/api/shapes.ts";
import { tp } from "../src/copy/index.ts";
import type { ProContextState } from "../src/pro/context.tsx";
import { isTaken, shopIn, shopPlace, standingShops, type Shop } from "../src/pro/place.ts";
import { proposalPlace } from "../src/pro/proposalWords.ts";

const zone = (id: string, name: string) => ({ id, name });
const GOUNGHIN = zone("z-1", "Gounghin");
const PISSY = zone("z-2", "Pissy");
const shop = (id: string, name: string, at = GOUNGHIN, merchant = "m-1"): Shop => ({
  id,
  merchant_id: merchant,
  name,
  zone: at,
});

/** What this person knows of: where they work, and where they're invited. */
const pro = (branches: Shop[], invitations: Shop[] = [], business = "Maison Awa"): ProBody =>
  ({
    merchants: [{ id: "m-1", business_name: business }],
    branches: branches.map((branch) => ({ branch, roles: [], capabilities: [] })),
    invitations: invitations.map((branch) => ({ branch, merchant: { id: branch.merchant_id, business_name: "Wend" } })),
  }) as unknown as ProBody;

test("one shop in its zone is its zone, whatever its own name", () => {
  const one = shop("b-1", "Maison Awa · Marché");
  expect(shopPlace(one, pro([one]))).toBe("Gounghin");
  expect(shopPlace(one, pro([one, shop("b-2", "Maison Awa", PISSY)]))).toBe("Gounghin");
  // Another business's shop in the zone changes nothing, nor does Espace Pro not read yet.
  expect(shopPlace(one, pro([one, shop("b-3", "Chez Karim", GOUNGHIN, "m-2")]))).toBe("Gounghin");
  expect(shopPlace(one, null)).toBe("Gounghin");
});

test("two shops of a business in one zone read by their own names, without the business's in front of it", () => {
  const first = shop("b-1", "Maison Awa");
  const market = shop("b-2", "Maison Awa · Marché");
  const road = shop("b-3", "maison awa (Rue 13.12)");
  const other = shop("b-4", "Le Dépôt");
  const all = pro([first, market, road, other]);
  expect([first, market, road, other].map((one) => shopPlace(one, all))).toEqual([
    "Gounghin",
    "Marché",
    "(Rue 13.12)",
    "Le Dépôt",
  ]);
});

test("in a sentence, after « à » or « pour », the zone comes first and the shop's own name beside it", () => {
  const market = shop("b-2", "Maison Awa · Marché");
  const road = shop("b-3", "Maison Awa (Rue 13.12)");
  const all = pro([shop("b-1", "Maison Awa"), market, road, shop("b-4", "Maison Awa", PISSY)]);
  expect(all.branches.map((one) => shopIn(one.branch, all))).toEqual([
    "Gounghin",
    "Gounghin (Marché)",
    "Gounghin (Rue 13.12)",
    "Pissy",
  ]);
});

test("a shop this person is only invited to counts too", () => {
  const mine = shop("b-1", "Maison Awa · Marché");
  const invited = shop("b-2", "Maison Awa · Route de Pô");
  expect(shopPlace(invited, pro([mine], [invited]))).toBe("Route de Pô");
  expect(shopPlace(mine, pro([mine], [invited]))).toBe("Marché");
});

test("two shops one is only invited to read apart as well, without their business's name", () => {
  const one = shop("b-1", "Wend Marché", PISSY, "m-9");
  const two = shop("b-2", "Wend Gare", PISSY, "m-9");
  const known = pro([], [one, two]);
  expect([one, two].map((each) => shopPlace(each, known))).toEqual(["Marché", "Gare"]);
});

test("a product proposed names its shop the same way", () => {
  const market = shop("b-2", "Maison Awa · Marché");
  const context = { pro: pro([shop("b-1", "Maison Awa"), market]) } as unknown as ProContextState;
  expect(proposalPlace(context, { branch: market } as unknown as OwnProposal)).toBe(
    tp("scope", { business: "Maison Awa", branch: "Marché" }),
  );
});

test("the names taken are those of the shops that stand: one refused may be added again as it was (FQ146)", () => {
  const mine = shop("b-1", "Maison Awa");
  const refused = shop("b-2", "Maison Awa · Marché");
  const invited = shop("b-3", "Maison Awa · Route de Pô");
  const known = pro([mine, refused], [invited]);
  known.branches = known.branches.map((one) => (one.branch === refused ? { ...one, check_state: "rejected" } : one));
  expect(standingShops(known)).toEqual([mine, invited]);
  expect(standingShops(null)).toEqual([]);
  expect(standingShops(undefined)).toEqual([]);
});

test("the business's name is left out as whole words only", () => {
  const label = (name: string, business: string) => {
    const one = shop("b-1", name);
    return shopPlace(one, pro([one, shop("b-2", "Le Dépôt")], [], business));
  };
  expect(label("Awadi", "Awa")).toBe("Awadi");
  expect(label("Awa Marché", "Awa")).toBe("Marché");
  expect(label("Maison Awa & Fils", "Maison Awa")).toBe("Maison Awa & Fils");
  expect(label("Maison Awa / Marché", "Maison Awa")).toBe("Marché");
  expect(label("Maison Awa, Rue 12", "Maison Awa")).toBe("Rue 12");
  expect(label("Maison Awa - ", "Maison Awa")).toBe("Gounghin");
  expect(label("Marché", "")).toBe("Marché");
});

test("two shops named alike before it was refused read by their whole names, when those differ", () => {
  const first = shop("b-1", "Maison Awa");
  const zoned = shop("b-2", "Maison Awa · Gounghin");
  const all = pro([first, zoned]);
  expect([first, zoned].map((one) => shopPlace(one, all))).toEqual(["Maison Awa", "Maison Awa · Gounghin"]);
  const market = shop("b-3", "Marché");
  const same = shop("b-4", "Maison Awa ·  marché");
  const both = pro([market, same]);
  expect([market, same].map((one) => shopPlace(one, both))).toEqual(["Marché", "Maison Awa · marché"]);
  // The very same name twice: nothing on them tells them apart.
  const twin = shop("b-5", "MAISON AWA");
  expect([first, twin].map((one) => shopPlace(one, pro([first, twin])))).toEqual(["Gounghin", "Gounghin"]);
});

test("a name is taken when a page would show it as it shows another shop of the business in the zone", () => {
  const shops = [shop("b-1", "Maison Awa"), shop("b-2", "Maison Awa", PISSY), shop("b-3", "Marché", GOUNGHIN, "m-2")];
  const here = { merchantId: "m-1", zone: GOUNGHIN, business: "Maison Awa" };
  expect(isTaken(" maison AWA ", here, shops)).toBe(true);
  // Shown « Gounghin », as the first one is.
  expect(isTaken("Maison Awa · Gounghin", here, shops)).toBe(true);
  expect(isTaken("gounghin", here, shops)).toBe(true);
  expect(isTaken("Maison Awa · Marché", here, shops)).toBe(false);
  expect(isTaken("Marché", here, [shop("b-4", "Maison Awa · Marché")])).toBe(true);
  // An accent written in two parts is the same letter.
  expect(isTaken("Marche\u0301", here, [shop("b-4", "Marché")])).toBe(true);
  // Its own name kept, another zone, another business.
  expect(isTaken("Maison Awa", { ...here, id: "b-1" }, shops)).toBe(false);
  expect(isTaken("Maison Awa", { ...here, zone: zone("z-3", "Tampouy") }, shops)).toBe(false);
  expect(isTaken("Marché", here, shops)).toBe(false);
});
