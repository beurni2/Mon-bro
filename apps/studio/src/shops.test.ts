// Boutiques' rules (src/shops.ts): the list's search and choices, from an address to the API and back,
// a shop's address and its products', where a shop's boutiques are, what a page says of a branch, and
// the public page's address (studio §7.1, §7.3; T6, T13).
import { describe, expect, it } from "vitest";

import {
  accessLine,
  branchLines,
  EVERY_PRODUCT,
  EVERY_SHOP,
  isFiltered,
  placeChoices,
  placeFound,
  placeInProducts,
  placeInShops,
  productsHref,
  productsLine,
  productsPath,
  publicPage,
  shopHref,
  shopsHref,
  shopsPath,
  type ShopBranch,
  type ShopPlace,
  type ShopSummary,
  type TeamMember,
} from "./shops.ts";

const query = (href: string) => Object.fromEntries(new URL(href, "https://studio.test").searchParams);

describe("the list of shops", () => {
  it("opens on every shop, and goes from an address to its choices and back, the page last", () => {
    expect(placeInShops({})).toEqual(EVERY_SHOP);
    expect(shopsHref(EVERY_SHOP)).toBe("/boutiques");
    expect(isFiltered(EVERY_SHOP)).toBe(false);
    // The work list's own link.
    expect(placeInShops({ statut: "submitted" })).toEqual({ ...EVERY_SHOP, status: "submitted" });
    const at = placeInShops({ q: "  maison   awa ", statut: "approved", zone: "zone_pissy", curseur: "c_2" });
    expect(at).toEqual({
      q: "maison awa",
      status: "approved",
      where: { kind: "zone", id: "zone_pissy" },
      cursor: "c_2",
    });
    expect(isFiltered(at)).toBe(true);
    expect(shopsHref(at)).toBe("/boutiques?q=maison+awa&statut=approved&zone=zone_pissy&curseur=c_2");
    expect(placeInShops(query(shopsHref(at)))).toEqual(at);
    // What an address before the redesign said for every state.
    expect(placeInShops({ statut: "tous", curseur: "" })).toEqual(EVERY_SHOP);
    expect(placeInShops({ q: " ", statut: ["approved"], zone: "a b" })).toEqual(EVERY_SHOP);
  });

  it("tells a whole locality from a zone, in the address as in what the API is asked", () => {
    const at = placeInShops({ zone: "localite.loc_ouagadougou" });
    expect(at.where).toEqual({ kind: "locality", id: "loc_ouagadougou" });
    expect(shopsHref(at)).toBe("/boutiques?zone=localite.loc_ouagadougou");
    expect(shopsPath(at)).toBe("/v1/studio/shops?locality_id=loc_ouagadougou");
    expect(shopsPath(placeInShops({ zone: "zone_pissy" }))).toBe("/v1/studio/shops?zone_id=zone_pissy");
    expect(placeInShops({ zone: "localite." }).where).toBeNull();
  });

  it("asks the API with the contract's names, and never for more than 80 characters", () => {
    expect(shopsPath(EVERY_SHOP)).toBe("/v1/studio/shops");
    expect(shopsPath({ q: "awa", status: "submitted", where: null, cursor: "abc" })).toBe(
      "/v1/studio/shops?q=awa&status=submitted&cursor=abc",
    );
    expect(placeInShops({ q: `${"a".repeat(79)} ${"b".repeat(9)}` }).q).toBe("a".repeat(79));
  });

  it("offers each locality, then its zones under it", () => {
    const zone = { active: true, branch_count: 1 };
    const places = {
      items: [
        { id: "loc_1", name: "Ouagadougou", active: true, zones: [{ id: "zone_1", name: "Pissy", ...zone }] },
        { id: "loc_2", name: "Bobo-Dioulasso", active: false, zones: [] },
      ],
      version: 1,
    };
    expect(placeChoices(places as unknown as Parameters<typeof placeChoices>[0])).toEqual([
      { value: "localite.loc_1", label: "Ouagadougou, toutes les zones" },
      { value: "zone_1", label: "\u2003Pissy" },
      { value: "localite.loc_2", label: "Bobo-Dioulasso, toutes les zones" },
    ]);
  });
});

