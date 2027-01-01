// M06 in words (src/pro/offerWords.ts): the prices a shop may type, the validity from the server's
// time and never past the request's expiry (T1), the warranties a request allows, F22's checks and
// the terms they send, and which actions each state of the branch's offer allows.
import { formatAmount } from "@monbro/domain/format";

import { labLeads, labOffers } from "../fixtures/lab.ts";
import type { LeadDetail, OwnOffer } from "../src/api/leads.ts";
import { tp } from "../src/copy/index.ts";
import {
  checkOffer,
  composeOf,
  fieldsFromOffer,
  francsOf,
  isOffersMatch,
  MAX_TOTAL,
  newFields,
  offerPageOf,
  reconfirmTermsOf,
  serverNowOf,
  totalOf,
  validityChoices,
  validityUntil,
  warrantyChoices,
} from "../src/pro/offerWords.ts";
import type { OfferFields } from "../src/screens/Offers.tsx";

const NBSP = String.fromCharCode(0xa0);
const NNBSP = String.fromCharCode(0x202f);
const at = (iso: string) => Date.parse(iso);

const lead = (more: Partial<LeadDetail> = {}): LeadDetail => ({ ...labLeads.open, ...more });
const offer = (more: Partial<OwnOffer> = {}): OwnOffer => ({ ...labLeads.offer, ...more });
const registration = labLeads.open.matches[0]?.registration ?? "";
const filled = (more: Partial<OfferFields> = {}): OfferFields => ({
  ...newFields(labLeads.open.matches),
  unitPrice: "135000",
  warranty: "12",
  ...more,
});
const NOW = at("2026-12-02T09:30:00.000Z");

test("a price reads only as whole F CFA, spaces allowed between its digits", () => {
  expect(francsOf("135000")).toBe(135_000);
  expect(francsOf("135 000")).toBe(135_000);
  expect(francsOf(`135${NBSP}000`)).toBe(135_000);
  expect(francsOf(`135${NNBSP}000`)).toBe(135_000);
  expect(francsOf(" 0 ")).toBe(0);
  for (const text of ["", "abc", "12,5", "12.5", "-5", "1e5", "+3", "12345678901"]) expect(francsOf(text)).toBeNull();
});

test("the server's time moves on by the phone's clock since its answer, never from the phone's date", () => {
  expect(serverNowOf("2026-12-02T09:30:00.000Z", 1_000, 61_000)).toBe(at("2026-12-02T09:31:00.000Z"));
  // The phone's clock set back since: the answer's own time, never before it.
  expect(serverNowOf("2026-12-02T09:30:00.000Z", 3_600_000, 1_000)).toBe(at("2026-12-02T09:30:00.000Z"));
});

test("a validity counts from the server's time, rounded up to the hour, always before the request's expiry; 'fin de la demande' is the expiry itself", () => {
  const expires = "2026-12-09T10:00:00.000Z";
  expect(validityUntil("day", at("2026-12-02T09:30:00.000Z"), expires)).toBe("2026-12-03T10:00:00.000Z");
  expect(validityUntil("day", at("2026-12-02T09:00:00.000Z"), expires)).toBe("2026-12-03T09:00:00.000Z");
  expect(validityUntil("twoDays", at("2026-12-02T09:30:00.000Z"), expires)).toBe("2026-12-04T10:00:00.000Z");
  expect(validityUntil("threeDays", at("2026-12-02T09:30:00.000Z"), expires)).toBe("2026-12-05T10:00:00.000Z");
  expect(validityUntil("end", at("2026-12-02T09:30:00.000Z"), expires)).toBe(expires);
  // Reaching the expiry, or past it: only "end" stays, until the expiry itself.
  expect(validityUntil("day", at("2026-12-08T10:00:00.000Z"), expires)).toBeNull();
  expect(validityUntil("day", at("2026-12-08T09:59:00.000Z"), expires)).toBeNull();
  expect(validityUntil("day", at("2026-12-08T08:59:00.000Z"), expires)).toBe("2026-12-09T09:00:00.000Z");
  expect(validityUntil("end", at("2026-12-09T09:59:59.000Z"), expires)).toBe(expires);
  expect(validityUntil("end", at(expires), expires)).toBeNull();
  expect(validityUntil("week", NOW, expires)).toBeNull();
});

