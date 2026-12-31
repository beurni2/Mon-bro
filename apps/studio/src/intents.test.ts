// S05's reported requests (src/intents.ts): the fields the queue, a request, a removal's preview and a
// decision pick from the contract's answers and nothing more (T9), with no budget anywhere (T8: no
// type has a field for one, and one planted in an answer stops on Studio's server) and no phone; the
// filters an address carries; the open reports a dismissal names; what a request allows; the words.
// The answers are the contract's own examples (packages/contracts src/fixtures/support.ts), so a
// change there shows here.
import { describe, expect, expectTypeOf, it } from "vitest";

import type { IntentDecisionBody, IntentRemovalPreviewBody, IntentReportPageBody, StudioIntentBody } from "./api.ts";
import { REASON_MAX } from "./command.ts";
import { contractExample as example } from "./contract-examples.ts";
import {
  apiQuery,
  conditionWords,
  cursorIn,
  decidable,
  dismissalBody,
  filterOf,
  intentHref,
  intentIdOf,
  intentStateWords,
  offerStateWords,
  openReportIds,
  outcomeWords,
  pickDecision,
  pickIntent,
  pickPreview,
  pickQueuePage,
  queueHref,
  stateValue,
  warrantyWords,
  zoneChoices,
  type Decision,
  type IntentRecord,
  type PreviewBody,
  type QueueItem,
  type QueuePage,
  type Report,
} from "./intents.ts";
import { packText } from "./catalog.ts";

const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";
/** A budget planted where an answer might carry one by mistake: it must never get past Studio's server. */
const BUDGET = 987_654_321;

const reported = (): Record<string, unknown> => ({ ...(example("getStudioIntent", "reported") as object) });
const removed = (): Record<string, unknown> => ({ ...(example("getStudioIntent", "removed") as object) });
const intent = (value: unknown): IntentRecord => {
  const picked = pickIntent(value);
  if (picked === null) throw new Error("the example should be read");
  return picked;
};

/** Every key of a type, nested in objects and arrays. */
type KeysOf<T> = T extends readonly (infer U)[]
  ? KeysOf<U>
  : T extends object
    ? { [K in keyof T]-?: (K & string) | KeysOf<T[K]> }[keyof T]
    : never;
/** The keys that name a budget, a phone or a number: none, for each type the pages read. */
type Private<T> = Extract<KeysOf<T>, `${string}budget${string}` | `${string}phone${string}` | `max_${string}`>;

describe("no budget and no phone, anywhere (T8)", () => {
  it("no type Studio reads a reported request with has a field for one", () => {
    // The contract's answers, as src/api.ts types them, and Studio's own.
    expectTypeOf<Private<IntentReportPageBody>>().toEqualTypeOf<never>();
    expectTypeOf<Private<StudioIntentBody>>().toEqualTypeOf<never>();
    expectTypeOf<Private<IntentRemovalPreviewBody>>().toEqualTypeOf<never>();
    expectTypeOf<Private<IntentDecisionBody>>().toEqualTypeOf<never>();
    expectTypeOf<Private<QueuePage>>().toEqualTypeOf<never>();
    expectTypeOf<Private<IntentRecord>>().toEqualTypeOf<never>();
    expectTypeOf<Private<PreviewBody>>().toEqualTypeOf<never>();
    expectTypeOf<Private<Decision>>().toEqualTypeOf<never>();
  });

  it("stops a budget or a phone planted anywhere in an answer on Studio's server", () => {
    const plant = (value: Record<string, unknown>) => ({
      ...value,
      budget_xof: BUDGET,
      max_budget_xof: BUDGET,
      phone: "+226 70 12 34 56",
      note: SENTINEL,
    });
    const record = reported();
    const offers = record["offers"] as Record<string, unknown>[];
    const reports = record["reports"] as Record<string, unknown>[];
    const planted = {
      ...plant(record),
      product: plant(record["product"] as Record<string, unknown>),
      offers: offers.map(plant),
      reports: reports.map((report) => ({ ...report, budget_xof: BUDGET, phone: "+226 70 12 34 56" })),
    };
    const page = example("listStudioIntentReports", "one") as { items: Record<string, unknown>[] };
    const preview = example("previewStudioIntentRemoval", "preview");
    const decision = example("removeStudioIntent", "removed");
    for (const picked of [
      pickIntent(planted),
      pickQueuePage({ ...page, budget_xof: BUDGET, items: page.items.map(plant) }),
      pickPreview({
        ...plant(preview),
        offers: (preview["offers"] as Record<string, unknown>[]).map(plant),
      }),
      pickDecision(plant(decision)),
    ]) {
      expect(picked).not.toBeNull();
      const text = JSON.stringify(picked);
      expect(text).not.toContain(String(BUDGET));
      expect(text).not.toMatch(/budget|phone|70 12 34 56/iu);
    }
  });
});

