// S05's Plans d'achat (src/buying-plans.ts): the fields its two lists and one plan's page pick from the contract's own
// examples and nothing more, so that nobody who joined, no zone of theirs and no reporter ever reaches a page (T9,
// T12, T13); an answer that contradicts itself, refused, never half shown; the addresses, which keep the choice and
// the page; the words; and what a decision names (T54).
import { describe, expect, it } from "vitest";

import {
  buyingPlanHref,
  buyingPlansHref,
  buyingPlansQuery,
  conditionLine,
  createdWords,
  DECIDE_MAX,
  namedPlan,
  pickBuyingPlan,
  pickBuyingPlanPage,
  pickReportedPlanPage,
  publicPlan,
  readReports,
  stateWords,
  type BuyingPlan,
} from "./buying-plans.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";

type Body = Record<string, unknown>;
const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";
const example = (operation: string, name: string) => structuredClone(contractExample(operation, name)) as Body;
const without = (from: Body, ...fields: readonly string[]): Body =>
  Object.fromEntries(Object.entries(from).filter(([field]) => !fields.includes(field)));
const answer = (name: string, more: Body = {}): Body => ({ ...example("getStudioBuyingPlan", name), ...more });
const picked = (value: unknown): BuyingPlan => {
  const plan = pickBuyingPlan(value);
  if (plan === null) throw new Error("the example should be read");
  return plan;
};
const lines = (operation: string, name: string) => {
  const page = example(operation, name);
  return { page, items: page["items"] as Body[] };
};

/** What a later contract could add of the people in a plan, or of who reported it: nowhere on a page. */
const people = {
  members: [{ name: SENTINEL, phone: SENTINEL, zones: [SENTINEL] }],
  interested_by_zone: [{ zone: { id: SENTINEL, name: SENTINEL }, interested: 31 }],
  creator_zones: [SENTINEL],
  budget_xof: 97_531,
};

describe("the plans to read, « Activité du marché »", () => {
  it("reads the contract's open plans: the product, the price wanted, who started it, how many, since when", () => {
    const page = pickBuyingPlanPage(example("listStudioBuyingPlans", "open"), "running");
    expect(page?.items.map(({ title, creator, openReports }) => [title, creator, openReports])).toEqual([
      ["Smart TV 43 pouces", "Ben", 0],
      ["Groupe électrogène 2 kVA", "Karim", 1],
      [expect.any(String), "Debby", 0],
    ]);
    expect(page?.items[0]).toEqual({
      id: "pa_7Qm4Tz2Wc8",
      state: "open",
      title: "Smart TV 43 pouces",
      brand: null,
      pack: null,
      condition: "new",
      desiredXof: 110_000,
      creator: "Ben",
      interested: 47,
      proposals: 3,
      takesMembers: true,
      startedAt: "2026-12-01T09:20:00Z",
      endsAt: expect.any(String) as string,
      endedAt: null,
      openReports: 0,
    });
  });

  it("reads those that ended, and none of them among the others", () => {
    const ended = example("listStudioBuyingPlans", "ended");
    expect(pickBuyingPlanPage(ended, "ended")?.items.map(({ state }) => state)).toEqual(["closed"]);
    expect(pickBuyingPlanPage(ended, "running")).toBeNull();
    expect(pickBuyingPlanPage(example("listStudioBuyingPlans", "open"), "ended")).toBeNull();
    expect(pickBuyingPlanPage(example("listStudioBuyingPlans", "none"), "running")?.items).toEqual([]);
  });

  it("says a product's brand and pack where its title doesn't (T4)", () => {
    const { page, items } = lines("listStudioBuyingPlans", "ended");
    const product = items[0]?.["product"] as Body;
    const of = (title: string) => {
      const read = pickBuyingPlanPage({ ...page, items: [{ ...items[0], product: { ...product, title } }] }, "ended");
      return [read?.items[0]?.brand, read?.items[0]?.pack];
    };
    const [brand, pack] = of("Riz parfumé");
    expect([brand, pack]).toEqual([product["brand"], expect.stringMatching(/^sac de 25\s+kg$/u)]);
    expect(of(`Riz parfumé ${String(brand)} · ${String(pack)}`)).toEqual([null, null]);
    expect(of(`Riz (${String(brand)}), parfumé`)[0]).toBeNull();
    expect(of(`Riz ${String(brand)}eur`)[0]).toBe(brand);
  });

  it("keeps nothing of who is in a plan, nor the ids it doesn't need (T9, T12)", () => {
    const { page, items } = lines("listStudioBuyingPlans", "open");
    const all = { ...page, items: items.map((one) => ({ ...one, ...people })) };
    const read = JSON.stringify(pickBuyingPlanPage(all, "running"));
    for (const unsaid of [SENTINEL, "97531", "zone_", "fam_", "var_", "img_"]) expect(read).not.toContain(unsaid);
  });

  it("refuses a line that contradicts itself", () => {
    const { page, items } = lines("listStudioBuyingPlans", "open");
    for (const wrong of [
      { ended_at: "2026-12-03T10:00:00Z" },
      { state: "closed" },
      { state: "unknown" },
      { desired_xof: 0 },
      { interested: -1 },
      { condition: "broken" },
    ]) {
      expect(
        pickBuyingPlanPage({ ...page, items: [{ ...items[0], ...wrong }] }, "running"),
        JSON.stringify(wrong),
      ).toBeNull();
    }
    const over = { state: "closed", ended_at: "2026-12-03T10:00:00Z" };
    expect(pickBuyingPlanPage({ ...page, items: [{ ...items[0], ...over }] }, "ended")).toBeNull();
    expect(
      pickBuyingPlanPage({ ...page, items: [{ ...items[0], ...over, takes_members: false }] }, "ended"),
    ).not.toBeNull();
  });
});