test("'Sans garantie' is offered only when the request doesn't require a warranty", () => {
  expect(warrantyChoices(false).map((one) => one.value)).toEqual(["0", "3", "6", "12", "24"]);
  expect(warrantyChoices(false)[0]?.label).toBe(tp("offers.compose.warrantyNone"));
  expect(warrantyChoices(true).map((one) => one.value)).toEqual(["3", "6", "12", "24"]);
});

test("the total is the price times the requested quantity plus the fees, or nothing while they don't read", () => {
  expect(totalOf({ unitPrice: "135000", fees: "2500" }, 2)).toBe(272_500);
  expect(totalOf({ unitPrice: "135000", fees: "" }, 1)).toBe(135_000);
  expect(totalOf({ unitPrice: "0", fees: "0" }, 1)).toBeNull();
  expect(totalOf({ unitPrice: "135000", fees: "deux" }, 1)).toBeNull();
});

test("F22's checks send the lead's revision and quantity, the price, the fees as one line, the validity and the warranty", () => {
  const { errors, terms, match } = checkOffer(filled({ fees: "2500" }), { lead: lead(), photos: 0, now: NOW });
  expect(errors).toEqual({});
  expect(match?.registration).toBe(registration);
  expect(terms).toEqual({
    intent_revision: 1,
    quantity: 1,
    unit_price_xof: 135_000,
    fees: [{ label: tp("offers.compose.fees"), amount_xof: 2_500 }],
    valid_until: "2026-12-03T10:00:00.000Z",
    warranty_months: 12,
  });
  expect(checkOffer(filled(), { lead: lead(), photos: 0, now: NOW }).terms?.fees).toEqual([]);
});

test("F22's checks name each field that stops the offer", () => {
  const check = (fields: Partial<OfferFields>, more: Partial<LeadDetail> = {}, photos = 0) =>
    checkOffer(filled(fields), { lead: lead(more), photos, now: NOW });
  expect(Object.keys(check({ registration: null }).errors)).toEqual(["registration"]);
  expect(Object.keys(check({ unitPrice: "0" }).errors)).toEqual(["unitPrice"]);
  expect(Object.keys(check({ fees: "-1" }).errors)).toEqual(["fees"]);
  expect(Object.keys(check({ warranty: "" }).errors)).toEqual(["warranty"]);
  expect(Object.keys(check({ warranty: "0" }, { warranty: "required" }).errors)).toEqual(["warranty"]);
  expect(check({ warranty: "0" }).errors).toEqual({});
  expect(Object.keys(check({ unitPrice: String(MAX_TOTAL) }, {}, 0).errors)).toEqual([]);
  expect(Object.keys(check({ unitPrice: String(MAX_TOTAL), fees: "1" }).errors)).toEqual(["total"]);
  expect(Object.keys(check({ validity: "twoDays" }, { expiresAt: "2026-12-03T09:00:00.000Z" }).errors)).toEqual([
    "validity",
  ]);
  // The first validity, 24 hours, never stops one: less left, it's the request's end.
  expect(check({ validity: "day" }, { expiresAt: "2026-12-03T09:00:00.000Z" }).terms?.valid_until).toBe(
    "2026-12-03T09:00:00.000Z",
  );
  expect(Object.keys(check({ validity: "day" }, { expiresAt: "2026-12-02T09:30:00.000Z" }).errors)).toEqual([
    "validity",
  ]);
  // A used item needs a photo of the actual item (T71).
  const used = lead().matches.map((one) => ({ ...one, condition: "used" as const }));
  expect(Object.keys(check({}, { matches: used }).errors)).toEqual(["photos"]);
  expect(check({}, { matches: used }, 1).errors).toEqual({});
  expect(check({ unitPrice: "" }).terms).toBeNull();
});