describe("where a shop's boutiques are", () => {
  const branch = (name: string, zone: string) => ({ id: name, merchant_id: "m", name, zone: { id: zone, name: zone } });
  const shop = (...branches: ReturnType<typeof branch>[]) =>
    ({ id: "mer_awa", business_name: "Awa", branches }) as unknown as ShopSummary;
  const linesAt = (at: ShopPlace, ...branches: ReturnType<typeof branch>[]) =>
    branchLines(shop(...branches), at).map((line) => line.replaceAll("\u00a0", " "));
  const lines = (...branches: ReturnType<typeof branch>[]) => linesAt(EVERY_SHOP, ...branches);

  it("is the zone alone for one boutique of the shop's name, and never one's zone for another's", () => {
    expect(lines(branch("Awa", "Pissy"))).toEqual(["Pissy"]);
    expect(lines(branch("Awa Mode", "Pissy"))).toEqual(["Awa Mode · Pissy"]);
    expect(lines(branch("Awa", "Pissy"), branch("Awa", "Gounghin"))).toEqual(["Awa · Pissy", "Awa · Gounghin"]);
    expect(lines()).toEqual(["Aucune adresse"]);
  });

  it("names four at most, and says how many more only when there are two", () => {
    const some = (n: number) => Array.from({ length: n }, (_, i) => branch(`B${String(i + 1)}`, "Z"));
    expect(lines(...some(4))).toHaveLength(4);
    expect(lines(...some(5))).toEqual(["B1 · Z", "B2 · Z", "B3 · Z", "et 2 autres"]);
  });

  it("names first the one the list was searched or filtered for, however many there are", () => {
    const branches = [...["B1", "B2", "B3", "B4"].map((name) => branch(name, "Z")), branch("Café Élysée", "Pissy")];
    const found = ["Café Élysée · Pissy", "B1 · Z", "B2 · Z", "et 2 autres"];
    expect(linesAt(placeInShops({ zone: "Pissy" }), ...branches)).toEqual(found);
    expect(linesAt(placeInShops({ q: "elysee caf" }), ...branches)).toEqual(found);
    expect(linesAt(placeInShops({ q: "Café Élysée" }), branch("Awa", "Z"), ...branches.slice(3))).toEqual([
      "Awa · Z",
      "B4 · Z",
      "Café Élysée · Pissy",
    ]);
    // The shop's own name, or a word no name starts with: the API's order.
    expect(linesAt(placeInShops({ q: "awa" }), ...branches)).toEqual(["B1 · Z", "B2 · Z", "B3 · Z", "et 2 autres"]);
  });

  it("proposes for a switch what was named: the shop, or the one boutique (S14)", () => {
    const awa = shop(branch("Awa", "Pissy"), branch("Boutique Fanta", "Gounghin"));
    expect(placeFound(awa, "awa")).toBe("merchant:mer_awa");
    expect(placeFound(awa, "mer_awa")).toBe("merchant:mer_awa");
    expect(placeFound(awa, "fanta")).toBe("branch:Boutique Fanta");
    expect(placeFound(awa, "Boutique Fanta")).toBe("branch:Boutique Fanta");
    expect(placeFound(awa, "bout")).toBe("branch:Boutique Fanta");
    expect(placeFound(awa, "awa fanta")).toBe("merchant:mer_awa");
    // Two answer to the words, or none does by itself: the whole shop, never one picked for its letter.
    const two = shop(branch("Fanta Gounghin", "Gounghin"), branch("Fanta Pissy", "Pissy"));
    expect(placeFound(two, "fanta")).toBe("merchant:mer_awa");
    expect(placeFound(two, "fanta pi")).toBe("branch:Fanta Pissy");
    // A number is the whole number, and a ligature its letters, as the API reads them.
    const numbered = shop(branch("Avenue 20 Fanta", "Pissy"), branch("Fanta 2", "Pissy"), branch("Au Cœur", "Pissy"));
    expect(placeFound(numbered, "fanta 2")).toBe("branch:Fanta 2");
    expect(placeFound(numbered, "coeur")).toBe("branch:Au Cœur");
  });
});

describe("a shop's own pages", () => {
  const at = placeInShops({ q: "awa", zone: "zone_pissy", curseur: "c_2" });

  it("carry where the list was, each id encoded", () => {
    expect(shopHref("mer_awa", EVERY_SHOP)).toBe("/boutiques/mer_awa");
    expect(shopHref("a/b", EVERY_SHOP)).toBe("/boutiques/a%2Fb");
    expect(placeInShops(query(shopHref("mer_awa", at)))).toEqual(at);
  });

  it("keep the products' choice and page apart from the list's", () => {
    const products = { state: "paused", cursor: "p_3" } as const;
    const href = productsHref("mer_awa", "br_1", products, at);
    expect(href).toBe("/boutiques/mer_awa/produits/br_1?q=awa&zone=zone_pissy&curseur=c_2&etat=paused&page=p_3");
    expect(placeInProducts(query(href))).toEqual(products);
    expect(placeInShops(query(href))).toEqual(at);
    expect(placeInProducts({ etat: "archived", page: "" })).toEqual(EVERY_PRODUCT);
    expect(productsPath("br_1", products)).toBe("/v1/studio/branches/br_1/products?state=paused&cursor=p_3");
    expect(productsPath("br_1", EVERY_PRODUCT)).toBe("/v1/studio/branches/br_1/products");
  });
});

describe("a branch on its shop's page", () => {
  it("counts its products, and says nothing of a state it has none in", () => {
    expect(productsLine({ active: 14, paused: 2 })).toBe("14 actifs, 2 en pause");
    expect(productsLine({ active: 1, paused: 0 })).toBe("1 actif");
    expect(productsLine({ active: 0, paused: 3 })).toBe("3 en pause");
    expect(productsLine({ active: 0, paused: 0 })).toBeNull();
  });

  it("says what a member of the team may do, as the API resolves it", () => {
    const access = (...capabilities: TeamMember["capabilities"]) =>
      accessLine({ capabilities } as unknown as TeamMember);
    expect(access("answer_requests", "confirm_prices")).toBe("Répondre aux recherches et confirmer les Prix du Jour");
    expect(access("confirm_pickups")).toBe("Confirmer les retraits");
  });

  it("links its public page only when guests can open it and Studio knows the site", () => {
    const branch = (fields: Partial<ShopBranch>) => ({ published: true, public_id: "pub_1", ...fields }) as ShopBranch;
    const site = "https://monbro.example";
    expect(publicPage(site, branch({}))).toBe("https://monbro.example/boutique/pub_1");
    expect(publicPage(null, branch({}))).toBeNull();
    expect(publicPage(site, branch({ published: false }))).toBeNull();
    expect(publicPage(site, { published: true } as ShopBranch)).toBeNull();
  });
});
