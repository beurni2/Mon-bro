// S06's Plans d'offre (src/plans.ts): the fields the list and one plan's page pick from the contract's own
// examples, nothing else, nobody who takes part named (T9, T13); an answer Studio can't read whole, or whose
// figures contradict each other, refused, never half shown; « Prix final » with a plan that succeeded alone (T36);
// no sum worked out (T38); each state, reason and act the contract names said in its words, so one it adds fails
// here first; and the two lists, whose addresses keep the choice and the page.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { STRINGS as strings } from "./page-strings.ts";
import { PLAN_REASON_MAX } from "./command.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";
import {
  actsOf,
  bandWords,
  isBeforeEnd,
  isRunning,
  keptKey,
  moreGoesBack,
  pickPlan,
  pickPlanPage,
  piecesWords,
  PLACE_ENDS,
  PLAN_ACTS,
  PLAN_STATES,
  planActHref,
  planHref,
  planListOf,
  planListValue,
  plansHref,
  plansQuery,
  planWords,
  settlesLate,
  STOPS,
  type PlanState,
} from "./plans.ts";

type Body = Record<string, unknown>;
const example = (operation: string, name: string) => structuredClone(contractExample(operation, name)) as Body;
const answer = (name: string) => example("getStudioCampaign", name);

/** The answer with one field changed, by its path; `undefined` takes it away. */
function changed(value: Body, path: string, to: unknown): Body {
  const keys = path.split(".");
  const last = keys.pop() ?? "";
  let at = value;
  for (const key of keys) at = at[key] as Body;
  if (to === undefined) Reflect.deleteProperty(at, last);
  else at[last] = to;
  return value;
}

interface Schema {
  readonly enum?: readonly string[];
  readonly properties?: { readonly reason?: { readonly maxLength?: number } };
}
const doc = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve("@monbro/contracts/openapi.json"), "utf8"),
) as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } };
const named = (name: string): readonly string[] => [...(doc.components.schemas[name]?.enum ?? [])].sort();

describe("what may be done with a plan", () => {
  it("is for a plan whose result isn't fixed: new places before it closes, its cancellation until then (FQ143)", () => {
    const acts = (name: string) => {
      const plan = pickPlan(answer(name));
      return plan === null ? null : actsOf(plan);
    };
    expect(acts("running")).toEqual(["stop", "cancel"]);
    expect(acts("scheduled")).toEqual(["stop", "cancel"]);
    // Short of pieces, it already takes nobody new: Mon Bro's own stop would stay once the pieces are back.
    expect(acts("units_missing")).toEqual(["stop", "cancel"]);
    expect(acts("stopped")).toEqual(["resume", "cancel"]);
    expect(acts("verifying")).toEqual(["cancel"]);
    expect(acts("late")).toEqual(["cancel"]);
    for (const name of ["successful", "collecting", "unsuccessful", "cancelled", "cancelled_by_shop"]) {
      expect(acts(name), name).toEqual([]);
    }
  });

  it("has a page each, that keeps the list the plan was opened from, and the contract's own length of reason", () => {
    expect(PLAN_ACTS.map((act) => planActHref("pl_1", act))).toEqual([
      "/assistance/marche/plans-offre/pl_1/arreter",
      "/assistance/marche/plans-offre/pl_1/reprendre",
      "/assistance/marche/plans-offre/pl_1/annuler",
    ]);
    expect(planActHref("pl_1", "cancel", "ended", "c1")).toBe(
      "/assistance/marche/plans-offre/pl_1/annuler?etat=termines&curseur=c1",
    );
    for (const name of ["Stop", "Resume", "Cancel"]) {
      expect(doc.components.schemas[`StudioCampaign${name}`]?.properties?.reason?.maxLength).toBe(PLAN_REASON_MAX);
    }
  });

  it("says beforehand what cancelling gives back, while it can be cancelled alone", () => {
    expect(pickPlan(answer("running"))?.ifCancelled).toEqual({ buyers: 24, pieces: 24, backXof: 72_000 });
    expect(pickPlan(answer("collecting"))?.ifCancelled).toBeNull();
    expect(pickPlan(changed(answer("running"), "if_cancelled", undefined))).toBeNull();
    // One payment the partner gave back after the close: it counts for the price (T36), and brings its buyer nothing more.
    const givenBack = changed(answer("verifying"), "if_cancelled", { buyers: 27, pieces: 27, back_xof: 81_000 });
    expect(pickPlan(givenBack)).toMatchObject({
      confirmed: 28,
      ifCancelled: { buyers: 27, pieces: 27, backXof: 81_000 },
    });
    expect(pickPlan(changed(answer("cancelled"), "if_cancelled", { buyers: 1, pieces: 1, back_xof: 0 }))).toBeNull();
  });
});