test("each state of the offer allows only its own actions", () => {
  const open = lead({ offers: [{ id: "off_tv43", version: 1, state: "sent" }] });
  const ended = lead({ state: "ended" });
  const page = (more: Partial<OwnOffer>, read: LeadDetail | null = open) => offerPageOf(offer(more), read);
  const actions = (view: ReturnType<typeof page>) => ({
    revise: view.revise,
    withdraw: view.withdraw,
    back: view.backToLeads,
    reconfirm: view.reconfirm?.sameQuantity ?? null,
  });
  expect(actions(page({ state: "sent" }))).toEqual({ revise: true, withdraw: true, back: null, reconfirm: null });
  expect(actions(page({ state: "sent" }, ended))).toEqual({
    revise: false,
    withdraw: true,
    back: null,
    reconfirm: null,
  });
  // An expired offer has nothing left to withdraw (part 6's F17).
  // With its request over too, it has only the way back.
  expect(actions(page({ state: "expired" }, ended))).toEqual({
    revise: false,
    withdraw: false,
    back: "dock",
    reconfirm: null,
  });
  expect(actions(page({ state: "expired" }, null)).back).toBeNull();
  expect(actions(page({ state: "expired" }))).toEqual({ revise: true, withdraw: false, back: null, reconfirm: null });
  expect(actions(page({ state: "declined" }))).toEqual({
    revise: false,
    withdraw: false,
    back: "link",
    reconfirm: null,
  });
  expect(actions(page({ state: "withdrawn" }))).toEqual({
    revise: false,
    withdraw: false,
    back: "dock",
    reconfirm: null,
  });
  expect(actions(page({ state: "ended" }, ended))).toEqual({
    revise: false,
    withdraw: false,
    back: "dock",
    reconfirm: null,
  });
  expect(actions(page({ state: "reserved" }))).toEqual({
    revise: false,
    withdraw: false,
    back: null,
    reconfirm: null,
  });
  // To reconfirm: the same terms again only for the same quantity; otherwise a revision.
  const second = lead({ revision: 2, quantity: 1 });
  expect(page({ state: "to_reconfirm" }, second).reconfirm?.sameQuantity).toBe(true);
  // F26 of handoff 3's part 2: the refresh icon, not a warning.
  expect(page({ state: "to_reconfirm" }, second).status?.icon).toBe("refresh");
  expect(page({ state: "to_reconfirm" }, lead({ revision: 2, quantity: 2 })).reconfirm?.sameQuantity).toBe(false);
  // Past the expiry by the server's time, nothing can be revised.
  const late = lead({ serverTime: "2026-12-09T10:00:00.000Z" });
  expect(page({ state: "sent" }, late).revise).toBe(false);
  // The lead unread: no revision offered, the offer still readable.
  expect(page({ state: "sent" }, null).revise).toBe(false);
  expect(page({ state: "sent" }, null).title).toBe(tp("offers.page.titles.sent"));
});

/** The words with plain spaces, to read them in a test. */
const plain = (words: string | null) => words?.replace(/\s/gu, " ") ?? null;