describe("what the page never needs (T9)", () => {
  it("keeps no id the page doesn't show: no branch's, offer's, upload's, decision's, zone's or catalog entry's", () => {
    const record = removed();
    const photo = {
      id: "upl_ref_1",
      url: "https://storage.example/ref1?sig=x",
      url_expires_at: "2026-12-02T11:00:00Z",
    };
    for (const picked of [
      pickIntent({ ...record, photos: [photo] }),
      pickIntent(reported()),
      pickPreview(example("previewStudioIntentRemoval", "preview")),
      pickDecision(example("removeStudioIntent", "removed")),
    ]) {
      expect(picked).not.toBeNull();
      expect(JSON.stringify(picked)).not.toMatch(/\b(?:br|off|upl|dec|zone|prd|mer|usr)_/u);
    }
  });
});

describe("the queue (S05 / Demandes)", () => {
  it("reads the contract's page: the request, why, since when, and nothing of its buyer (T9, T13)", () => {
    expect(pickQueuePage(example("listStudioIntentReports", "one"))).toEqual({
      items: [
        {
          intentId: "int_tv43_r",
          title: "Smart TV 43 pouces",
          condition: "new",
          quantity: 1,
          reasons: ["other"],
          reports: 1,
          state: "open",
          outcome: null,
          firstReportedAt: "2026-12-02T09:05:00Z",
        } satisfies QueueItem,
      ],
      next: null,
      serverTime: "2026-12-02T10:00:00Z",
    });
    expect(pickQueuePage(example("listStudioIntentReports", "decided"))?.items[0]).toMatchObject({
      state: "decided",
      outcome: "removed",
    });
    expect(pickQueuePage(example("listStudioIntentReports", "empty"))).toEqual({
      items: [],
      next: null,
      serverTime: "2026-12-02T10:00:00Z",
    });
  });

  it("refuses a page with an item it can't read, rather than show part of it", () => {
    const page = example("listStudioIntentReports", "one") as { items: Record<string, unknown>[] };
    const item = page.items[0] ?? {};
    for (const broken of [
      { ...item, reasons: [] },
      { ...item, reasons: ["other", "other"] },
      { ...item, reasons: ["budget"] },
      { ...item, quantity: 0 },
      { ...item, state: "removed" },
      { ...item, outcome: "suspended" },
      { ...item, first_reported_at: "hier" },
    ]) {
      expect(pickQueuePage({ ...page, items: [broken] })).toBeNull();
    }
    expect(pickQueuePage({ ...page, next_cursor: "" })).toBeNull();
    expect(pickQueuePage({ ...page, next_cursor: "c".repeat(513) })).toBeNull();
    expect(pickQueuePage({ ...page, next_cursor: "c_2" })?.next).toBe("c_2");
  });

  it("reads its filters from the address, keeps them in each link, and asks the API with them", () => {
    const first = { state: "open", zone: null } as const;
    expect(filterOf({})).toEqual(first);
    expect(filterOf({ etat: "decided", zone: "zone_pissy" })).toEqual({ state: "decided", zone: "zone_pissy" });
    expect(filterOf({ etat: "tous", zone: ["a", "b"] })).toEqual({ state: "all", zone: null });
    expect(filterOf({ etat: "open", zone: "zone pissy" })).toEqual(first);
    expect(["", "decided", "tous", "autre"].map((etat) => stateValue(filterOf({ etat })))).toEqual([
      "",
      "decided",
      "tous",
      "",
    ]);
    expect(cursorIn({ curseur: "c_2" })).toBe("c_2");
    for (const curseur of [undefined, "", "c".repeat(513), ["a", "b"]]) expect(cursorIn({ curseur })).toBeNull();
    expect(apiQuery(first, null).toString()).toBe("state=open");
    expect(apiQuery({ state: "all", zone: "zone_pissy" }, "c_2").toString()).toBe("zone_id=zone_pissy&cursor=c_2");
    expect(queueHref(first)).toBe("/assistance/signalements/demandes");
    expect(queueHref({ state: "decided", zone: null }, "c 2")).toBe(
      "/assistance/signalements/demandes?etat=decided&curseur=c+2",
    );
    expect(intentHref("int_tv43_r", first)).toBe("/assistance/signalements/demandes/int_tv43_r");
    expect(intentHref("int_tv43_r", { state: "all", zone: "zone_pissy" }, "c_2")).toBe(
      "/assistance/signalements/demandes/int_tv43_r?etat=tous&zone=zone_pissy&curseur=c_2",
    );
  });

  it("offers every zone of the geography, open or closed, and the one chosen even when it can't name it", () => {
    const ouaga = {
      id: "loc_ouaga",
      name: "Ouagadougou",
      active: true,
      zones: [
        { id: "zone_gounghin", name: "Gounghin", active: true, branch_count: 4 },
        { id: "zone_tanghin", name: "Tanghin", active: false, branch_count: 0 },
      ],
    };
    const bobo = { id: "loc_bobo", name: "Bobo-Dioulasso", active: false, zones: [] as object[] };
    const zones = [
      { value: "zone_gounghin", label: "Gounghin" },
      { value: "zone_tanghin", label: "Tanghin" },
    ];
    expect(zoneChoices({ geography_version: 3, items: [ouaga, bobo] }, null)).toEqual(zones);
    expect(zoneChoices({ items: [ouaga] }, "zone_tanghin")).toEqual(zones);
    // Once a second locality has zones, each says its own.
    const bobos = { ...bobo, zones: [{ id: "zone_accart_ville", name: "Accart-Ville" }] };
    expect(zoneChoices({ items: [ouaga, bobos] }, null).map((zone) => zone.label)).toEqual([
      "Gounghin · Ouagadougou",
      "Tanghin · Ouagadougou",
      "Accart-Ville · Bobo-Dioulasso",
    ]);
    const unnamed = { value: "zone_pissy", label: "Cette zone" };
    expect(zoneChoices({ items: [ouaga] }, "zone_pissy")).toEqual([...zones, unnamed]);
    for (const unread of [null, { items: [{ name: "Ouagadougou", zones: [{ id: "zone x", name: "X" }] }] }]) {
      expect(zoneChoices(unread, null)).toEqual([]);
      expect(zoneChoices(unread, "zone_pissy")).toEqual([unnamed]);
    }
  });
});

