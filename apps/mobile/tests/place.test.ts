// Which of a business's shops a page is about (src/pro/place.ts; T20): its zone, and its own name when another of the
// business's shops is in that zone too.
import type { OwnProposal } from "../src/api/proposals.ts";
import type { ProBody } from "../src/api/shapes.ts";
import { tp } from "../src/copy/index.ts";
import type { ProContextState } from "../src/pro/context.tsx";
import { isTaken, shopPlace, standingShops, type Shop } from "../src/pro/place.ts";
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
  const one = shop("b-1", "Awadi");
  const two = shop("b-2", "Awa Marché");
  const all = pro([one, two], [], "Awa");
  expect(shopPlace(one, all)).toBe("Awadi");
  expect(shopPlace(two, all)).toBe("Marché");
});

test("a name is taken by another shop of the business in the same zone, however it's typed", () => {
  const shops = [shop("b-1", "Maison Awa"), shop("b-2", "Maison Awa", PISSY), shop("b-3", "Marché", GOUNGHIN, "m-2")];
  const here = { merchantId: "m-1", zoneId: GOUNGHIN.id };
  expect(isTaken(" maison AWA ", here, shops)).toBe(true);
  expect(isTaken("Maison Awa · Marché", here, shops)).toBe(false);
  // Its own name kept, another zone, another business.
  expect(isTaken("Maison Awa", { ...here, id: "b-1" }, shops)).toBe(false);
  expect(isTaken("Maison Awa", { ...here, zoneId: "z-3" }, shops)).toBe(false);
  expect(isTaken("Marché", here, shops)).toBe(false);
});