test("F24: a revision the buyer reserved is the version in force, a first version reserved says so alone", () => {
  const page = (more: Partial<OwnOffer>, read: LeadDetail | null = lead()) =>
    offerPageOf(offer({ state: "reserved", ...more }), read);
  const second = page({ version: 2 });
  expect(second.title).toBe("Version acceptée");
  expect(second.status).toEqual({
    icon: "check",
    title: "La version 2 de votre offre est en vigueur",
    body: "L’acheteur a accepté votre révision.",
  });
  expect(second.taken).toBe(true);
  expect(second.line.text).toMatch(/^Envoyée le/u);
  // The server ends the lead of an offer the buyer reserved: the page says it's taken all the same, and
  // so does one whose request can't be read.
  expect(page({ version: 2 }, lead({ state: "ended" })).taken).toBe(true);
  expect(page({ version: 2 }, null).taken).toBe(true);
  const first = page({ version: 1 });
  expect(first.title).toBe("Offre réservée");
  expect(first.status).toEqual({ icon: "check", title: "L’acheteur a réservé cette offre." });
  // When the buyer reserved it, in the words of its state; heard in full.
  const at = { acceptedAt: "2026-12-02T13:40:00.000Z" };
  for (const [version, word] of [
    [1, "Réservée"],
    [2, "Acceptée"],
  ] as const)
    expect(Object.values(page({ version, ...at }).status?.when ?? {}).map(plain)).toEqual([
      `${word} le 2 décembre à 13:40`,
      `${word} le mercredi 2 décembre 2026 à 13:40`,
    ]);
  // Any other state isn't.
  for (const state of ["sent", "to_reconfirm", "declined", "withdrawn", "expired", "ended"] as const)
    expect(page({ state, version: 2 }).taken).toBe(false);
});

test("the total a reserved version replaced is said only where it differs, with how many it was for", () => {
  const { total, quantity } = offer({});
  const said = (previous: OwnOffer["previous"], more: Partial<OwnOffer> = {}) =>
    offerPageOf(offer({ state: "reserved", version: 2, previous, ...more }), lead()).replaced;
  expect(said(null)).toBeNull();
  expect(said({ version: 1, total, quantity })).toBeNull();
  expect(said({ version: 1, total, quantity: null })).toBeNull();
  const before = said({ version: 1, total: 140_000, quantity: 1 });
  expect(plain(before?.text ?? null)).toBe("Avant (version 1) : 140 000 F CFA pour 1 article");
  expect(plain(before?.spoken ?? null)).toBe("Avant (version 1) : 140000 francs CFA pour 1 article");
  expect(plain(said({ version: 1, total: 140_000, quantity: null })?.text ?? null)).toBe(
    "Avant (version 1) : 140 000 F CFA",
  );
  // The same total for another quantity isn't the same price.
  expect(plain(said({ version: 1, total, quantity: 2 })?.text ?? null)).toMatch(/pour 2 articles$/u);
  // Only beside a reserved offer.
  expect(said({ version: 1, total: 140_000, quantity: 1 }, { state: "sent" })).toBeNull();
});

test("a revision stays on the offer's own registration: another one the lead matches is never taken for it", () => {
  const other = {
    ...labLeads.open.matches[0],
    registration: "reg_other",
    condition: "used",
  } as LeadDetail["matches"][number];
  expect(isOffersMatch(offer(), labLeads.open.matches[0] as LeadDetail["matches"][number])).toBe(true);
  expect(isOffersMatch(offer(), other)).toBe(false);
  // The lead matching only another registration: the form chooses none, and the page offers no revision.
  expect(fieldsFromOffer(offer(), [other]).registration).toBeNull();
  const elsewhere = lead({ matches: [other] });
  expect(offerPageOf(offer({ state: "sent" }), elsewhere).revise).toBe(false);
  expect(offerPageOf(offer({ state: "sent" }), lead()).revise).toBe(true);
});

test("a revision restates the offer's fee lines and note as read when its fees are unchanged; reconfirming restates every term", () => {
  const read = offer({
    fees: 2_500,
    feeLines: [
      { label: "Livraison", amount: 2_000 },
      { label: "Installation", amount: 500 },
    ],
    note: "Carton d’origine",
    photoIds: ["upl_offer_photo"],
  });
  const same = checkOffer(filled({ fees: "2500" }), { lead: lead(), photos: 1, now: NOW, revised: read });
  expect(same.terms?.fees).toEqual([
    { label: "Livraison", amount_xof: 2_000 },
    { label: "Installation", amount_xof: 500 },
  ]);
  expect(same.terms?.note).toBe("Carton d’origine");
  const changed = checkOffer(filled({ fees: "3000" }), { lead: lead(), photos: 1, now: NOW, revised: read });
  expect(changed.terms?.fees).toEqual([{ label: tp("offers.compose.fees"), amount_xof: 3_000 }]);
  expect(reconfirmTermsOf(read, { revision: 3, quantity: 1 })).toEqual({
    intent_revision: 3,
    quantity: 1,
    unit_price_xof: read.unitPrice,
    fees: [
      { label: "Livraison", amount_xof: 2_000 },
      { label: "Installation", amount_xof: 500 },
    ],
    valid_until: read.validUntil,
    warranty_months: read.warrantyMonths,
    note: "Carton d’origine",
    photo_upload_ids: ["upl_offer_photo"],
  });
});

