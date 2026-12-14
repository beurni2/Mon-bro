// Demandes in words (src/pro/leadWords.ts): which of F17 to F21 a lead reads as, whether it may be
// answered (slice 6's "Préparer une offre"), which offer shows, and the requirements' line.
import type { LeadDetail, OwnRequirement } from "../src/api/leads.ts";
import { tp } from "../src/copy/index.ts";
import { answerable, badgeOf, currentOffer, kindOf, requiredLine } from "../src/pro/leadWords.ts";

const lead = (more: Partial<LeadDetail> = {}): LeadDetail => ({
  id: "int_1",
  reference: "RCH7-K4TX",
  state: "open",
  quantity: 1,
  condition: "new",
  zone: "Gounghin",
  expiresAt: "2026-12-09T10:00:00.000Z",
  receivedAt: "2026-12-02T08:40:00.000Z",
  requirements: [],
  matches: [],
  revision: 1,
  product: { kind: "family", title: "Téléviseur 43 pouces" },
  description: "",
  acceptsAlternatives: false,
  warranty: "not_needed",
  photos: [],
  offers: [],
  serverTime: "2026-12-09T09:59:59.000Z",
  ...more,
});

test("a lead reads as F17 to F21 by its state, the server's time and its offer; only an open one may be answered", () => {
  const cases: [string, LeadDetail | null, string, boolean][] = [
    ["open", lead(), "open", true],
    ["gone (NOT_FOUND)", null, "gone", false],
    [
      "ended, whatever ended it",
      lead({ state: "ended", offers: [{ id: "o", version: 1, state: "ended" }] }),
      "closed",
      false,
    ],
    // At its expiry to the second, by the server's time of the answer (T1).
    ["expired", lead({ serverTime: "2026-12-09T10:00:00.000Z" }), "expired", false],
    ["paused and expired", lead({ state: "paused", serverTime: "2026-12-10T00:00:00.000Z" }), "expired", false],
    ["paused", lead({ state: "paused" }), "paused", false],
    ["to reconfirm", lead({ offers: [{ id: "o", version: 1, state: "to_reconfirm" }] }), "reconfirm", false],
    ["answered", lead({ offers: [{ id: "o", version: 1, state: "sent" }] }), "answered", false],
    ["an offer withdrawn", lead({ offers: [{ id: "o", version: 2, state: "withdrawn" }] }), "answered", false],
  ];
  for (const [name, one, kind, may] of cases) expect([name, kindOf(one), answerable(one)]).toEqual([name, kind, may]);
});

test("the offer shown: one to reconfirm, then one sent or reserved, else the last", () => {
  const offers = (...states: string[]) => states.map((state, index) => ({ id: `o${String(index)}`, state }) as never);
  expect(currentOffer(offers("withdrawn", "to_reconfirm", "sent"))).toMatchObject({ id: "o1" });
  expect(currentOffer(offers("withdrawn", "sent", "expired"))).toMatchObject({ id: "o1" });
  expect(currentOffer(offers("withdrawn", "reserved"))).toMatchObject({ id: "o1" });
  expect(currentOffer(offers("withdrawn", "expired"))).toMatchObject({ id: "o1" });
  expect(currentOffer([])).toBeNull();
});

test("F16's badge: a lead that ended reads the same words whatever its offer (FQ69); a plain open one has none", () => {
  const now = "2026-12-09T08:00:00.000Z";
  const later = "2026-12-12T10:00:00.000Z";
  expect(badgeOf({ state: "ended", offerState: "sent", expiresAt: later }, now)).toBe(tp("leads.badges.leadEnded"));
  expect(badgeOf({ state: "ended", expiresAt: now }, now)).toBe(tp("leads.badges.leadEnded"));
  expect(badgeOf({ state: "open", offerState: "to_reconfirm", expiresAt: later }, now)).toBe(
    tp("leads.badges.to_reconfirm"),
  );
  expect(badgeOf({ state: "paused", expiresAt: later }, now)).toBe(tp("leads.badges.paused"));
  expect(badgeOf({ state: "open", expiresAt: later }, now)).toBeNull();
  // Past its expiry by the list's server time (T1), at the instant too, whatever a job has done yet.
  expect(badgeOf({ state: "open", expiresAt: now }, now)).toBe(tp("leads.badges.leadExpired"));
  expect(badgeOf({ state: "paused", offerState: "sent", expiresAt: now }, now)).toBe(tp("leads.badges.leadExpired"));
});

test("the requirements' line: what's required alone, a feature by its name, a bound with at least or at most", () => {
  const one = (more: Partial<OwnRequirement>): OwnRequirement => ({
    key: "k",
    label: "Écran",
    display: "43 pouces",
    importance: "required",
    ...more,
  });
  expect(
    requiredLine([
      one({}),
      one({ label: "Smart TV", display: "Oui", yes: true }),
      one({ label: "Wi-Fi", display: "Non", yes: false }),
      one({ label: "Capacité", display: "256 Go", comparison: "at_least" }),
      one({ label: "Poids", display: "2 kg", comparison: "at_most" }),
      one({ label: "Résolution", display: "4K", importance: "preferred" }),
    ]),
  ).toBe(
    [
      "43 pouces",
      "Smart TV",
      tp("products.attributeOf", { label: "Wi-Fi", value: "Non" }),
      tp("leads.atLeast", { value: "256 Go" }),
      tp("leads.atMost", { value: "2 kg" }),
    ].join(" · "),
  );
  expect(requiredLine([one({ importance: "preferred" })])).toBeNull();
});
