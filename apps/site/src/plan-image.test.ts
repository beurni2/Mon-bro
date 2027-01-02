// W01's share image (src/plan-image.ts, app/plan-offre/[public_id]/image/): its words in each state (T28, T36,
// T37, T44), and the picture made of them with the brand's own files alone (T63).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { formatAmount } from "@monbro/domain/format";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Card as WantedCard } from "../app/plan-achat/[public_id]/image/card.tsx";
import { Card } from "../app/plan-offre/[public_id]/image/card.tsx";
import { drawable } from "./drawable.ts";
import { planImage, type PlanImage } from "./plan-image.ts";
import { pickedPlan, type Plan } from "./plan.ts";
import { FONT, FONT_MORE, productSize, SIZE } from "./share-image.ts";

const EXAMPLES: Readonly<Record<string, { readonly value: Readonly<Record<string, unknown>> }>> =
  openapi.paths["/v1/campaigns/{campaign_id}"].get.responses["200"].content["application/json"].examples;

function plan(name: string, more: Partial<Plan> = {}): Plan {
  const picked = pickedPlan(EXAMPLES[name]?.value, null);
  if (picked === null) throw new Error(`${name} was refused`);
  return { ...picked, ...more };
}
function imageOf(one: Plan): PlanImage {
  const image = planImage(one);
  if (image === null) throw new Error(`${one.title} has no image`);
  return image;
}
/** What the image says, its spaces made plain. */
const said = (one: Plan) => JSON.parse(JSON.stringify(imageOf(one)).replace(/\u00A0/gu, " ")) as PlanImage;
/** An amount as the image writes it, for the contract's own examples. */
const amount = (xof: number | undefined) => formatAmount(xof ?? 0).replace(/\s/gu, " ");
const everyWord = (one: Plan): string => JSON.stringify(said(one));