test("an offer to reconfirm says the new quantity only when that's what changed", () => {
  const body = (quantity: number) =>
    offerPageOf(offer({ state: "to_reconfirm", quantity: 1 }), lead({ revision: 2, quantity })).status?.body;
  expect(body(2)).toBe("L’acheteur demande maintenant 2 articles. Votre offre précédente est conservée.");
  // The condition changed, say: nothing false about the quantity.
  expect(body(1)).toBe("La demande a changé depuis votre offre. Votre offre précédente est conservée.");
  expect(
    offerPageOf(offer({ state: "to_reconfirm", quantity: 2 }), lead({ revision: 2, quantity: 1 })).status?.body,
  ).toBe("L’acheteur demande maintenant 1 article. Votre offre précédente est conservée.");
});

test("an offer to reconfirm says what to do about it, in the singular and the plural; nothing once its request is over", () => {
  const adjust = (quantity: number, more: Parameters<typeof lead>[0] = {}) =>
    offerPageOf(offer({ state: "to_reconfirm", quantity: 2 }), lead({ revision: 2, quantity, ...more })).reconfirm
      ?.adjust ?? null;
  expect(adjust(3)).toBe("L’acheteur veut maintenant 3 articles : révisez votre prix.".replace(" :", "\u00a0:"));
  expect(adjust(1)).toBe("L’acheteur veut maintenant 1 article : révisez votre prix.".replace(" :", "\u00a0:"));
  expect(adjust(2)).toBe("Vérifiez votre prix et votre stock, puis reconfirmez votre offre ou révisez-la.");
  expect(adjust(3, { state: "ended" })).toBeNull();
});

test("an offer to reconfirm whose lead can't be read says only that the request changed, never a guessed version", () => {
  const view = offerPageOf(offer({ state: "to_reconfirm" }), null);
  expect(view.status?.body).toBe(tp("offers.page.reconfirmBodyChanged"));
  expect(view.reconfirm).toBeNull();
  expect(view.revise).toBe(false);
});

test("the chosen product says the units free here, never those held; what it needs first is said apart (T22)", () => {
  const lead = labLeads.open;
  const [match] = lead.matches;
  if (!match) throw new Error("the Lab's lead matches one product");
  const line = (free: number) => ({ ...labOffers.stock, counts: { on_hand: 5 + free, free, reserved: 5, pooled: 0 } });
  const fields = newFields(lead.matches);
  const view = (stock: Parameters<typeof composeOf>[2], registrations = labLeads.registrations) =>
    composeOf(lead, registrations, stock, fields, [], NOW);
  const says = (stock: Parameters<typeof composeOf>[2]) => view(stock).matches[0]?.says;
  expect(says(undefined)).toBe("Neuf");
  expect(says(line(0))).toBe("Neuf · aucun disponible");
  expect(says(line(1))).toBe("Neuf · 1 disponible");
  expect(says(line(15))).toBe("Neuf · 15 disponibles");
  expect(view(line(15)).stockNote).toBeNull();
  expect(view(undefined).stockNote).toBeNull();
  expect(view(line(0)).stockNote).toBe(tp("offers.compose.stockShort"));
  expect(view(null).stockNote).toBe(tp("offers.compose.stockNone"));
  expect(view("unread").stockNote).toBe(tp("offers.compose.stockUnread"));
  // Not marked available: the server takes no offer, whatever its stock.
  const unknown = labLeads.registrations.map((one) =>
    one.id === match.registration ? { ...one, availability: "unknown" as const } : one,
  );
  expect(view(line(15), unknown).stockNote).toBe(tp("offers.compose.notAvailable"));
});