describe("one request (S05 / Demande)", () => {
  it("reads the contract's reported request, with no budget and the buyer by the masked reference", () => {
    expect(intent(reported())).toEqual({
      id: "int_tv43_r",
      state: "active",
      buyer: "A8HV-2NZE",
      product: { title: "Smart TV 43 pouces", line: "Toutes marques", wanted: false, archived: false },
      requirements: [
        { label: "Écran", words: "43 pouces", required: true },
        { label: "Wi-Fi", words: "Oui", required: true },
      ],
      condition: "new",
      quantity: 1,
      zones: ["Gounghin", "Pissy", "Patte d’Oie"],
      description: "Le modèle 43 pouces de la marque Écranor, garanti cinq ans.",
      acceptsAlternatives: false,
      warranty: "required",
      photos: [],
      reports: [
        {
          id: "rpt_int_tv43_r",
          state: "open",
          branch: "Wend Électronique · Pissy",
          reason: "other",
          note: "La description promet un modèle qui n’existe pas au catalogue.",
          receivedAt: "2026-12-02T09:05:00Z",
        },
      ],
      offers: [
        {
          branch: "Maison Awa · Gounghin",
          state: "sent",
          totalXof: 135_000,
        },
      ],
      threads: 1,
      reservations: 0,
      decisions: [],
      expiresAt: "2026-12-09T08:00:00Z",
      createdAt: "2026-12-02T08:00:00Z",
      serverTime: "2026-12-02T10:00:00Z",
    } satisfies IntentRecord);
  });

  it("reads a removed request's decision: who (by name alone), when, why, and what it applied", () => {
    // The contract's operator has no name: the decision names no one, never the account's id.
    const record = intent(removed());
    expect(record.state).toBe("removed");
    expect(record.decisions).toEqual([
      {
        intentId: "int_tv43_r",
        outcome: "removed",
        reason: "Signalement reçu. Suspendre pendant la vérification.",
        by: null,
        decidedAt: "2026-12-02T10:15:00Z",
        reportsDecided: 1,
        applied: { offersSuspended: 1, threadsReadOnly: 1, reservationsKept: 0 },
        suspendedOffers: [
          {
            branch: "Maison Awa · Gounghin",
            state: "ended",
            totalXof: 135_000,
          },
        ],
      },
    ] satisfies Decision[]);
    expect(JSON.stringify(record)).not.toContain("usr_founder");
    const decision = (removed()["decisions"] as Record<string, unknown>[])[0];
    expect(pickDecision({ ...decision, by: { user_id: "usr_founder", display_name: " Ben " } })?.by).toBe("Ben");
    expect(pickDecision({ ...decision, by: { display_name: "  " } })?.by).toBeNull();
    expect(pickDecision({ ...decision, by: "Ben" })).toBeNull();
  });

  it("says each requirement by its label: at least, at most, a yes or a no, and what is only preferred", () => {
    const record = reported();
    const requirements = [
      {
        type: "number",
        key: "ecran",
        label: "Écran",
        display: "43 pouces",
        value: 43,
        importance: "required",
        source: "explicit",
        comparison: "at_least",
      },
      {
        type: "number",
        key: "poids",
        label: "Poids",
        display: "10 kg",
        value: 10,
        importance: "required",
        source: "explicit",
        comparison: "at_most",
      },
      {
        type: "boolean",
        key: "wifi",
        label: "Wi-Fi",
        display: "Non",
        value: false,
        importance: "required",
        source: "explicit",
      },
      {
        type: "choice",
        key: "couleur",
        label: "Couleur",
        display: "Noir",
        value: "noir",
        importance: "preferred",
        source: "explicit",
      },
    ];
    const picked = intent({ ...record, requirements });
    expect(picked.requirements).toEqual([
      { label: "Écran", words: "au moins 43 pouces", required: true },
      { label: "Poids", words: "au plus 10 kg", required: true },
      { label: "Wi-Fi", words: "Non", required: true },
      { label: "Couleur", words: "Noir", required: false },
    ]);
  });

  it("names a variant by its brand, model and grade, and a family without a brand as Toutes marques", () => {
    const record = reported();
    const product = record["product"] as Record<string, unknown>;
    expect(
      intent({ ...record, product: { ...product, kind: "variant", brand: "Écranor", model: "43EX1" } }).product.line,
    ).toBe("Écranor · 43EX1");
    // An exact variant names its pack, as the catalog words it (T64).
    const variant = { ...product, kind: "variant", brand: "Écranor", model: "43EX1" };
    const carton = { count: 2, container: "carton", size: { value: 1.5, unit: "l" as const } };
    expect(intent({ ...record, product: { ...variant, pack: carton } }).product.line).toBe(
      `Écranor · 43EX1 · ${packText(carton)}`,
    );
    expect(packText(carton)).toMatch(/^carton de 2\s×\s1,5\sL$/u);
    for (const pack of [{ count: 0 }, { count: 1, size: { value: 2, unit: "m" } }, { count: 1, container: "" }]) {
      expect(pickIntent({ ...record, product: { ...variant, pack } })).toBeNull();
    }
    // The catalog's photograph is no part of what Studio decides: it stays on Studio's server.
    expect(product).toHaveProperty("image");
    expect(intent(record).product).not.toHaveProperty("image");
  });

  it("reads a product the catalog doesn't know, in the buyer's own words, with nothing else (ADR-094)", () => {
    // The product as the contract's own request in words gives it to its buyer.
    const { product } = example("getIntent", "in_words") as { product: Record<string, unknown> };
    expect(product["kind"]).toBe("wanted");
    const record = { ...reported(), product, requirements: [] };
    const read = intent(record);
    expect(read.product).toEqual({ title: product["title"], line: "", wanted: true, archived: false });
    expect(read.requirements).toEqual([]);
    // Without the words, without `archived`, or of a kind Studio doesn't know, it isn't a request Studio reads.
    expect(pickIntent({ ...record, product: { ...product, title: "" } })).toBeNull();
    expect(pickIntent({ ...record, product: { kind: "wanted", title: product["title"] } })).toBeNull();
    expect(pickIntent({ ...record, product: { ...product, kind: "category" } })).toBeNull();
  });

  it("keeps the buyer's reference photos as https links signed for this operator, and nothing else (T9, T14)", () => {
    const photo = {
      id: "upl_ref_1",
      url: "https://storage.example/ref1?sig=x",
      url_expires_at: "2026-12-02T11:00:00Z",
    };
    expect(intent({ ...reported(), photos: [photo] }).photos).toEqual([
      { url: "https://storage.example/ref1?sig=x", expiresAt: "2026-12-02T11:00:00Z" },
    ]);
    expect(pickIntent({ ...reported(), photos: [{ ...photo, url: "http://storage.example/ref1" }] })).toBeNull();
    expect(pickIntent({ ...reported(), photos: [{ ...photo, url: "javascript:alert(1)" }] })).toBeNull();
  });

  it("refuses an answer with a field it can't read, or a decision on another request", () => {
    const record = removed();
    const decisions = record["decisions"] as Record<string, unknown>[];
    for (const broken of [
      { ...record, buyer: "+22670123456" },
      { ...record, state: "suspended" },
      { ...record, quantity: 0 },
      { ...record, threads: -1 },
      { ...record, zones: [{ id: "zone_pissy" }] },
      { ...record, decisions: decisions.map((decision) => ({ ...decision, intent_id: "int_autre" })) },
      { ...record, decisions: decisions.map((decision) => ({ ...decision, outcome: "suspended" })) },
      { ...record, offers: [{ id: "off_x", state: "sent", total_xof: 1.5, branch: {} }] },
    ]) {
      expect(pickIntent(broken)).toBeNull();
    }
    expect(intentIdOf("int_tv43_r")).toBe("int_tv43_r");
    expect(intentIdOf("../int")).toBeNull();
  });
});