describe("the reported plans, « Signalements »", () => {
  it("reads one line a plan: why, how many reports, since when, and what was decided", () => {
    const open = pickReportedPlanPage(example("listStudioBuyingPlanReports", "open"));
    expect(open?.items).toEqual([
      {
        id: expect.stringMatching(/^pa_/u) as string,
        title: "Groupe électrogène 2 kVA",
        condition: expect.any(String) as string,
        creator: "Karim",
        planState: "open",
        reasons: ["other"],
        reports: 1,
        state: "open",
        outcome: null,
        since: "2026-12-03T09:05:00Z",
      },
    ]);
    expect(pickReportedPlanPage(example("listStudioBuyingPlanReports", "decided"))?.items[0]).toMatchObject({
      state: "decided",
      outcome: "kept",
    });
  });

  it("refuses a decided line without its outcome, an open one with one, and a removal that isn't on the plan", () => {
    const { page, items } = lines("listStudioBuyingPlanReports", "open");
    const of = (more: Body) => pickReportedPlanPage({ ...page, items: [{ ...items[0], ...more }] });
    expect(of({ state: "decided" })).toBeNull();
    expect(of({ outcome: "kept" })).toBeNull();
    expect(of({ state: "decided", outcome: "removed" })).toBeNull();
    expect(of({ state: "decided", outcome: "removed", plan_state: "removed" })).not.toBeNull();
    expect(of({ plan_state: "removed" })).toBeNull();
    for (const wrong of [{ reasons: [] }, { reasons: ["other", "other"] }, { reasons: ["bad"] }, { reports: 0 }]) {
      expect(of(wrong), JSON.stringify(wrong)).toBeNull();
    }
  });

  it("names the account behind a plan nowhere on its line (T13)", () => {
    const { page, items } = lines("listStudioBuyingPlanReports", "open");
    const read = JSON.stringify(
      pickReportedPlanPage({ ...page, items: [{ ...items[0], ...people, reporter: SENTINEL }] }),
    );
    expect(read).not.toContain(SENTINEL);
    expect(read).not.toContain(String(items[0]?.["creator"]));
  });
});