test("the total shows when it isn't the price said twice: several articles, or fees", () => {
  const total = (quantity: number, fees: string) => {
    const lead = { ...labLeads.open, quantity };
    return composeOf(lead, null, undefined, { ...newFields(lead.matches), unitPrice: "1000", fees }, [], NOW).total;
  };
  expect(total(1, "0")).toBeNull();
  expect(total(1, "")).toBeNull();
  expect(total(1, "500")).toMatchObject({ label: "Total pour 1 article", value: formatAmount(1500) });
  expect(total(3, "0")).toMatchObject({ label: "Total pour 3 articles", value: formatAmount(3000) });
});

test("slice 6: the exact validity the shop said is taken after the server's time and at most the request's expiry, and offered first", () => {
  const expires = "2026-12-09T10:00:00.000Z";
  expect(validityUntil("2026-12-04T18:00:00Z", NOW, expires)).toBe("2026-12-04T18:00:00.000Z");
  expect(validityUntil("2026-12-04T18:00:00.000Z", NOW, expires)).toBe("2026-12-04T18:00:00.000Z");
  expect(validityUntil(expires, NOW, expires)).toBe(expires);
  expect(validityUntil("2026-12-09T10:00:01.000Z", NOW, expires)).toBeNull();
  expect(validityUntil("2026-12-02T09:30:00.000Z", NOW, expires)).toBeNull();
  for (const text of ["2026-12-04", "2026-12-04T18:00:00+01:00", "demain", "2026-13-40T18:00:00Z"])
    expect(validityUntil(text, NOW, expires)).toBeNull();
  const choices = validityChoices(NOW, expires, "2026-12-02T09:30:00.000Z", "2026-12-04T18:00:00.000Z");
  expect(choices.map((one) => one.value)).toEqual(["2026-12-04T18:00:00.000Z", "day", "twoDays", "threeDays", "end"]);
  expect(choices[0]?.label).toMatch(/ · date précise$/u);
  expect(validityChoices(NOW, expires, "2026-12-02T09:30:00.000Z", "day").map((one) => one.value)).toEqual([
    "day",
    "twoDays",
    "threeDays",
    "end",
  ]);
  const check = (validity: string) => checkOffer(filled({ validity }), { lead: lead(), photos: 0, now: NOW });
  expect(check("2026-12-04T18:00:00.000Z").terms?.valid_until).toBe("2026-12-04T18:00:00.000Z");
  expect(Object.keys(check("2026-12-10T18:00:00.000Z").errors)).toEqual(["validity"]);
});

test("slice 6: a warranty the shop said beyond the five choices, whole months up to 60, is offered in order and checked", () => {
  expect(warrantyChoices(false, "18").map((one) => one.value)).toEqual(["0", "3", "6", "12", "18", "24"]);
  expect(warrantyChoices(true, "36").map((one) => one.value)).toEqual(["3", "6", "12", "24", "36"]);
  expect(warrantyChoices(true, "0").map((one) => one.value)).toEqual(["3", "6", "12", "24"]);
  expect(warrantyChoices(false, "61").map((one) => one.value)).toEqual(["0", "3", "6", "12", "24"]);
  const check = (warranty: string, more: Partial<LeadDetail> = {}) =>
    checkOffer(filled({ warranty }), { lead: lead(more), photos: 0, now: NOW });
  expect(check("18").terms?.warranty_months).toBe(18);
  expect(check("60").errors).toEqual({});
  for (const warranty of ["61", "1.5", "-1", "abc", "100"])
    expect(Object.keys(check(warranty).errors)).toEqual(["warranty"]);
});
