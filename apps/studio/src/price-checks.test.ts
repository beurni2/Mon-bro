// S05's checks of the day's prices (src/price-checks.ts): the fields the list and one price pick from the
// contract's answers, nothing else (T9); an answer Studio can't read whole is refused, never half shown;
// the list an address names and the ways back; the 30 days' figure, the products not there apart (spec
// §35); where a price stands, by the server's clock (T1, T2); and the result's body.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { contractExamples } from "./contract-examples.ts";
import {
  checkHref,
  checkIdOf,
  checksHref,
  checksQuery,
  figureLines,
  listOf,
  listValue,
  outcomeOf,
  outcomeWords,
  pickCheck,
  pickCheckPage,
  resultBody,
  standingOf,
  stillTheShops,
  type PriceCheck,
} from "./price-checks.ts";
import { t } from "./page-strings.ts";

const example = (operation: string, name: string): Record<string, unknown> => {
  const found = contractExamples(operation)[name];
  if (found === undefined) throw new Error(`the contract has no example ${operation}/${name}`);
  return structuredClone(found) as Record<string, unknown>;
};
const toCheck = () => example("listStudioPriceChecks", "to_check");
const checked = () => example("listStudioPriceChecks", "checked");
const one = () => example("getStudioPriceCheck", "to_check");
const withdrawn = () => example("recordStudioPriceCheck", "withdrawn");
/** The answer with one field changed, by its path; undefined takes it out. */
function changed(value: Record<string, unknown>, path: string, to: unknown): unknown {
  const keys = path.split(".");
  const last = keys.pop() ?? "";
  let at: Record<string, unknown> = value;
  for (const key of keys) at = at[key] as Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  if (to === undefined) delete at[last];
  else at[last] = to;
  return value;
}

describe("the list", () => {
  it("keeps each price's product, shop, zone, amount and times, and nothing else (T9)", () => {
    const page = pickCheckPage(toCheck(), "to_check");
    expect(page?.items[1]).toEqual({
      id: "chk_wend_riz_25kg",
      title: "Riz parfumé Marque du Marché · sac de 25 kg",
      pack: null,
      shop: "Alimentation Wend",
      zone: "Pissy",
      amountXof: 14_300,
      confirmedAt: "2026-12-03T11:00:00Z",
      expiresAt: "2026-12-04T11:00:00Z",
      outcome: null,
      recordedAt: null,
    });
    expect(page).toMatchObject({ honoured: 17, differentAmount: 3, unavailable: 2, next: null });
    const text = JSON.stringify(page);
    for (const id of ["br_", "zone_", "var_"]) expect(text).not.toContain(`"${id}`);
  });

  it("says a pack its title doesn't end on", () => {
    // "Huile végétale · 5 L" is sold by the can.
    expect(pickCheckPage(toCheck(), "to_check")?.items[0]).toMatchObject({
      title: "Huile végétale · 5 L",
      pack: "bidon de 5\u00a0L",
    });
  });

  it("reads the checks done, each with its result and its time", () => {
    expect(pickCheckPage(checked(), "checked")?.items.map(({ outcome, recordedAt }) => [outcome, recordedAt])).toEqual([
      ["honoured", "2026-12-03T15:10:00Z"],
      ["different_amount", "2026-12-03T14:20:00Z"],
    ]);
  });

  it("refuses an answer it can't read whole, or one of the other list", () => {
    expect(pickCheckPage(toCheck(), "checked")).toBeNull();
    expect(pickCheckPage(checked(), "to_check")).toBeNull();
    for (const [path, to] of [
      ["items", {}],
      ["items.0.id", "chk/1"],
      ["items.0.amount_xof", 0],
      ["items.0.amount_xof", 5700.5],
      ["items.0.confirmed_at", "hier"],
      ["items.0.expires_at", undefined],
      // Times that don't exist: refused here, or `formatDateTime` would throw on them.
      ["items.0.confirmed_at", "2026-11-31T10:00:00Z"],
      ["items.0.expires_at", "2026-12-04T24:00:00Z"],
      ["items.0.variant.title", " "],
      ["items.0.variant.pack", undefined],
      ["items.0.shop.zone", undefined],
      ["items.0.outcome", "honoured"],
      ["honoured", -1],
      ["unavailable", undefined],
      ["next_cursor", ""],
      ["server_time", undefined],
    ] as const) {
      expect(pickCheckPage(changed(toCheck(), path, to), "to_check"), `${path} ${JSON.stringify(to)}`).toBeNull();
    }
    expect(pickCheckPage(changed(checked(), "items.0.recorded_at", undefined), "checked")).toBeNull();
    expect(pickCheckPage(changed(checked(), "items.0.outcome", "closed"), "checked")).toBeNull();
    expect(pickCheckPage(null, "to_check")).toBeNull();
  });

  it("says the prices honoured of those compared, and apart the products not there (spec §35)", () => {
    expect(figureLines({ honoured: 17, differentAmount: 3, unavailable: 2 })).toEqual([
      "Prix respectés · 17 sur 20 contrôles sur 30 jours",
      "Produits indisponibles · 2, comptés à part",
    ]);
    expect(figureLines({ honoured: 0, differentAmount: 1, unavailable: 0 })).toEqual([
      "Prix respectés · 0 sur 1 contrôle sur 30 jours",
    ]);
    // Nobody compared a price: no "0 sur 0".
    expect(figureLines({ honoured: 0, differentAmount: 0, unavailable: 1 })).toEqual([
      "Produits indisponibles · 1, comptés à part",
    ]);
    expect(figureLines({ honoured: 0, differentAmount: 0, unavailable: 0 })).toEqual([]);
  });
});

