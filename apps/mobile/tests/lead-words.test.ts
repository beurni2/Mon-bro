// Demandes in words (src/pro/leadWords.ts): which of F17 to F21 a lead reads as, whether it may be
// answered (slice 6's "Préparer une offre"), which offer shows, and the requirements' line.
import openapi from "@monbro/contracts/openapi.json";
import { formatDateTime } from "@monbro/domain/format";

import type { LeadDetail, OwnRequirement } from "../src/api/leads.ts";
import { tp } from "../src/copy/index.ts";
import { INTENT_REPORT_REASONS } from "../src/api/leads.ts";
import {
  answerable,
  askOf,
  badgeOf,
  conversable,
  currentOffer,
  kindOf,
  leadReportWords,
  reportable,
  requiredLine,
} from "../src/pro/leadWords.ts";
import { reportReady, takesNote } from "../src/requests/reportFlow.ts";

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
  threadId: null,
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

test("a request may be reported while it's open to the branch, answered or not (reportIntent)", () => {
  const sent = [{ id: "o", version: 1, state: "sent" as const }];
  const cases: [string, LeadDetail | null, boolean][] = [
    ["open", lead(), true],
    ["answered", lead({ offers: sent }), true],
    ["to reconfirm", lead({ offers: [{ id: "o", version: 1, state: "to_reconfirm" }] }), true],
    ["gone (NOT_FOUND)", null, false],
    ["paused", lead({ state: "paused" }), false],
    ["paused, answered before", lead({ state: "paused", offers: sent }), false],
    ["ended", lead({ state: "ended", offers: sent }), false],
    ["expired, to the second (T1)", lead({ serverTime: "2026-12-09T10:00:00.000Z" }), false],
  ];
  for (const [name, one, may] of cases) expect([name, reportable(one)]).toEqual([name, may]);
});

test("reporting a request: its own reason first, then a message's five; it takes no note, and its thanks promise no review (FQ102)", () => {
  const words = leadReportWords();
  expect(INTENT_REPORT_REASONS.map(words.reason)).toEqual([
    "Ne concerne pas notre boutique",
    "Contenu interdit",
    "Coordonnées personnelles",
    "Propos abusifs",
    "Publicité ou spam",
    "Autre motif",
  ]);
  expect([...INTENT_REPORT_REASONS].sort()).toEqual([...openapi.components.schemas.IntentReportReason.enum].sort());
  expect(INTENT_REPORT_REASONS.filter((reason) => !takesNote(reason))).toEqual(["not_relevant"]);
  expect(reportReady("not_relevant", "")).toBe(true);
  expect(words.thanks("not_relevant").body).toBe("Merci. Cette demande reste dans votre liste.");
  for (const reason of INTENT_REPORT_REASONS.filter((one) => one !== "not_relevant"))
    expect(words.thanks(reason).body).toBe("Merci. Mon Bro va examiner cette demande.");
});

test("M05 offers the conversation when the branch may write first or the thread exists (part 6d, part 3)", () => {
  const sent = [{ id: "o", version: 1, state: "sent" as const }];
  const cases: [string, LeadDetail | null, boolean][] = [
    ["open, nothing sent", lead(), true],
    ["gone (NOT_FOUND)", null, false],
    // An answered lead opens it from its offer's page until the thread exists.
    ["answered, no thread", lead({ offers: sent }), false],
    ["answered, its thread", lead({ offers: sent, threadId: "thr_1" }), true],
    ["expired, no thread", lead({ serverTime: "2026-12-09T10:00:00.000Z" }), false],
    ["expired, its thread (read)", lead({ serverTime: "2026-12-09T10:00:00.000Z", threadId: "thr_1" }), true],
    ["paused, no thread", lead({ state: "paused" }), false],
    ["ended with its offer and thread", lead({ state: "ended", offers: sent, threadId: "thr_1" }), true],
  ];
  for (const [name, one, shown] of cases) expect([name, conversable(one)]).toEqual([name, shown]);
});

test("the buyer's words show as theirs; a request sent with its product's title alone has none (FQ106)", () => {
  const words = (description: string) => askOf(lead({ description })).words;
  expect(words(" Pour le salon. ")).toBe("Pour le salon.");
  expect(words("Téléviseur 43 pouces")).toBeNull();
  expect(words("")).toBeNull();
});

test("what the buyer wants, each thing once: the title's own words aren't said again, and nothing asked has no line", () => {
  const asked = [
    { key: "ecran", label: "Écran", display: "43 pouces", importance: "required" as const },
    { key: "smart_tv", label: "Smart TV", display: "Oui", importance: "required" as const, yes: true },
    { key: "wifi", label: "Wi-Fi", display: "Oui", importance: "required" as const, yes: true },
    { key: "resolution", label: "Résolution", display: "4K", importance: "preferred" as const },
  ];
  const plain = askOf(lead({ requirements: asked, acceptsAlternatives: true }));
  expect(plain.card).toMatchObject({ title: "Téléviseur 43 pouces", line: "Toutes marques · Smart TV · Wi-Fi" });
  expect(plain.terms).toBe("1 article · Neuf");
  expect(plain.wishes).toBe(tp("leads.wishes", { values: "4K" }));
  // What the buyer asks of the shop beyond the product is said; an accepted alternative asks nothing.
  const strict = askOf(lead({ quantity: 3, condition: "either", warranty: "required", acceptsAlternatives: false }));
  expect(strict.card.line).toBe("Toutes marques");
  expect(strict.terms).toBe("3 articles · Neuf ou d’occasion · Garantie obligatoire · Uniquement ce produit");
  expect(strict.wishes).toBeNull();
  expect(askOf(lead({ warranty: "preferred" })).wishes).toBe("Souhaité\u00a0: Garantie");
  // An exact model: its brand unless the title says it.
  const model = (title: string) => askOf(lead({ product: { kind: "variant", title, brand: "TCL" } })).card.line;
  expect(model("TCL 43″ Smart TV Wi-Fi")).toBe("");
  expect(model("43″ Smart TV Wi-Fi")).toBe("TCL");
  // A number with no word of its own keeps its attribute's name.
  const ports = { key: "hdmi", label: "Ports HDMI", display: "2", importance: "required" as const };
  expect(askOf(lead({ requirements: [{ ...ports, comparison: "at_least" }] })).card.line).toBe(
    "Toutes marques · Ports HDMI au moins 2",
  );
});

test("a request says when it expires, or when it did, by the server's time (T1)", () => {
  const date = formatDateTime(lead().expiresAt, { now: lead().serverTime });
  expect(askOf(lead()).expires.text).toBe(tp("leads.expires", { date }));
  expect(askOf(lead({ serverTime: "2026-12-09T10:00:00.000Z" })).expires.text).toBe(tp("leads.expired", { date }));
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