describe("one plan", () => {
  it("reads every example of the contract", () => {
    for (const [name, value] of Object.entries(contractExamples("getStudioBuyingPlan"))) {
      expect(pickBuyingPlan(value), name).not.toBeNull();
    }
    for (const [name, value] of Object.entries(contractExamples("decideStudioBuyingPlan"))) {
      expect(pickBuyingPlan(value), name).not.toBeNull();
    }
  });

  it("reads what everyone sees of it, its account by the masked reference, its offers and its reports", () => {
    const answered = picked(answer("answered"));
    expect(answered).toMatchObject({
      title: "Smart TV 43 pouces",
      account: expect.stringMatching(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/u) as string,
      zones: ["Gounghin", "Pissy", "Patte d’Oie", "Ouaga 2000"],
      reports: [],
      decisions: [],
      version: 1,
    });
    expect(answered.details.map(({ label, words }) => [label, words])).toContainEqual(["Wi-Fi", "Oui"]);
    expect(answered.offers.map(({ shop }) => shop)).toEqual(["Boutique Issa", "Wend Électronique", "Maison Awa"]);
    expect(picked(answer("reported")).reports).toEqual([
      {
        id: "bpx_mock_1",
        state: "open",
        reason: "other",
        note: "Ce prix n’existe pas pour un appareil neuf.",
        receivedAt: "2026-12-03T09:05:00Z",
      },
    ]);
  });

  it("keeps nothing of who is in it, where they collect or who reported it (T9, T12, T13)", () => {
    const reported = answer("reported", people);
    const reports = (reported["reports"] as Body[]).map((one) => ({ ...one, reporter: SENTINEL, account: SENTINEL }));
    const zones = (reported["zones"] as Body[]).map((one) => ({ ...one, interested: SENTINEL }));
    const read = JSON.stringify(picked({ ...reported, reports, zones, creator_phone: SENTINEL }));
    for (const unsaid of [SENTINEL, "97531", "zone_", "img_", "usr_"]) expect(read).not.toContain(unsaid);
  });

  it("says a removed plan without its first name, with who decided, when and why", () => {
    const removed = picked(answer("removed"));
    expect(removed).toMatchObject({ state: "removed", creator: null, openReports: 0 });
    expect(removed.decisions[0]).toEqual({
      outcome: "removed",
      reason: "Le plan demande un produit qui n’est pas celui de la fiche.",
      by: "Ben",
      decidedAt: expect.any(String) as string,
    });
  });

  it("refuses an answer that contradicts itself", () => {
    const removed = example("getStudioBuyingPlan", "removed");
    for (const [what, wrong] of Object.entries({
      "a count that isn't the reports'": answer("reported", { open_reports: 2 }),
      "an open report after a removal": answer("removed", { open_reports: 1 }),
      "a removal nobody decided": { ...removed, decisions: [] },
      "a name once removed": { ...removed, creator_name: "Karim" },
      "a plan that goes on once removed": answer("reported", {
        decisions: (removed["decisions"] as Body[]).slice(0, 1),
      }),
      "a whole reference": answer("reported", { creator: "usr_karim" }),
      "a report settled by no decision": answer("reported", {
        open_reports: 0,
        reports: (example("getStudioBuyingPlan", "reported")["reports"] as Body[]).map((one) => ({
          ...one,
          state: "decided",
        })),
      }),
      "no version": without(example("getStudioBuyingPlan", "reported"), "version"),
      "no zone at all": answer("reported", { zones: [] }),
    })) {
      expect(pickBuyingPlan(wrong), what).toBeNull();
    }
  });

  it("names at most the fifty oldest reports that wait, in the order they came (T54)", () => {
    const waiting = Array.from({ length: 53 }, (_, n) => ({
      id: `bpx_${String(n)}`,
      state: "open",
      reason: "spam",
      received_at: `2026-12-03T09:${String(n).padStart(2, "0")}:00Z`,
    }));
    const settled = { id: "bpx_old", state: "decided", reason: "spam", received_at: "2026-12-02T09:00:00Z" };
    const { decisions } = example("decideStudioBuyingPlan", "kept");
    const plan = picked(answer("reported", { reports: [...waiting, settled], open_reports: 53, decisions }));
    expect(readReports(plan)).toEqual(waiting.slice(0, DECIDE_MAX).map(({ id }) => id));
  });
});

describe("the words and the addresses", () => {
  const plan = picked(answer("answered"));
  it("says each state, who started it, and its condition", () => {
    expect(["open", "closed", "removed"].map((state) => stateWords(state as BuyingPlan["state"]))).toEqual([
      "En cours",
      "Plan fermé",
      "Plan retiré",
    ]);
    expect(createdWords(plan)).toBe("Plan lancé par Ben");
    expect(createdWords({ creator: null })).toBe("Plan lancé par un acheteur");
    expect(conditionLine(plan)).toBe("Neuf · Plan lancé par Ben");
    expect(namedPlan(plan)).toBe("le plan Smart TV 43 pouces, lancé par Ben");
    expect(namedPlan({ ...plan, creator: null })).toBe("le plan Smart TV 43 pouces");
  });

  it("opens a plan from either list, and finds the list again as it was", () => {
    expect(buyingPlansHref()).toBe("/assistance/marche/plans-achat");
    expect(buyingPlansHref("ended", "suite")).toBe("/assistance/marche/plans-achat?etat=termines&curseur=suite");
    expect(buyingPlanHref("pa_1", "ended")).toBe("/assistance/marche/plans-achat/pa_1?etat=termines");
    expect(buyingPlansQuery("running", null)).toBe("view=open");
    expect(buyingPlansQuery("ended", "suite")).toBe("view=ended&cursor=suite");
  });

  it("gives the public page's address, but for a removed plan or a site Studio doesn't know", () => {
    expect(publicPlan("https://monbro.example", plan)).toBe("https://monbro.example/plan-achat/pa_7Qm4Tz2Wc8");
    expect(publicPlan(null, plan)).toBeNull();
    expect(publicPlan("https://monbro.example", { ...plan, state: "removed" })).toBeNull();
  });
});