describe("planImage", () => {
  it("says the price, which one it is, what it can fall to, the count and its hour (T28)", () => {
    expect(said(plan("deposit"))).toEqual({
      head: "Plan d’offre",
      product: "Ventilateur sur pied 16 pouces",
      facts: null,
      shop: "Boutique A",
      zone: "Gounghin",
      panel: {
        struck: null,
        label: "Prix de départ",
        main: "13 500 F CFA",
        amount: true,
        lines: ["Peut encore baisser à 10 000 F CFA", "17 sur 30 pièces réservées"],
      },
      foot: "Simulation — aucun argent réel · 3 décembre à 10 h · Voir le prix actuel dans Mon Bro",
    });
  });

  it("strikes out the first price once the price is below it (T28; ADR-106), and never says what is paid now (ADR-086)", () => {
    const { panel, foot } = said(plan("first_buyers"));
    expect(panel).toEqual({
      struck: null,
      label: "Dès 10 pièces réservées",
      main: "13 500 F CFA",
      amount: true,
      lines: ["Peut encore baisser à 10 000 F CFA", "4 sur 30 pièces réservées"],
    });
    const lower = plan("deposit", { confirmed: 20, priceXof: 12_000 });
    expect(said(lower).panel).toEqual({
      struck: "13 500 F CFA",
      label: "Prix provisoire",
      main: "12 000 F CFA",
      amount: true,
      lines: ["Peut encore baisser à 10 000 F CFA", "20 sur 30 pièces réservées"],
    });
    for (const name of Object.keys(EXAMPLES)) expect(everyWord(plan(name)), name).not.toMatch(/Acompte|Paiement /u);
    expect(foot).toContain("Voir le prix actuel");
    // One piece is enough; and a price at the minimum below the plan's first (ADR-085).
    expect(said(plan("first_buyers", { minimum: 1, confirmed: 0 })).panel.label).toBe("Prix de départ");
    const kept = said(plan("first_buyers", { maximumXof: 15_000 })).panel;
    expect([kept.struck, kept.label]).toEqual(["15 000 F CFA", "Dès 10 pièces réservées"]);
    // One price for all falls to nothing lower.
    const single = said(plan("deposit", { lowestXof: 13_500 })).panel;
    expect([single.label, single.lines]).toEqual(["Le même prix pour tous", ["17 sur 30 pièces réservées"]]);
    for (const name of Object.keys(EXAMPLES)) expect(everyWord(plan(name)), name).not.toMatch(/maximum/iu);
  });

  it("says why nobody new can take part now, and nothing lower where the price can't fall for whoever joins", () => {
    for (const [name, head, falls] of [
      ["full_for_now", "Plan d’offre · Complet pour le moment", true],
      ["suspended", "Plan d’offre · Pas de nouveaux acheteurs pour le moment", false],
      ["verifying", "Plan d’offre · Vérification des derniers paiements", false],
    ] as const) {
      const at = (priceXof: number) => said(plan(name, { priceXof, maximumXof: 13_500, lowestXof: 10_000 }));
      expect(at(13_500).head).toBe(head);
      expect(at(13_500).panel).toMatchObject({ struck: null, label: "Prix de départ" });
      expect(at(12_000).panel).toMatchObject({ struck: "13 500 F CFA", label: "Prix provisoire" });
      expect(at(12_000).panel.lines.includes("Peut encore baisser à 10 000 F CFA"), name).toBe(falls);
    }
    for (const name of ["successful", "unsuccessful", "cancelled"]) {
      expect(said(plan(name, { closedToNew: "stopped" })).head).toBe("Plan d’offre");
    }
  });

  it("names the pack its title doesn't state, a used product, and fees apart from the price (T32)", () => {
    const rice = plan("full_payment");
    expect(said(rice).product).toBe("Riz parfumé Marque du Marché · sac de 25 kg");
    const unsaid = plan("full_payment", { title: "Riz parfumé Marque du Marché", pack: "sac de 25 kg" });
    expect(said(rice).facts).toBeNull();
    expect(said(unsaid).facts).toBe("sac de 25 kg");
    expect(said({ ...unsaid, condition: "used" }).facts).toBe("D’occasion · sac de 25 kg");
    expect(said(plan("deposit", { condition: "used" })).facts).toBe("D’occasion");
    const { payment } = plan("deposit");
    const withFees = { payment: { ...payment, feesXof: 50, totalXof: payment.totalXof + 50 } };
    expect(said(plan("deposit", withFees)).panel.lines).toEqual([
      "Peut encore baisser à 10 000 F CFA",
      "Frais à part",
      "17 sur 30 pièces réservées",
    ]);
    const lower = plan("deposit", { ...withFees, confirmed: 20, priceXof: 12_000 });
    expect(said(lower).panel.lines[1]).toBe("Frais à part");
    expect(said(plan("scheduled", withFees)).panel.lines[2]).toBe("Frais à part");
  });

  it("says no price of the moment before the opening: when it opens, the first price, and the least it can be", () => {
    const solar = plan("scheduled");
    const { panel, foot } = said(solar);
    expect(panel).toEqual({
      struck: null,
      label: "Ouvre le",
      main: "2 décembre à 10 h",
      amount: false,
      lines: [`Prix de départ : ${amount(solar.steps[0]?.priceXof)}`, "Peut encore baisser à 70 000 F CFA"],
    });
    expect(said(plan("scheduled", { lowestXof: solar.maximumXof })).panel.lines).toEqual([
      `Prix : ${amount(solar.maximumXof)}`,
    ]);
    expect(foot).toMatch(/ · Voir le plan dans Mon Bro$/u);
  });

  it("says « Prix final » after a success alone, and no amount once a plan failed or was cancelled", () => {
    const done = said(plan("successful"));
    expect(done.panel).toEqual({
      struck: null,
      label: "Prix final",
      main: "10 000 F CFA",
      amount: true,
      lines: ["30 pièces réservées"],
    });
    expect(done.foot).not.toContain("prix actuel");
    expect(said(plan("successful", { confirmed: 1 })).panel.lines).toEqual(["1 pièce réservée"]);
    // A plan that asks for no minimum missed none (ADR-095).
    expect(said(plan("unsuccessful", { minimum: 1, confirmed: 0 })).panel.main).toBe("Ce plan est terminé");
    for (const [name, main] of [
      ["unsuccessful", "Minimum non atteint"],
      ["cancelled", "Ce plan a été annulé."],
    ] as const) {
      expect(said(plan(name)).panel).toEqual({ struck: null, label: null, main, amount: false, lines: [] });
      expect(everyWord(plan(name))).not.toContain("F CFA");
    }
    for (const name of Object.keys(EXAMPLES).filter((one) => one !== "successful")) {
      expect(everyWord(plan(name)), name).not.toContain("Prix final");
    }
  });

  it("speaks of a simulation for the simulated partner's money alone", () => {
    for (const name of Object.keys(EXAMPLES)) expect(said(plan(name)).foot, name).toMatch(/^Simulation — /u);
    expect(everyWord(plan("deposit", { simulated: false }))).not.toContain("Simulation");
  });
});