describe("the contract's words", () => {
  it("are Studio's, value for value, each with its own", () => {
    for (const [name, values, words] of [
      ["CampaignStop", STOPS, strings.plans.stop],
      ["ParticipationEnd", PLACE_ENDS, strings.plans.placeEnd],
      ["StudioCampaignAct", PLAN_ACTS, strings.plans.act],
    ] as const) {
      expect(named(name), name).toEqual([...values].sort());
      expect(Object.keys(words).sort(), name).toEqual([...values].sort());
    }
    expect(named("CampaignState")).toEqual([...PLAN_STATES].sort());
    expect(Object.keys(strings.plans.state).sort()).toEqual(
      [...PLAN_STATES, "full", "closed_to_new", "late", "nobody"].sort(),
    );
  });

  it("say why an open plan takes nobody new, whichever comes first, and a result that is late", () => {
    const said = (state: PlanState, more: object = {}) =>
      planWords({ state, stops: [], free: 3, late: false, minimum: 10, ...more });
    expect(said("open")).toBe("En cours");
    expect(said("open", { free: 0 })).toBe("Complet pour le moment");
    expect(said("open", { free: 0, stops: ["stopped"] })).toBe("Fermé aux nouveaux acheteurs");
    // Not open yet: that's what it is first; why nobody will take part is said on its page.
    expect(said("scheduled", { stops: ["stopped"] })).toBe("Pas encore ouvert");
    expect(said("verifying", { free: 0 })).toBe("Derniers paiements en vérification");
    expect(said("verifying", { free: 0, late: true })).toBe("Résultat en retard");
    expect(said("successful", { free: 0 })).toBe("Réussi");
    // A plan that asked for no minimum missed none: nobody took part (ADR-095).
    expect(said("unsuccessful", { free: 0 })).toBe("Minimum non atteint");
    expect(said("unsuccessful", { free: 0, minimum: 1 })).toBe("Terminé sans acheteur");
  });
});

