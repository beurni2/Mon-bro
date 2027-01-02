// W04's share image (src/buying-plan-image.ts): its words in each state (T4, T9, T12, T16, T29). The picture itself is
// drawn with the brand's own files alone, as W01's is (src/plan-image.test.ts draws both; T63).
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "../app/plan-achat/[public_id]/image/route.tsx";
import { buyingPlanImage, type BuyingPlanImage } from "./buying-plan-image.ts";
import { pickedBuyingPlan, type BuyingPlan } from "./buying-plan.ts";

// Drawn in src/plan-image.test.ts, and whole in e2e/buying-plan-image.spec.ts.
vi.mock("../app/share-image.tsx", () => ({ shareImage: () => Promise.resolve(new Response("a picture")) }));

const EXAMPLES: Readonly<Record<string, { readonly value: unknown }>> =
  openapi.paths["/v1/buying-plans/{buying_plan_id}"].get.responses["200"].content["application/json"].examples;

function plan(name = "open", more: Partial<BuyingPlan> = {}): BuyingPlan {
  const picked = pickedBuyingPlan(EXAMPLES[name]?.value, null);
  if (picked === null) throw new Error(`${name} was refused`);
  return { ...picked, ...more };
}
/** What the image says, its spaces made plain. */
function said(one: BuyingPlan): BuyingPlanImage {
  const image = buyingPlanImage(one);
  if (image === null) throw new Error(`${one.title} has no image`);
  return JSON.parse(JSON.stringify(image).replace(/\u00A0/gu, " ")) as BuyingPlanImage;
}

describe("buyingPlanImage", () => {
  it("says what the founder's template says, and the hour it was read", () => {
    expect(said(plan())).toEqual({
      head: "Plan d’achat",
      product: "Smart TV 43 pouces",
      facts: null,
      creator: "Plan lancé par Ben",
      label: "Prix souhaité",
      amount: "110 000 F CFA",
      counts: ["46 acheteurs intéressés", "3 propositions de boutiques"],
      foot: "3 décembre à 10 h · Rejoindre le plan dans Mon Bro",
    });
  });

  it("says a used product, either one, and a brand or a pack its title doesn't state (T4)", () => {
    expect(said(plan("open", { brand: "Écranor" })).facts).toBe("Écranor");
    expect(said(plan("open", { condition: "used" })).facts).toBe("D’occasion");
    expect(said(plan("open", { condition: "either", pack: "sac de 25 kg" })).facts).toBe(
      "Neuf ou d’occasion · sac de 25 kg",
    );
  });

  it("counts one person and one shop as one, and nobody at all not", () => {
    expect(said(plan("open", { interested: 1, offers: 1 })).counts).toEqual([
      "1 acheteur intéressé",
      "1 proposition de boutique",
    ]);
    expect(said(plan("open", { interested: 1, offers: 0 })).counts).toEqual(["1 acheteur intéressé"]);
    expect(said(plan("open", { interested: 0, offers: 0 })).counts).toEqual([]);
    expect(said(plan("open", { interested: 1_284 })).counts[0]).toBe("1 284 acheteurs intéressés");
  });

  it("invites nobody to join a plan that takes nobody, and says when it's closed", () => {
    for (const name of Object.keys(EXAMPLES)) {
      const { joinable, open } = plan(name);
      const { head, foot } = said(plan(name));
      expect(foot.includes("Rejoindre"), name).toBe(joinable);
      expect(foot.includes("Voir le plan dans Mon Bro"), name).toBe(!joinable);
      expect(head, name).toBe(open ? "Plan d’achat" : "Plan d’achat · Fermé");
    }
  });

  it("names nobody once the server doesn't, nor in letters it can't write", () => {
    for (const creator of [null, "متجر"]) {
      expect(said(plan("open", { creator })).creator).toBe("Plan lancé par un acheteur");
    }
  });

  it("isn't there for a product, a brand or a pack it can't write", () => {
    for (const more of [{ title: "扇" }, { brand: "扇" }, { pack: "扇 de 2" }])
      expect(buyingPlanImage(plan("open", more))).toBeNull();
  });
});

describe("its address", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks by itself to be in no search engine's list, whatever it answers: it names a person", async () => {
    const down = () => Promise.reject(new TypeError("fetch failed"));
    for (const [id, status, answer] of [
      ["pa_1", 200, () => Promise.resolve(Response.json(EXAMPLES["open"]?.value))],
      ["a/b", 404, down],
      ["pa_1", 503, down],
    ] as const) {
      vi.stubGlobal("fetch", answer);
      const response = await GET(new Request("http://localhost/"), { params: Promise.resolve({ public_id: id }) });
      expect(response.status).toBe(status);
      expect(response.headers.get("x-robots-tag")).toBe("noindex");
    }
  });
});