describe("drawable", () => {
  it("keeps French and the letters of Burkina Faso's languages, and leaves out the signs no brand file has", () => {
    for (const words of [
      "Électroménager « L’Œuf » n° 1 — 43″",
      "Wẽnd Kũuni",
      "Bẽoog-neere",
      "Bɔɔla ŋaniya, Ɓii Ɗuudal",
    ]) {
      expect(drawable(words)).toBe(words);
    }
    expect(drawable("We\u0303nd")).toBe("Wẽnd");
    expect(drawable("🌟 Chez Awa 🇧🇫 ✨ mode")).toBe("Chez Awa mode");
    expect(drawable("12\u202F000\u2003F\u2011CFA")).toBe("12\u00A0000 F-CFA");
  });

  it("gives up a name it would misspell, and an empty one", () => {
    for (const words of ["متجر", "Chez Awa 商店", "Huile ⅓ L", "🌟", " "]) expect(drawable(words), words).toBeNull();
  });

  it("leaves a plan without an image, rather than a price without its product, its shop, its zone or its pack", () => {
    const { shop } = plan("deposit");
    for (const more of [
      { title: "扇" },
      { shop: { ...shop, name: "متجر" } },
      { shop: { ...shop, zone: "扇" } },
      { pack: "扇 de 2" },
    ]) {
      expect(planImage(plan("deposit", more)), JSON.stringify(more)).toBeNull();
    }
  });
});

describe("Card", () => {
  const require = createRequire(import.meta.url);
  const [ext, accents] = FONT_MORE;
  const fonts = ([400, 700] as const).flatMap((weight) =>
    (
      [
        [FONT, "latin"],
        [ext, "latin-ext"],
        [accents, "vietnamese"],
      ] as const
    ).map(([name, letters]) => ({
      name,
      weight,
      style: "normal" as const,
      data: readFileSync(
        require.resolve(`@fontsource/source-sans-3/files/source-sans-3-${letters}-${String(weight)}-normal.woff`),
      ),
    })),
  );
  const wordmark = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
  const drawn = (card: ReactElement) => new ImageResponse(card, { ...SIZE, fonts }).arrayBuffer();
  afterEach(() => vi.unstubAllGlobals());

  it("is drawn with every character it can be given, asking nobody for a font or a picture (T63)", async () => {
    const asked: string[] = [];
    const real = fetch;
    vi.stubGlobal("fetch", (address: string) => {
      // next/og's own layout engine, which it carries with it.
      if (address.startsWith("data:")) return real(address);
      asked.push(address);
      return Promise.reject(new Error("no call"));
    });
    const kept = [...Array(0x3000).keys()]
      .map((code) => drawable(`a${String.fromCodePoint(code)}a`) ?? "")
      .filter((words) => words.length === 3)
      .map((words) => words.charAt(1));
    expect(kept.length).toBeGreaterThan(450);
    const image = imageOf(plan("deposit"));
    // A few at a time, each on its own line of the panel, in both weights.
    const lines = Array.from({ length: Math.ceil(kept.length / 40) }, (_, index) =>
      kept.slice(index * 40, index * 40 + 40).join(""),
    );
    const foot = lines.join("");
    await drawn(Card({ image: { ...image, foot, panel: { ...image.panel, lines } }, wordmark }));
    // And a Plan d'achat's (W04), whose words pass by the same rule.
    const rest = { head: "a", product: "a", facts: "a", creator: "a", label: "a", amount: "a" };
    await drawn(WantedCard({ image: { ...rest, counts: lines, foot }, wordmark }));
    expect(asked).toEqual([]);
  });

  it("gives a name a size at which it stands whole, up to the catalog's longest", () => {
    expect(productSize("Ventilateur sur pied 16 pouces")).toEqual({ fontSize: 60, lineClamp: 1 });
    expect(productSize("TÉLÉVISEUR SAMSUNG SMART 43 POUCES")).toEqual({ fontSize: 46, lineClamp: 2 });
    expect(productSize("W".repeat(120))).toEqual({ fontSize: 34, lineClamp: 3 });
  });
});