describe("the addresses", () => {
  it("name the day's prices, or the checks done, and nothing else", () => {
    expect(listOf({})).toBe("to_check");
    expect(listOf({ etat: "faits" })).toBe("checked");
    expect(listOf({ etat: ["faits"] })).toBe("to_check");
    expect(listOf({ etat: "checked" })).toBe("to_check");
    expect([listValue("to_check"), listValue("checked")]).toEqual(["", "faits"]);
    expect(checksHref("to_check")).toBe("/assistance/marche/prix-du-jour");
    expect(checksHref("checked", "page-2")).toBe("/assistance/marche/prix-du-jour?etat=faits&curseur=page-2");
    expect(checkHref("chk_1", "checked", "page-2")).toBe(
      "/assistance/marche/prix-du-jour/chk_1?etat=faits&curseur=page-2",
    );
    expect(checkHref("chk/1", "to_check", null)).toBe("/assistance/marche/prix-du-jour/chk%2F1");
    expect(checksQuery("to_check", null).toString()).toBe("state=to_check");
    expect(checksQuery("checked", "page-2").toString()).toBe("state=checked&cursor=page-2");
  });

  it("take only an id the contract writes", () => {
    expect(checkIdOf("chk_1")).toBe("chk_1");
    for (const bad of ["../x", "", null, 1]) expect(checkIdOf(bad)).toBeNull();
  });
});