describe("what a request allows", () => {
  it("dismisses while a report is open on a request not removed, and removes until it's removed, closed or fulfilled", () => {
    expect(decidable(intent(reported()))).toEqual({ dismiss: true, remove: true });
    expect(decidable(intent(removed()))).toEqual({ dismiss: false, remove: false });
    const decided = { ...reported(), reports: [{ ...(reported()["reports"] as object[])[0], state: "decided" }] };
    expect(decidable(intent(decided))).toEqual({ dismiss: false, remove: true });
    for (const state of ["closed", "fulfilled"]) {
      expect(decidable(intent({ ...reported(), state }))).toEqual({ dismiss: true, remove: false });
    }
    for (const state of ["reserved", "expired"]) {
      expect(decidable(intent({ ...reported(), state }))).toEqual({ dismiss: true, remove: true });
    }
  });

  it("names every open report to dismiss, past 50 the 50 oldest by when they came, then id", () => {
    const report = (id: string, receivedAt: string, state: "open" | "decided" = "open"): Report => ({
      id,
      state,
      branch: "X · Y",
      reason: "spam",
      note: null,
      receivedAt,
    });
    expect(
      openReportIds([
        report("rpt_c", "2026-12-02T09:00:00Z"),
        report("rpt_b", "2026-12-02T08:00:00Z"),
        report("rpt_a", "2026-12-02T09:00:00Z"),
        report("rpt_d", "2026-12-01T09:00:00Z", "decided"),
      ]),
    ).toEqual(["rpt_b", "rpt_a", "rpt_c"]);
    const many = Array.from({ length: 52 }, (_, n) =>
      report(`rpt_${String(51 - n).padStart(2, "0")}`, `2026-12-02T09:${String(51 - n).padStart(2, "0")}:00Z`),
    );
    const named = openReportIds(many);
    expect(named).toHaveLength(50);
    expect(named[0]).toBe("rpt_00");
    expect(named.at(-1)).toBe("rpt_49");
  });

  it("dismisses only with a reason the contract takes, and with 1 to 50 reports", () => {
    expect(dismissalBody(["rpt_a"], "  Signalement non fondé. ")).toEqual({
      body: { report_ids: ["rpt_a"], reason: "Signalement non fondé." },
    });
    expect(dismissalBody(["rpt_a"], "   ")).toEqual({ missing: true });
    expect(dismissalBody(["rpt_a"], "x".repeat(REASON_MAX + 1))).toEqual({ missing: true });
    expect(dismissalBody([], "Non fondé.")).toEqual({ missing: true });
    expect(
      dismissalBody(
        Array.from({ length: 51 }, (_, n) => `rpt_${String(n)}`),
        "Non fondé.",
      ),
    ).toEqual({ missing: true });
  });
});

