// M06's guided offer in words (src/pro/offerGuided.ts; docs/plans/stage-2a-app-offer-guidance.md): the
// values a session proposes that the form can take, the route of each answer (only the private
// offer's own keys, an explanation only of the lead's own requirement, T67), and the words drawn.
import { formatAmount, formatDateTime } from "@monbro/domain/format";

import { labLeads } from "../fixtures/lab.ts";
import type { LeadDetail } from "../src/api/leads.ts";
import type { OfferGuidanceBody } from "../src/api/shapes.ts";
import { tp } from "../src/copy/index.ts";
import {
  describeCardOf,
  explainOf,
  offerRouteOf,
  proposalsOf,
  proposedViewOf,
  waitingWords,
} from "../src/pro/offerGuided.ts";

type Draft = OfferGuidanceBody["draft"];
type Step = OfferGuidanceBody["step"];

const lead = (more: Partial<LeadDetail> = {}): LeadDetail => ({ ...labLeads.open, ...more });
const registration = labLeads.open.matches[0]?.registration ?? "";
const NOW = Date.parse("2026-12-02T09:30:00.000Z");
const asked = { source: "explicit" as const, confirmation_required: true };
const draft: Draft = {
  registration_id: { value: registration, source: "inferred", confirmation_required: true },
  unit_price_xof: { value: 135_000, ...asked },
  warranty_months: { value: 12, source: "explicit", confirmation_required: false },
  valid_until: { value: "2026-12-04T18:00:00Z", ...asked },
};
const step = (component: Step["component"], question: Step["question"], more: Partial<Step> = {}): Step => ({
  component,
  question,
  skippable: false,
  ...more,
});

test("every value of the draft the form can take is proposed, whatever its source, in the form's order", () => {
  expect(proposalsOf(draft, lead(), NOW)).toEqual([
    { field: "registration", value: registration },
    { field: "unitPrice", value: "135000" },
    { field: "warranty", value: "12" },
    { field: "validity", value: "2026-12-04T18:00:00.000Z" },
  ]);
  expect(proposalsOf({}, lead(), NOW)).toEqual([]);
});

test("a value the form can't take isn't proposed (T67)", () => {
  const fields = (one: Draft, more: Partial<LeadDetail> = {}) =>
    proposalsOf(one, lead(more), NOW).map((proposal) => proposal.field);
  expect(fields({ registration_id: { value: "bpr_other", ...asked } })).toEqual([]);
  // A price whose total would pass the contract's largest.
  expect(fields({ unit_price_xof: { value: 600_000_000, ...asked } }, { quantity: 2 })).toEqual([]);
  expect(fields({ unit_price_xof: { value: 600_000_000, ...asked } })).toEqual(["unitPrice"]);
  expect(fields({ warranty_months: { value: 0, ...asked } }, { warranty: "required" })).toEqual([]);
  expect(fields({ warranty_months: { value: 0, ...asked } })).toEqual(["warranty"]);
  expect(fields({ warranty_months: { value: 18, ...asked } })).toEqual(["warranty"]);
  // A validity not after the server's time now, or past the request's expiry; the expiry itself is.
  expect(fields({ valid_until: { value: "2026-12-02T09:30:00Z", ...asked } })).toEqual([]);
  expect(fields({ valid_until: { value: "2026-12-09T10:00:01Z", ...asked } })).toEqual([]);
  expect(fields({ valid_until: { value: "2026-12-09T10:00:00Z", ...asked } })).toEqual(["validity"]);
});