describe("one price", () => {
  it("keeps where to go and when, and whether the price is still the shop's", () => {
    const check = pickCheck(one());
    expect(check).toMatchObject({
      title: "Riz parfumé Marque du Marché · sac de 25 kg",
      address: "Adresse fictive, Pissy",
      landmark: "Repère fictif",
      current: true,
      result: null,
    });
    expect(check?.hours.length).toBeGreaterThan(0);
    expect(JSON.stringify(check)).not.toMatch(/"(?:br|zone|var)_/u);
    expect(pickCheck(changed(one(), "place.landmark", undefined))?.landmark).toBeNull();
  });

  it("keeps a result's outcome, its note, what it did and the operator's name, never the account (T9)", () => {
    const check = pickCheck(withdrawn());
    expect(check?.result).toEqual({
      outcome: "different_amount",
      note: "14 800 F demandés à la caisse, prix affiché en rayon à 14 800 F.",
      withdrawn: true,
      by: "Studio",
      recordedAt: "2026-12-03T15:10:00Z",
    });
    expect(JSON.stringify(check)).not.toContain("usr_");
    expect(pickCheck(changed(withdrawn(), "result.by", {}))?.result?.by).toBeNull();
    expect(pickCheck(example("recordStudioPriceCheck", "honoured"))?.result).toMatchObject({ note: null });
  });

  it("refuses an answer it can't read whole", () => {
    for (const [path, to] of [
      ["place", undefined],
      ["place.address", ""],
      ["place.landmark", 3],
      ["place.hours", undefined],
      ["place.hours.0.day", "lundi"],
      ["place.hours.0.opens", "25:00"],
      ["place.hours.0.closes", undefined],
      ["current", undefined],
      ["result.outcome", "closed"],
      ["result.price_withdrawn", undefined],
      ["result.by", undefined],
      ["result.recorded_at", "plus tard"],
      ["result.recorded_at", "2026-02-30T10:00:00Z"],
      ["result.note", ""],
      ["server_time", "2026-12-02"],
    ] as const) {
      expect(pickCheck(changed(withdrawn(), path, to)), `${path} ${JSON.stringify(to)}`).toBeNull();
    }
    // A price honoured is never taken down.
    expect(pickCheck(changed(withdrawn(), "result.outcome", "honoured"))).toBeNull();
  });

  it("stands by the server's clock, to the second, as the shop's price or not any more (T1, T2)", () => {
    const at = (serverTime: string, current: boolean) =>
      standingOf({ ...(pickCheck(one()) as PriceCheck), serverTime, current });
    expect(at("2026-12-04T10:59:59Z", true)).toBe("open");
    expect(at("2026-12-04T10:59:59Z", false)).toBe("moved");
    expect(at("2026-12-04T11:00:00Z", false)).toBe("expired");
    // Confirmed again unchanged since: still the shop's price, so a result still takes it down.
    expect(at("2026-12-04T11:00:00Z", true)).toBe("again");
    expect((["open", "again", "expired", "moved"] as const).map(stillTheShops)).toEqual([true, true, false, false]);
  });
});

describe("the result", () => {
  it("goes out as chosen, its note trimmed, and left out when there's none", () => {
    expect(resultBody({ outcome: "honoured", note: "  " })).toEqual({ body: { outcome: "honoured" } });
    expect(resultBody({ outcome: "different_amount", note: " 14 800 F \n" })).toEqual({
      body: { outcome: "different_amount", note: "14 800 F" },
    });
    expect(resultBody({ outcome: "unavailable", note: "a".repeat(500) })).toHaveProperty("body");
  });

  it("asks for a choice, and a note of 500 characters at most", () => {
    expect(resultBody({ outcome: null, note: "" })).toEqual({ missing: ["outcome"] });
    expect(resultBody({ outcome: null, note: "a".repeat(501) })).toEqual({ missing: ["outcome", "note"] });
    expect(resultBody({ outcome: "honoured", note: "a".repeat(501) })).toEqual({ missing: ["note"] });
  });

  it("is one of the three the contract names, in words", () => {
    expect(["honoured", "different_amount", "unavailable", "closed", null].map(outcomeOf)).toEqual([
      "honoured",
      "different_amount",
      "unavailable",
      null,
      null,
    ]);
    expect((["honoured", "different_amount", "unavailable"] as const).map(outcomeWords)).toEqual([
      "Prix respecté",
      "Prix différent",
      "Produit indisponible",
    ]);
  });

  it("quotes the words the shop reads on a price taken down, as Espace Pro says them (FQ120)", () => {
    const words = JSON.parse(readFileSync(new URL("../../mobile/strings/pro.json", import.meta.url), "utf8")) as {
      readonly prices: { readonly withdrawn: Readonly<Record<string, string>> };
    };
    const said = (["different_amount", "unavailable"] as const).map((outcome) =>
      t(`priceChecks.shopReads.${outcome}`).replace(/^«\s|\s»$/gu, ""),
    );
    expect(said).toEqual([words.prices.withdrawn["different_amount"], words.prices.withdrawn["unavailable"]]);
  });
});