describe("a list of plans", () => {
  const running = () => example("listStudioCampaigns", "running");

  it("keeps the product, the shop, where it stands and its counts, and nothing else (T9, T13)", () => {
    const page = pickPlanPage(running(), "running");
    expect(page).toMatchObject({ next: null, serverTime: "2026-12-04T11:00:00Z" });
    expect(page?.items[0]).toEqual({
      id: expect.any(String) as string,
      state: "open",
      simulated: true,
      title: expect.stringContaining("Ventilateur") as string,
      pack: null,
      shop: "Boutique A",
      zone: "Gounghin",
      confirmed: 24,
      beingPaid: 3,
      free: 3,
      places: 30,
      minimum: 10,
      finalXof: null,
      opensAt: expect.any(String) as string,
      closesAt: "2026-12-04T18:00:00Z",
      stops: [],
      late: false,
      cancelledAt: null,
    });
    const planted = { buyers: [{ name: "Awa Kaboré", phone: "+22670000042", zone: "Pissy" }], reference: "QKZ5-C4GT" };
    const first = running();
    first["items"] = (first["items"] as object[]).map((item) => ({ ...item, ...planted }));
    const text = JSON.stringify(pickPlanPage(first, "running"));
    for (const secret of ["Kaboré", "70000042", "Pissy", "QKZ5", "br_", "mer_", "zone_", "var_"]) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it("says a pack its title doesn't", () => {
    // "Huile végétale · 5 L" is sold by the can.
    expect(pickPlanPage(example("listStudioCampaigns", "ended"), "ended")?.items[0]).toMatchObject({
      title: "Huile végétale · 5 L",
      pack: "bidon de 5\u00a0L",
    });
  });

  it("is read in every example, on its own side alone", () => {
    for (const [name, value] of Object.entries(contractExamples("listStudioCampaigns"))) {
      const list = name === "ended" ? "ended" : "running";
      expect(pickPlanPage(value, list), name).not.toBeNull();
      if (name !== "none") {
        expect(pickPlanPage(value, list === "ended" ? "running" : "ended"), name).toBeNull();
      }
    }
  });

  it("is refused whole when one can't be read, or contradicts itself", () => {
    for (const [path, to] of [
      ["id", "plan/1"],
      ["state", "paused"],
      ["simulated", undefined],
      ["product.variant.title", " "],
      ["product.variant.pack", undefined],
      ["branch.name", undefined],
      ["branch.zone", undefined],
      ["closes_at", "ce soir"],
      ["stops", ["other"]],
      ["late", undefined],
      // The three figures are the whole (T37).
      ["confirmed", 25],
      ["being_paid", 2.5],
      ["free", 4],
      ["places", 31],
      // A price is final once the plan has succeeded, never before (T36).
      ["final_xof", 12_000],
      // Nothing is late before the end.
      ["late", true],
    ] as const) {
      expect(pickPlanPage(changed(running(), `items.0.${path}`, to), "running"), `${path} ${String(to)}`).toBeNull();
    }
    const over = changed(example("listStudioCampaigns", "ended"), "items.0.being_paid", 1);
    expect(pickPlanPage(over, "ended")).toBeNull();
  });

  it("is one of two, kept in every address with its page", () => {
    expect((["running", "ended"] as const).map((list) => planListOf({ etat: planListValue(list) }))).toEqual([
      "running",
      "ended",
    ]);
    for (const etat of [undefined, "", "tous", ["termines"]]) expect(planListOf({ etat })).toBe("running");
    expect(plansQuery("running", null)).toBe("view=running");
    expect(plansQuery("ended", "c1")).toBe("view=ended&cursor=c1");
    expect(plansHref()).toBe("/assistance/marche/plans-offre");
    expect(plansHref("ended", "c1")).toBe("/assistance/marche/plans-offre?etat=termines&curseur=c1");
    expect(planHref("cmp_1", "ended", "c1")).toBe("/assistance/marche/plans-offre/cmp_1?etat=termines&curseur=c1");
    expect(planHref("cmp_1")).toBe("/assistance/marche/plans-offre/cmp_1");
  });

  it("every state is on one side, and places are taken before the end alone", () => {
    expect(PLAN_STATES.filter(isRunning)).toEqual(["scheduled", "open", "verifying"]);
    expect(PLAN_STATES.filter(isBeforeEnd)).toEqual(["scheduled", "open"]);
    // Nobody new may join: those who paid keep their place to the end, and past it if there are enough of them.
    expect(keptKey({ confirmed: 9, minimum: 10 })).toBe("plans.stopsBelow");
    expect(keptKey({ confirmed: 10, minimum: 10 })).toBe("plans.stopsKept");
  });
});

describe("one plan", () => {
  it("is read in every state the contract shows, and after each act", () => {
    for (const operation of ["getStudioCampaign", "decideStudioCampaign"]) {
      for (const [name, value] of Object.entries(contractExamples(operation))) {
        expect(pickPlan(value), `${operation} ${name}`).not.toBeNull();
      }
    }
  });

  it("keeps the list it closed on, how many counted, and why the others didn't", () => {
    expect(pickPlan(answer("verifying"))?.close).toEqual({
      listed: 30,
      toCheck: 2,
      decidedAt: null,
      notCounted: [],
    });
    const over = pickPlan(answer("fewer"));
    expect(over).toMatchObject({
      confirmed: 28,
      finalXof: 12_000,
      backXof: null,
      close: {
        listed: 30,
        toCheck: 0,
        decidedAt: "2026-12-04T18:11:00Z",
        notCounted: [
          { reason: "payment_failed", places: 1 },
          { reason: "not_confirmed", places: 1 },
        ],
      },
      pickups: { toHandOver: 7, handedOver: 20, onHold: 0, notSupplied: 0, ended: 1 },
      // One buyer's money was taken back before the purchase was made.
      stock: { kept: 0, sold: 27, givenBack: 3, short: 0 },
    });
    expect(over?.prices.filter(({ current }) => current).map(({ priceXof }) => priceXof)).toEqual([12_000]);
    expect(pickPlan(answer("unsuccessful"))).toMatchObject({ finalXof: null, confirmed: 12, close: { listed: 13 } });
  });

  it("keeps the last list of a plan cancelled after its close, which nothing decided", () => {
    expect(pickPlan(answer("cancelled_after_close"))).toMatchObject({
      state: "cancelled",
      confirmed: 28,
      backXof: 84_000,
      close: {
        listed: 30,
        decidedAt: null,
        notCounted: [
          { reason: "payment_failed", places: 1 },
          { reason: "plan_cancelled", places: 1 },
        ],
      },
    });
    expect(pickPlan(answer("cancelled"))?.close).toBeNull();
    expect(pickPlan(answer("cancelled"))?.cancelledAt).toBe(pickPlan(answer("cancelled"))?.cancelled?.at);
  });

  it("says when whoever reads has a part in it: another person decides (FQ150)", () => {
    expect(pickPlan(answer("running"))?.yourPart).toBeNull();
    for (const part of ["shop", "buyer"]) {
      expect(pickPlan({ ...answer("running"), your_part: part })?.yourPart, part).toBe(part);
    }
  });

  it("reads how many pieces were given up in the last hour for it, none from a server that doesn't say", () => {
    expect(pickPlan({ ...answer("running"), left_late: 2 })?.leftLate).toBe(2);
    expect(pickPlan({ ...answer("running"), left_late: undefined })?.leftLate).toBe(0);
    expect(pickPlan({ ...answer("running"), left_late: -1 })).toBeNull();
  });

  it("knows how many places wait for what follows its end, and since when that's too long", () => {
    const after = (name: string, unsettled: number, at: string) =>
      pickPlan({ ...answer(name), unsettled, server_time: at });
    const late = (name: string, unsettled: number, at: string) => {
      const plan = after(name, unsettled, at);
      return plan === null ? null : settlesLate(plan);
    };
    // Cancelled at 15:00; ten minutes are enough for all of them.
    expect(after("cancelled", 17, "2026-12-03T15:00:01Z")?.unsettled).toBe(17);
    expect(late("cancelled", 17, "2026-12-03T15:09:59Z")).toBe(false);
    expect(late("cancelled", 17, "2026-12-03T15:10:00Z")).toBe(true);
    expect(late("cancelled", 0, "2026-12-03T16:00:00Z")).toBe(false);
    // Decided, whether it succeeded or not.
    for (const name of ["successful", "unsuccessful"]) {
      const decided = pickPlan(answer(name))?.close?.decidedAt ?? "";
      const later = (minutes: number) => new Date(Date.parse(decided) + minutes * 60_000).toISOString();
      expect(late(name, 1, later(9)), name).toBe(false);
      expect(late(name, 1, later(10)), name).toBe(true);
    }
    // Cancelled after its close, it's counted from then: nothing was decided.
    expect(late("cancelled_after_close", 1, "2026-12-04T18:44:00Z")).toBe(false);
    expect(late("cancelled_after_close", 1, "2026-12-04T18:45:00Z")).toBe(true);
    // More than its 30 places: a payment without an answer gave its seat to another.
    expect(after("cancelled", 31, "2026-12-03T15:00:01Z")?.unsettled).toBe(31);
    // Nothing follows the end of a plan that still runs.
    expect(pickPlan(answer("running"))?.unsettled).toBe(0);
  });

  it("keeps what Mon Bro decided, by the operator's name alone, and who cancelled it", () => {
    expect(pickPlan(answer("resumed"))?.decisions.map(({ act, by }) => [act, by])).toEqual([
      ["resume", "Awa Studio"],
      ["stop", "Awa Studio"],
    ]);
    expect(pickPlan(answer("cancelled"))).toMatchObject({ backXof: 51_000, cancelled: { by: "mon_bro" } });
    expect(pickPlan(answer("cancelled_by_shop"))).toMatchObject({ decisions: [], cancelled: { by: "shop" } });
    const nameless = changed(answer("stopped"), "decisions.0.by.display_name", undefined);
    expect(pickPlan(nameless)?.decisions[0]?.by).toBe("");
  });

  it("reads nothing of a shop's price without the plan, which the answers may still carry (ADR-106)", () => {
    const said = pickPlan({ ...answer("running"), starting_xof: 99_000 });
    expect(said).toEqual(pickPlan({ ...answer("running"), starting_xof: undefined }));
    expect(JSON.stringify(said)).not.toContain("99000");
  });

  it("names the Plans d'achat it answers, none for a shop's own, and none from a server that doesn't say (ADR-111)", () => {
    const answers = (value: Body) => pickPlan(value)?.answers;
    expect(answers(answer("answering"))).toEqual([{ id: "pa_7Qm4Tz2Wc8", title: "Smart TV 43 pouces" }]);
    expect(answers(changed(answer("running"), "answers", undefined))).toEqual([]);
    expect(answers(changed(answer("running"), "answers", [{ buying_plan_id: "pa_1" }]))).toBeUndefined();
  });

  it("names no buyer, no payment, and no operator's id (T9, T13)", () => {
    const planted = {
      participants: [{ name: "Awa Kaboré", phone: "+22670000042" }],
      payments: [{ reference: "QKZ5-C4GT" }],
    };
    for (const name of ["running", "verifying", "collecting", "cancelled"]) {
      const value: Body = { ...answer(name), ...planted };
      for (const part of ["close", "pickups", "stock"]) {
        if (typeof value[part] === "object") value[part] = { ...value[part], ...planted };
      }
      const text = JSON.stringify(pickPlan(value));
      for (const secret of ["Kaboré", "70000042", "QKZ5", "usr_", "br_", "zone_", "var_"]) {
        expect(text, `${name} ${secret}`).not.toContain(secret);
      }
    }
  });

  it("is refused when a field can't be read, or when its figures contradict each other", () => {
    for (const [name, path, to] of [
      ["running", "branch.merchant_id", undefined],
      ["running", "product.condition", "broken"],
      ["running", "warranty_months", -1],
      ["running", "upfront.kind", "later"],
      ["running", "upfront.amount_xof", 0],
      ["running", "pickup.until", "samedi"],
      ["running", "published_at", undefined],
      ["running", "server_time", undefined],
      ["running", "stock.kept", 29],
      ["running", "close", { listed: 30, to_check: 0, not_counted: [] }],
      ["running", "back_xof", 1_000],
      ["running", "unsettled", 0],
      ["running", "cancelled_at", "2026-12-04T10:00:00Z"],
      ["unsuccessful", "unsettled", undefined],
      ["cancelled", "cancelled_at", undefined],
      ["running", "tiers.0.from", 2],
      ["running", "tiers.0.unit_xof", 1],
      ["running", "tiers.0.current", true],
      ["stopped", "decisions.0.act", "close"],
      ["stopped", "decisions.0.reason", " "],
      ["verifying", "close", undefined],
      ["verifying", "close.to_check", 3],
      ["verifying", "being_paid", 1],
      ["verifying", "free", 1],
      ["verifying", "close.listed", 31],
      // One each: as many buyers as pieces.
      ["running", "if_cancelled.buyers", 23],
      ["running", "if_cancelled.pieces", 23],
      ["verifying", "if_cancelled.pieces", 29],
      // Up to three each (ADR-095): 24 pieces are for eight buyers at least, and for 24 at most.
      ["several_each", "max_each", 0],
      ["several_each", "max_each", 31],
      ["several_each", "max_each", undefined],
      ["several_each", "if_cancelled.buyers", 7],
      ["several_each", "if_cancelled.buyers", 25],
      ["several_each", "if_cancelled.pieces", 23],
      // What goes back is what was paid for the pieces, never for the buyers, nor more than was paid (T38, T39).
      ["several_each", "if_cancelled.back_xof", 42_000],
      ["running", "if_cancelled.back_xof", 72_001],
      ["cancelled", "back_xof", 50_999],
      ["cancelled", "back_xof", 54_000],
      ["several_each_collecting", "pickups.handed_over", 7],
      ["several_each_collecting", "pickups.handed_over", 29],
      ["unsuccessful", "tiers.0.current", true],
      ["cancelled", "tiers.1.current", true],
      ["fewer", "close.not_counted.0.reason", "bored"],
      ["fewer", "close.not_counted", []],
      ["verifying", "close.decided_at", "2026-12-04T18:06:00Z"],
      ["cancelled_after_close", "close.decided_at", "2026-12-04T18:35:00Z"],
      ["cancelled_after_close", "close.listed", 29],
      ["successful", "close.decided_at", undefined],
      ["successful", "final_xof", undefined],
      ["successful", "final_xof", 9_999],
      ["successful", "pickups", undefined],
      ["collecting", "pickups.handed_over", 25],
      ["collecting", "pickups.late", 6],
      ["collecting", "pickups.on_hold", 6],
      ["collecting", "confirmed", 29],
      ["fewer", "minimum", 29],
      ["unsuccessful", "back_xof", undefined],
      ["unsuccessful", "minimum", 12],
      ["cancelled", "cancelled", undefined],
      ["cancelled", "cancelled.by", "buyer"],
      ["running", "your_part", "both"],
    ] as const) {
      const value = changed(answer(name), path, to);
      expect(pickPlan(value), `${name} ${path} ${JSON.stringify(to)}`).toBeNull();
    }
    const { tiers: prices } = answer("running") as { tiers: readonly Body[] };
    const none = prices.map((tier) => ({ ...tier, current: false }));
    expect(pickPlan({ ...answer("running"), tiers: none }), "no price that holds").toBeNull();
    // The price that holds is the one for the payments confirmed (T36, T37), though the places add up.
    expect(
      pickPlan({
        ...answer("running"),
        confirmed: 18,
        free: 9,
        if_cancelled: { buyers: 18, pieces: 18, back_xof: 54_000 },
      }),
    ).toBeNull();
    // More places on the last list than the plan has, though each is accounted for.
    const over = { listed: 31, to_check: 0, decided_at: "2026-12-04T18:11:00Z" };
    expect(
      pickPlan({ ...answer("fewer"), close: { ...over, not_counted: [{ reason: "payment_failed", places: 3 }] } }),
    ).toBeNull();
    // A final price that isn't the one for those counted, though its line of the ladder says the same.
    const other = answer("fewer");
    const tiers = other["tiers"] as Body[];
    other["tiers"] = tiers.map((tier, index) => ({ ...tier, current: index === 0 }));
    other["final_xof"] = tiers[0]?.["unit_xof"];
    expect(pickPlan(other)).toBeNull();
  });

  it("is read with prices that start at its minimum, the first until that many have paid (T31)", () => {
    const running = answer("running");
    const { minimum, places } = running as { minimum: number; places: number };
    const tiers = (current: boolean) => [
      { from: minimum, to: places - 1, unit_xof: 13_500, current },
      { from: places, to: places, unit_xof: 10_000, current: !current },
    ];
    const few = (confirmed: number, prices: readonly Body[]): Body => ({
      ...running,
      tiers: prices,
      confirmed,
      free: places - confirmed - Number(running["being_paid"]),
      if_cancelled: { buyers: confirmed, pieces: confirmed, back_xof: confirmed * 3_000 },
    });
    for (const confirmed of [0, minimum - 1, minimum]) {
      expect(pickPlan(few(confirmed, tiers(true)))?.prices, String(confirmed)).toMatchObject([
        { from: minimum, current: true },
        { from: places, current: false },
      ]);
    }
    const alone = [{ from: minimum, to: places, unit_xof: 13_500, current: true }];
    expect(pickPlan(few(0, alone))?.prices).toHaveLength(1);
    expect(pickPlan(few(3, tiers(false))), "a lower price before its number is there").toBeNull();
    expect(pickPlan({ ...few(3, tiers(true)), minimum: minimum + 1 }), "another start").toBeNull();
  });

  it("is read with nobody in it, and once nothing is left that its stock could lack", () => {
    const nobody = {
      ...answer("unsuccessful"),
      confirmed: 0,
      back_xof: 0,
      close: { listed: 0, to_check: 0, not_counted: [], decided_at: "2026-12-02T18:00:05Z" },
    };
    expect(pickPlan(nobody)).toMatchObject({ confirmed: 0, backXof: 0, close: { listed: 0 }, stock: { short: 0 } });
    expect(pickPlan(answer("units_missing"))?.stock.short).toBe(1);
  });

  it("knows whether a payment outside the sum that goes back may go back too", () => {
    const more = (name: string) => {
      const plan = pickPlan(answer(name));
      return plan === null ? null : moreGoesBack(plan);
    };
    // One the partner never answered for; then none, whose payment was refused; no last list; and nothing going back.
    expect(["cancelled_after_close", "unsuccessful", "cancelled", "fewer"].map(more)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it("counts its pieces apart from its buyers, where one may take several (ADR-095)", () => {
    expect(pickPlan(answer("running"))?.maxEach).toBe(1);
    expect(pickPlan(answer("several_each"))).toMatchObject({
      confirmed: 24,
      beingPaid: 3,
      free: 3,
      minimum: 1,
      maxEach: 3,
      ifCancelled: { buyers: 14, pieces: 24, backXof: 72_000 },
    });
    // Thirty pieces for the seventeen who bought them.
    expect(pickPlan(answer("several_each_collecting"))).toMatchObject({
      confirmed: 30,
      pickups: { toHandOver: 2, handedOver: 15 },
      stock: { sold: 30 },
    });
    // The fewest and the most buyers so many pieces can have.
    for (const buyers of [8, 24])
      expect(pickPlan(changed(answer("several_each"), "if_cancelled.buyers", buyers)), String(buyers)).not.toBeNull();
    // An API that says nothing of it sells one each.
    const before = changed(changed(answer("running"), "max_each", undefined), "if_cancelled.pieces", undefined);
    expect(pickPlan(before)).toMatchObject({ maxEach: 1, ifCancelled: { buyers: 24, pieces: 24 } });
  });

  it("says a band of pieces, and how many it takes", () => {
    const one = { from: 1, to: 9, priceXof: 15_000, current: false };
    expect(bandWords(one)).toBe("1 à 9 pièces");
    expect(bandWords({ ...one, from: 30, to: 30 })).toBe("30 pièces");
    expect([piecesWords(1), piecesWords(20)]).toEqual(["1 pièce", "20 pièces"]);
  });
});