test("each answer's route: only the private offer's keys, an explanation of the lead's own requirement, the form whenever something is proposed", () => {
  const route = (one: Partial<OfferGuidanceBody>) =>
    offerRouteOf(
      { status: "ready_for_review", step: step("confirm_values", "confirm_values"), draft, ...one },
      lead(),
      NOW,
    );
  expect(route({})).toEqual({ kind: "form" });
  expect(route({ step: step("review", "review_offer") })).toEqual({ kind: "form" });
  expect(route({ draft: {} })).toEqual({ kind: "manual" });
  // A manual step with nothing the form takes is the manual form; values it still holds are proposed.
  expect(route({ step: step("manual", "manual_form"), draft: {} })).toEqual({ kind: "manual" });
  expect(route({ step: step("manual", "describe_offer"), draft: {} })).toEqual({ kind: "manual" });
  expect(route({ step: step("manual", "manual_form") })).toEqual({ kind: "form" });
  expect(route({ step: step("no_match", "no_match") })).toEqual({ kind: "unavailable" });
  expect(route({ status: "failed" })).toEqual({ kind: "unavailable" });
  for (const status of ["expired", "discarded", "completed"] as const)
    expect(route({ status })).toEqual({ kind: "again" });
  // Another mode's question is never drawn (T66, T67).
  expect(route({ step: step("choose_product", "choose_product") })).toEqual({ kind: "unavailable" });
  expect(route({ step: step("describe", "describe_need") })).toEqual({ kind: "unavailable" });
  const explain = (key: string | undefined) =>
    route({ step: step("explain", "explain_requirement", key === undefined ? {} : { attribute_key: key }) });
  expect(explain("wifi")).toEqual({ kind: "explain", key: "wifi" });
  expect(explain("hdmi_ports")).toEqual({ kind: "unavailable" });
  expect(explain(undefined)).toEqual({ kind: "unavailable" });
  expect(route({ step: step("explain", "confirm_values", { attribute_key: "wifi" }) })).toEqual({
    kind: "unavailable",
  });
});

test("each proposal in words: its field, its value, where it came from", () => {
  const context = {
    matches: [],
    conditions: { [registration]: "new" as const },
    // The form's own label: for several articles, the price of one (T27).
    priceLabel: tp("offers.compose.unitPriceEach"),
    serverTime: labLeads.open.serverTime,
  };
  const [product, price, warranty, validity] = proposalsOf(draft, lead(), NOW).map((one) =>
    proposedViewOf(one, false, context),
  );
  expect(product).toMatchObject({
    title: tp("offers.guide.product"),
    value: "Neuf · produit inscrit et correspondant",
    origin: tp("offers.guide.fromMatches"),
    confirmed: false,
  });
  expect(price).toMatchObject({ title: tp("offers.compose.unitPriceEach"), value: formatAmount(135_000) });
  expect(price?.origin).toBe(tp("offers.guide.fromWords"));
  expect(warranty).toMatchObject({ title: tp("offers.compose.warranty"), value: "12 mois" });
  expect(validity).toMatchObject({
    title: tp("offers.compose.validity"),
    value: formatDateTime("2026-12-04T18:00:00.000Z", { now: labLeads.open.serverTime }),
  });
  expect(proposedViewOf({ field: "warranty", value: "0" }, true, context)).toMatchObject({
    value: tp("offers.compose.warrantyNone"),
    confirmed: true,
  });
  expect(waitingWords(1)).toBe("1 valeur à confirmer");
  expect(waitingWords(4)).toBe("4 valeurs à confirmer");
});

test("F26's card names the request, its product and what it requires, never the buyer (T8); F28's words are the app's, from the lead's own requirement", () => {
  const card = describeCardOf(lead());
  expect(card.reference.text).toMatch(/^Recherche RCH7\W*-\W*K4TX$/u);
  expect(card.product).toBe("Téléviseur 43 pouces · neuf · quantité 1");
  expect(card.required).toMatch(/^Obligatoire\s:\s43 pouces · Smart TV · Wi-Fi$/u);
  expect(describeCardOf(lead({ requirements: [] })).required).toBeNull();
  const [screenSize, , wifi, resolution] = labLeads.open.requirements;
  if (!screenSize || !wifi || !resolution) throw new Error("the lab's requirements");
  expect(explainOf(wifi, "RCH7-K4TX")).toMatchObject({
    title: "Wi-Fi · obligatoire",
    value: "Oui",
    meaning: tp("offers.guide.meansRequired"),
  });
  expect(explainOf(resolution, "RCH7-K4TX")).toMatchObject({
    title: "Résolution · préférence",
    value: "4K",
    meaning: tp("offers.guide.meansPreferred"),
  });
  expect(explainOf({ ...screenSize, comparison: "at_least" }, "RCH7-K4TX").value).toBe("au moins 43 pouces");
  expect(explainOf(wifi, "RCH7-K4TX").of.text).toMatch(/^Exigence de la recherche RCH7\W*-\W*K4TX$/u);
});