describe("a removal's preview", () => {
  it("keeps the contract's preview in its own shape, its offers by branch name", () => {
    const preview = pickPreview(example("previewStudioIntentRemoval", "preview"));
    expect(preview).toEqual({
      preview_id: "prv_int_tv43_r",
      intent_id: "int_tv43_r",
      offers: [{ branch: "Maison Awa · Gounghin", total_xof: 135_000 }],
      effect: { offers_suspended: 1, threads_read_only: 1, reservations_kept: 0 },
      expires_at: "2026-12-02T10:20:00Z",
      server_time: "2026-12-02T10:10:00Z",
    } satisfies PreviewBody);
    if (preview === null) throw new Error("the preview");
    // What the browser sends back is read the same way.
    expect(pickPreview(JSON.parse(JSON.stringify(preview)))).toEqual(preview);
    expect(JSON.stringify(preview)).not.toMatch(/zone_gounghin|mer_maison_awa/u);
    expect(pickPreview({ ...preview, effect: { offers_suspended: 1 } })).toBeNull();
    expect(
      pickPreview({ ...preview, offers: [{ ...preview.offers[0], branch: { id: "br x", name: "X" } }] }),
    ).toBeNull();
    expect(pickPreview({ ...preview, preview_id: "prv x" })).toBeNull();
  });
});

describe("the words", () => {
  it("says the condition, the states, the outcomes and the warranty as Studio and the app do", () => {
    expect(["new", "used", "either"].map((c) => conditionWords(c as "new"))).toEqual([
      "Neuf",
      "D’occasion",
      "Neuf ou d’occasion",
    ]);
    expect(intentStateWords("removed")).toBe("Retirée par Mon Bro");
    expect(intentStateWords("active")).toBe("En cours");
    expect(offerStateWords("ended")).toBe("Offre terminée");
    expect(offerStateWords("sent")).toBe("Offre envoyée");
    expect(outcomeWords("removed")).toBe("Demande retirée");
    expect(outcomeWords("dismissed")).toBe("Signalements classés");
    expect(warrantyWords("required")).toBe("Obligatoire");
  });
});
